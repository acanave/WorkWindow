import { captureLabel } from './captureSources'
import { validDate as day } from './effort'
import { FORMAT, migrateWorkspace, workspaceContent } from './model'
import { bookingKey, minutes, normalizedName } from './planning'

const collections = ['notes', 'todos', 'workItems', 'done', 'events', 'projects', 'workWindows', 'reminders']
export const hasRecords = (state) =>
  collections.some((k) => state[k].length > 0) ||
  !!state.captureDraft?.text ||
  !!state.effortLog?.length ||
  !!state.legacyBackup ||
  !!state.deferredLog?.length ||
  !!Object.keys(state.taskMeta || {}).length
const record = (value) => value && typeof value === 'object' && !Array.isArray(value)
const text = (value) => typeof value === 'string' && !!value.trim()
function check(ok) {
  if (!ok) throw new Error('Invalid WorkWindow backup. No data was imported.')
}
const clock = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const timestamp = (value) =>
  typeof value === 'string' &&
  value.length === 16 &&
  day(value.slice(0, 10)) &&
  value[10] === 'T' &&
  clock(value.slice(11))
function validateEvent(e) {
  check(
    record(e) && text(e.id) && text(e.title) && day(e.date) && clock(e.start) && (clock(e.end) || e.end === '24:00'),
  )
  check(minutes(e.end) > minutes(e.start) && (e.detail == null || typeof e.detail === 'string'))
}
function validateFields(row) {
  check(record(row))
  for (const key of [
    'project',
    'title',
    'text',
    'notes',
    'description',
    'blocked',
    'detail',
    'dependsOn',
    'projectId',
    'bookingId',
    'sessionId',
  ]) {
    check(row[key] == null || typeof row[key] === 'string')
  }
  for (const key of ['date', 'plannedFor', 'completedOn']) if (row[key]) check(day(row[key]))
  if (row.capture != null) {
    const { via, reviewed, at } = row.capture
    check(
      captureLabel(via) !== undefined &&
        typeof reviewed === 'boolean' &&
        text(at) &&
        day(at.slice(0, 10)) &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(at) &&
        Number.isFinite(Date.parse(at)),
    )
  }
  if (row.reminderAt) check(timestamp(row.reminderAt))
  if (row.dependencies) check(Array.isArray(row.dependencies) && row.dependencies.every(text))
  if (row.bookings) {
    check(Array.isArray(row.bookings))
    for (const b of row.bookings) {
      validateEvent(b)
      check(b.id === row.id)
    }
  }
}

// Only user-selected native exports. Never import into a connected workspace,
// never overwrite existing records, and don't reinstate stale navigation state.
export function parseBackup(json) {
  const raw = JSON.parse(json)
  check(raw?.format === FORMAT && raw.version === 4 && record(raw.taskMeta))
  const state = migrateWorkspace(raw)
  for (const name of collections) {
    const seen = new Set()
    for (const row of state[name]) {
      validateFields(row)
      const key = name === 'events' ? bookingKey(row) : row.id
      check(text(row.id) && text(key) && !seen.has(key))
      seen.add(key)
      check(name === 'notes' ? text(row.text) : text(row.title || row.text))
    }
  }
  const ids = new Set(
    [
      ...state.workItems,
      ...state.events,
      ...state.done,
      ...state.todos,
      ...state.notes.filter((n) => n.type === 'Task'),
    ].map((t) => t.id),
  )
  check((state.effortLog || []).every((entry) => ids.has(entry.taskId)))
  for (const row of Object.values(state.taskMeta)) validateFields(row)
  for (const event of state.events) validateEvent(event)
  for (const reminder of state.reminders) check(timestamp(reminder.at))
  for (const w of state.workWindows) {
    check(
      text(w.itemId) &&
        ['project', 'task'].includes(w.type) &&
        day(w.start) &&
        day(w.end) &&
        w.start <= w.end &&
        day(w.due || w.end),
    )
    check(Number.isFinite(w.effort) && w.effort > 0)
    if (w.parts)
      check(
        Array.isArray(w.parts) &&
          w.parts.every((part) => Array.isArray(part) && text(part[0]) && Number.isFinite(part[1]) && part[1] >= 0),
      )
  }
  check(new Set(state.projects.map((p) => normalizedName(p.title))).size === state.projects.length)
  if (state.deferredLog) check(Array.isArray(state.deferredLog) && state.deferredLog.every(record))
  const safe = workspaceContent(state)
  if (state.captureDraft) {
    const draft = state.captureDraft
    check(
      record(draft) && typeof draft.text === 'string' && ['Sticky', 'Project', 'Reminder', 'Task'].includes(draft.type),
    )
    safe.captureDraft = draft
  }
  return safe
}
