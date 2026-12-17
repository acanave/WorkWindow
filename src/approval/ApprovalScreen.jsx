import { useEffect, useRef, useState } from 'react'
import './approval.css'

const messages = {
  stale_proposal: 'Your workspace changed. Cancel this proposal and ask the assistant for a new one to review.',
  proposal_changed: 'This proposal no longer matches. Ask the assistant for a new proposal.',
  proposal_not_pending: 'This proposal has expired or was cancelled. Check its status before continuing.',
  integration_disabled: 'Task approvals are unavailable. No new approval can be submitted.',
  access_denied: 'This proposal is not available to this account.',
  owner_confirmation_required: 'Sign in with the WorkWindow owner account to review this proposal.',
  grant_changed: 'Project access changed. Ask the assistant for a new proposal.',
  daily_write_limit: 'The daily task-change limit has been reached. No change was made.',
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const fields = ['title', 'description']

function matchesChange(p) {
  const { before, after, patch } = p
  if (!patch || !Object.keys(patch).every((field) => fields.includes(field))) return false
  if (p.operation === 'create') {
    return (
      before === null &&
      after.status === 'Backlog' &&
      after.title === patch.title &&
      after.description === (patch.description ?? '')
    )
  }
  return (
    before?.id === p.taskId &&
    before.project === p.projectTitle &&
    before.status === after.status &&
    fields.every(
      (field) =>
        typeof before[field] === 'string' &&
        after[field] === (Object.hasOwn(patch, field) ? patch[field] : before[field]),
    ) &&
    fields.some((field) => before[field] !== after[field])
  )
}

function matchesReceipt({ proposal, digest }, receipt) {
  return (
    receipt?.status === 'committed' &&
    receipt.id === proposal.id &&
    receipt.taskId === proposal.taskId &&
    receipt.digest === digest &&
    receipt.revision === proposal.expectedRevision + 1
  )
}

function validRecord(data, id, ownerId) {
  const p = data?.proposal
  return (
    p?.schemaVersion === 1 &&
    p.id === id &&
    p.ownerId === ownerId &&
    p.source === 'workItems' &&
    ['create', 'update'].includes(p.operation) &&
    ['pending', 'committed', 'cancelled', 'expired'].includes(data.status) &&
    /^[0-9a-f]{64}$/.test(data.digest) &&
    typeof p.projectId === 'string' &&
    typeof p.projectTitle === 'string' &&
    typeof p.taskId === 'string' &&
    Number.isFinite(Date.parse(p.expiresAt)) &&
    p.after?.id === p.taskId &&
    p.after?.project === p.projectTitle &&
    typeof p.after?.title === 'string' &&
    typeof p.after?.description === 'string' &&
    typeof p.after?.status === 'string' &&
    Number.isSafeInteger(p.expectedRevision) &&
    matchesChange(p) &&
    (data.status === 'committed' ? matchesReceipt(data, data.receipt) : data.receipt == null)
  )
}

function TaskChange({ proposal }) {
  const { before, after } = proposal
  const titleChanged = before && before.title !== after.title
  return (
    <>
      <div className="approval-context">
        <span dir="auto">{proposal.projectTitle}</span>
        <span>{after.status}</span>
      </div>
      {!titleChanged && <h2 dir="auto">{after.title}</h2>}
      {!before && (
        <p className="approval-value" dir="auto">
          {after.description || <em>No description</em>}
        </p>
      )}
      {before &&
        fields.map(
          (field) =>
            before[field] !== after[field] && (
              <section className="approval-change" key={field}>
                <h2>{field === 'title' ? 'Title' : 'Description'}</h2>
                <dl>
                  <dt>Before</dt>
                  <dd dir="auto">{before[field] || <em>Empty</em>}</dd>
                  <dt>After</dt>
                  <dd dir="auto">{after[field] || <em>Empty (cleared)</em>}</dd>
                </dl>
              </section>
            ),
        )}
      <details>
        <summary>Task details</summary>
        <dl>
          <dt>Project ID</dt>
          <dd>{proposal.projectId}</dd>
          <dt>Task ID</dt>
          <dd>{proposal.taskId}</dd>
          {before && before.description === after.description && (
            <>
              <dt>Description (unchanged)</dt>
              <dd dir="auto">{after.description || <em>Empty</em>}</dd>
            </>
          )}
        </dl>
      </details>
    </>
  )
}

export default function ApprovalScreen({ client, user, proposalId, onSignOut }) {
  const [record, setRecord] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [reload, setReload] = useState(0)
  const lock = useRef(false)
  const active = useRef(null)
  const generation = useRef(0)

  useEffect(() => {
    const current = ++generation.current
    const controller = new AbortController()
    active.current = controller
    lock.current = true
    setBusy(true)
    setRecord(null)
    setProblem('')
    const timer = setTimeout(() => controller.abort(), 15000)
    async function load() {
      try {
        if (!uuid.test(proposalId)) throw new Error('invalid_proposal')
        const { data, error } = await client
          .rpc('workwindow_task_approval', { action: 'read', body: { id: proposalId } })
          .abortSignal(controller.signal)
        if (error) throw error
        if (!validRecord(data, proposalId, user.id)) throw new Error('invalid_proposal')
        if (generation.current === current) setRecord(data)
      } catch (error) {
        if (generation.current === current)
          setProblem(messages[error.message] || 'Unable to load this proposal. Check your sign-in and try again.')
      } finally {
        clearTimeout(timer)
        if (generation.current === current) {
          lock.current = false
          setBusy(false)
        }
      }
    }
    load()
    return () => {
      generation.current = current + 1
      controller.abort()
      active.current?.abort()
    }
  }, [client, user.id, proposalId, reload])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  async function decide(action) {
    if (lock.current || !record || record.status !== 'pending') return
    if (Date.now() >= Date.parse(record.proposal.expiresAt)) return
    lock.current = true
    setBusy(true)
    setProblem('')
    const current = generation.current
    const controller = new AbortController()
    active.current = controller
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const { data, error } = await client
        .rpc('workwindow_task_approval', {
          action,
          body: { id: record.proposal.id, digest: record.digest },
        })
        .abortSignal(controller.signal)
      if (error) throw error
      const cancelled = action === 'cancel' && data?.id === record.proposal.id && data.status === 'cancelled'
      if (!cancelled && !matchesReceipt(record, data)) throw new Error('invalid_receipt')
      if (generation.current === current) setRecord({ ...record, status: data.status, receipt: data })
    } catch (error) {
      if (generation.current === current)
        setProblem(messages[error.message] || 'The result is uncertain. Check status before trying again.')
    } finally {
      clearTimeout(timer)
      if (generation.current === current) {
        lock.current = false
        setBusy(false)
      }
    }
  }

  const p = record?.proposal
  const expired = record?.status === 'expired' || (record?.status === 'pending' && now >= Date.parse(p.expiresAt))
  const pending = record?.status === 'pending' && !expired
  const heading = p ? (p.operation === 'create' ? 'Create task' : 'Update task') : 'Review task change'
  const committed = record?.status === 'committed'
  return (
    <main className="approval-page">
      <header>
        <strong>WorkWindow</strong>
        {onSignOut && (
          <button disabled={busy} onClick={onSignOut}>
            Sign out
          </button>
        )}
      </header>
      <section className="approval-card" aria-labelledby="approval-heading">
        <h1 id="approval-heading">{heading}</h1>
        {p && <TaskChange proposal={p} />}
        {problem && <p role="alert">{problem}</p>}
        <div role="status" className={committed ? 'approval-saved' : undefined}>
          {busy && 'Checking…'}
          {!busy && committed && (p.operation === 'create' ? 'Task created.' : 'Task updated.')}
          {!busy && record?.status === 'cancelled' && 'Proposal cancelled. No task change was made.'}
          {!busy && expired && 'Proposal expired. Ask the assistant for a new proposal.'}
          {!busy && pending && !problem && (
            <>
              Review by{' '}
              <time dateTime={p.expiresAt}>
                {new Date(p.expiresAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                  second: '2-digit',
                  timeZoneName: 'short',
                })}
              </time>
            </>
          )}
        </div>
        {pending && (
          <div className="approval-actions">
            <button disabled={busy || !!problem} onClick={() => decide('approve')}>
              Approve exact changes
            </button>
            <button disabled={busy} onClick={() => decide('cancel')}>
              Cancel proposal
            </button>
          </div>
        )}
      </section>
      <footer>
        <a href="/">Back to workspace</a>
        <button disabled={busy} onClick={() => setReload((value) => value + 1)}>
          Check status
        </button>
      </footer>
    </main>
  )
}
