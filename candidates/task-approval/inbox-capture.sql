-- Optional fresh install. No grants are provisioned here.
-- Apply only after schema.sql. The existing task token cannot capture notes.
begin;
create table ww_approval.inbox_grant (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null references auth.users(id),
  project_id text not null,
  -- Trusted provenance, never accepted in the incoming payload.
  source text not null default 'external' check (source in ('external','telegram')),
  -- Bind consent to the exact parent grant. Rotation requires fresh consent.
  parent_hash bytea not null check (octet_length(parent_hash) = 32),
  capture_hash bytea not null check (octet_length(capture_hash) = 32 and capture_hash <> parent_hash),
  enabled boolean not null default false,
  expires_at timestamptz not null
);
create table ww_approval.inbox_receipts (
  owner_id uuid not null references auth.users(id),
  project_id text not null,
  request_key text not null,
  content_hash bytea not null,
  note_id uuid not null unique,
  captured_at timestamptz not null,
  primary key (owner_id, request_key)
);
create index inbox_receipts_by_time on ww_approval.inbox_receipts(owner_id, captured_at);
alter table ww_approval.inbox_grant enable row level security;
alter table ww_approval.inbox_receipts enable row level security;
revoke all on ww_approval.inbox_grant, ww_approval.inbox_receipts from public, anon, authenticated;

-- One verbatim sticky in the selected project. Never accept an arbitrary
-- workspace patch, a model-selected destination, or a request to edit or erase.
create function ww_approval.capture_inbox(body jsonb, token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g ww_approval.grant_config%rowtype;
  c ww_approval.inbox_grant%rowtype;
  w public.redesigned_workspaces%rowtype;
  receipt ww_approval.inbox_receipts%rowtype;
  stamp timestamptz;
  project_name text;
  content_hash_value bytea;
  note jsonb;
begin
  if current_setting('request.method', true) is distinct from 'POST'
    or jsonb_typeof(body) is distinct from 'object' or octet_length(body::text) > 4096 then
    raise exception 'invalid_request';
  end if;
  if (body - array['requestKey','text']) <> '{}'::jsonb
    or jsonb_typeof(body->'requestKey') is distinct from 'string'
    or body->>'requestKey' !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(body->'text') is distinct from 'string'
    or length(body->>'text') not between 1 and 300
    or body->>'text' !~ '[^[:space:]]' then
    raise exception 'invalid_request';
  end if;
  select * into g from ww_approval.grant_config where singleton for share;
  select * into c from ww_approval.inbox_grant where singleton for update;
  stamp := clock_timestamp();
  if g.enabled is not true or c.enabled is not true or g.expires_at <= stamp or c.expires_at <= stamp
    or c.owner_id <> g.owner_id or c.project_id <> g.project_id or c.parent_hash <> g.token_hash
    or token is null or length(token) not between 32 and 512
    or sha256(convert_to(token,'UTF8')) is distinct from c.capture_hash
    or not exists (select 1 from auth.users u join public.allowed_auth_emails a on a.email=lower(u.email)
      where u.id=g.owner_id) then
    raise exception 'access_denied';
  end if;
  content_hash_value := sha256(convert_to(body->>'text','UTF8'));
  select * into receipt from ww_approval.inbox_receipts
    where owner_id=g.owner_id and request_key=body->>'requestKey';
  if found then
    if receipt.project_id<>g.project_id or receipt.content_hash<>content_hash_value then
      raise exception 'request_conflict';
    end if;
    -- Historical acknowledgement only. Do not recreate dismissed or promoted notes.
    return jsonb_build_object('status','already_received','id',receipt.note_id,'at',receipt.captured_at);
  end if;
  if (select count(*) from ww_approval.inbox_receipts
      where owner_id=g.owner_id and captured_at>stamp - interval '24 hours') >= 30 then
    raise exception 'capture_limit';
  end if;
  select * into w from public.redesigned_workspaces where user_id=g.owner_id for update;
  if not found or w.state->>'format' is distinct from 'workwindow-redesigned'
    or w.state->'version' is distinct from '4'::jsonb
    or jsonb_typeof(w.state->'notes') is distinct from 'array'
    or jsonb_typeof(w.state->'projects') is distinct from 'array' then
    raise exception 'unsupported_workspace';
  end if;
  select min(p->>'title') into project_name from jsonb_array_elements(w.state->'projects') p
    where p->>'id'=g.project_id and jsonb_typeof(p->'title')='string';
  if nullif(btrim(project_name),'') is null or
    (select count(*) from jsonb_array_elements(w.state->'projects') p
      where p->>'id'=g.project_id or p->>'title'=project_name) <> 1 then
    raise exception 'project_not_unique';
  end if;
  stamp := clock_timestamp();
  if g.expires_at <= stamp or c.expires_at <= stamp then raise exception 'access_denied'; end if;
  insert into ww_approval.inbox_receipts(owner_id,project_id,request_key,content_hash,note_id,captured_at)
    values(g.owner_id,g.project_id,body->>'requestKey',content_hash_value,gen_random_uuid(),stamp)
    returning * into receipt;
  note := jsonb_build_object('id',receipt.note_id,'text',body->>'text','project',project_name,
    'projectId',g.project_id,'when',case c.source when 'telegram' then 'From Telegram' else 'From integration' end,
    'capture',jsonb_build_object('via',c.source,'at',stamp,'reviewed',false));
  update public.redesigned_workspaces
    set state=jsonb_set(w.state,'{notes}',jsonb_build_array(note)||(w.state->'notes')),revision=w.revision+1
    where user_id=g.owner_id;
  if not found then raise exception 'unsupported_workspace'; end if;
  return jsonb_build_object('status','captured','id',receipt.note_id,'at',stamp);
end;
$$;
revoke all on function ww_approval.capture_inbox(jsonb,text) from public, anon, authenticated;
grant execute on function ww_approval.capture_inbox(jsonb,text) to anon;
create function public.workwindow_capture_inbox(body jsonb, token text)
returns jsonb language sql security invoker set search_path = '' as $$
  select ww_approval.capture_inbox(body,token);
$$;
revoke all on function public.workwindow_capture_inbox(jsonb,text) from public, anon, authenticated;
grant execute on function public.workwindow_capture_inbox(jsonb,text) to anon;
commit;
