-- Only on the synthetic database from ApprovalAPI.setUp().
begin;
set local "request.method"='POST';
do $$
begin
  assert not has_table_privilege('anon','ww_approval.inbox_receipts','SELECT');
  assert not has_table_privilege('authenticated','ww_approval.inbox_grant','UPDATE');
  assert not has_function_privilege('authenticated','public.workwindow_capture_inbox(jsonb,text)','EXECUTE');
  assert not (select prosecdef from pg_proc where oid='public.workwindow_capture_inbox(jsonb,text)'::regprocedure);
  assert not exists (select 1 from ww_approval.inbox_grant);
end $$;

create function public.assert_inbox_denied(payload jsonb, credential text, expected text)
returns void language plpgsql as $$
begin
  perform public.workwindow_capture_inbox(payload,credential);
  raise exception 'expected rejection';
exception when raise_exception then
  if sqlerrm<>expected then raise; end if;
end $$;

grant execute on function public.assert_inbox_denied(jsonb,text,text) to anon;
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('a',64),'text','One'),repeat('t',40),'access_denied');
reset role;
insert into ww_approval.inbox_grant(owner_id,project_id,parent_hash,capture_hash,expires_at)
  select owner_id,project_id,token_hash,sha256(convert_to(repeat('t',40),'UTF8')),expires_at from ww_approval.grant_config;
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('a',64),'text','One'),repeat('t',40),'access_denied');
reset role;
update ww_approval.inbox_grant set enabled=true;
savepoint generic_capture;
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('a',64),'text','One','source','telegram'),repeat('t',40),'invalid_request');
select public.workwindow_capture_inbox(jsonb_build_object('requestKey',repeat('a',64),'text','One'),repeat('t',40));
reset role;
do $$ begin
  assert (select state#>>'{notes,0,capture,via}'='external' and state#>>'{notes,0,when}'='From integration' from public.redesigned_workspaces);
end $$;
rollback to generic_capture;
update ww_approval.inbox_grant set source='telegram';
create temporary table before_capture as select state,revision from public.redesigned_workspaces;
set local role anon;
do $$
declare
  b jsonb:=jsonb_build_object('requestKey',repeat('a',64),'text','Call the volunteer team tomorrow');
  t text:=repeat('t',40);
  result jsonb;
  replay jsonb;
begin
  perform public.assert_inbox_denied(b, 'synthetic-broker-token-never-use-in-production','access_denied');
  perform public.assert_inbox_denied(b,null,'access_denied');
  perform public.assert_inbox_denied(b||'{"projectId":"elsewhere"}',t,'invalid_request');
  perform public.assert_inbox_denied(b||'{"type":"Task"}',t,'invalid_request');
  perform public.assert_inbox_denied(b||'{"date":"2030-06-01"}',t,'invalid_request');
  perform public.assert_inbox_denied(b||'{"text":" "}',t,'invalid_request');
  perform public.assert_inbox_denied(b||jsonb_build_object('text',repeat('x',301)),t,'invalid_request');
  perform public.assert_inbox_denied(b||'{"requestKey":"invalid"}',t,'invalid_request');
  perform set_config('request.method','GET',true);
  perform public.assert_inbox_denied(b,t,'invalid_request');
  perform set_config('request.method','POST',true);
  result:=public.workwindow_capture_inbox(b,t);
  assert result->>'status'='captured' and result->>'id' is not null and not (result ? 'text');
  replay:=public.workwindow_capture_inbox(b,t);
  assert replay->>'status'='already_received' and replay->>'id'=result->>'id';
  perform public.assert_inbox_denied(b||'{"text":"Different"}',t,'request_conflict');
end $$;
reset role;
do $$
declare
  w public.redesigned_workspaces%rowtype;
  n jsonb;
begin
  select * into strict w from public.redesigned_workspaces;
  n:=w.state->'notes'->0;
  assert w.revision=(select revision+1 from before_capture);
  assert (w.state #- '{notes,0}')=(select state from before_capture);
  assert n @> '{"text":"Call the volunteer team tomorrow","projectId":"project-1","project":"Fake project",
    "capture":{"via":"telegram","reviewed":false}}'::jsonb;
  assert not (n ?| array['type','date','reminderAt','status']);
  assert (select count(*) from ww_approval.inbox_receipts)=1;
  assert not exists(select 1 from ww_approval.proposals);
end $$;
update public.redesigned_workspaces set state=state #- '{notes,0}',revision=revision+1;
set local role anon;
do $$ begin
  assert public.workwindow_capture_inbox(jsonb_build_object('requestKey',repeat('a',64),'text','Call the volunteer team tomorrow'),
    repeat('t',40))->>'status'='already_received';
end $$;
reset role;
do $$ begin
  assert (select jsonb_array_length(state->'notes') from public.redesigned_workspaces)=0;
end $$;
-- Changes to the parent credential, eligibility or destination revoke access.
savepoint original_grant;
update ww_approval.grant_config set token_hash=sha256(convert_to(repeat('z',40),'UTF8'));
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('b',64),'text','Two'),repeat('t',40),'access_denied');
rollback to original_grant;
delete from public.allowed_auth_emails;
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('b',64),'text','Two'),repeat('t',40),'access_denied');
rollback to original_grant;
update public.redesigned_workspaces set revision=revision+1,
  state=jsonb_set(state,'{projects}',state->'projects'||'[{"id":"other","title":"Fake project"}]'::jsonb);
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('b',64),'text','Two'),repeat('t',40),'project_not_unique');
rollback to original_grant;
-- At capacity, retries remain safe and a new capture cannot change the workspace.
set local role anon;
do $$ begin
  for i in 1..29 loop
    perform public.workwindow_capture_inbox(jsonb_build_object('requestKey',lpad(i::text,64,'0'),'text','Same text'),repeat('t',40));
  end loop;
  perform public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('b',64),'text','Two'),repeat('t',40),'capture_limit');
  assert public.workwindow_capture_inbox(jsonb_build_object('requestKey',repeat('a',64),'text','Call the volunteer team tomorrow'),
    repeat('t',40))->>'status'='already_received';
end $$;
reset role;
do $$ begin
  assert (select count(*) from ww_approval.inbox_receipts)=30;
  assert (select jsonb_array_length(state->'notes') from public.redesigned_workspaces)=29;
end $$;
rollback to original_grant;
update ww_approval.inbox_grant set expires_at=now()-interval '1 minute';
set local role anon;
select public.assert_inbox_denied(jsonb_build_object('requestKey',repeat('b',64),'text','Two'),repeat('t',40),'access_denied');
reset role;
rollback;
