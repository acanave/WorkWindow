import { captureLabel } from './captureSources'
import { projectDeadline } from './planning'

// Incoming text stays inert until the owner chooses how to use it.
export const awaitingReview = (note) =>
  !!captureLabel(note.capture?.via) && note.capture.reviewed === false && !note.type

export function inboxNotes(notes, expanded) {
  const pending = notes.filter(awaitingReview)
  const ordered = pending.length ? [...pending, ...notes.filter((n) => !awaitingReview(n))] : notes
  const sources = new Set(pending.map((note) => note.capture.via))
  const source = sources.size === 1 && !sources.has('external') ? captureLabel(pending[0].capture.via) : null
  return { count: pending.length, source, visible: expanded ? ordered : ordered.slice(0, 3) }
}

// A conversion moves one record. Preserve identity and provenance without
// turning "tomorrow" in an old message into a deadline relative to review time.
export function reviewCapture(state, note, action, today) {
  const index = state.notes.indexOf(note)
  if (index < 0 || !awaitingReview(note) || !['keep', 'today', 'task', 'dismiss'].includes(action)) return
  const capture = { ...note.capture, reviewed: true }
  state.notes.splice(index, 1)
  let target, inserted
  if (action === 'keep') {
    target = state.notes
    inserted = { ...note, capture }
    target.splice(index, 0, inserted)
  } else if (action === 'task' || action === 'today') {
    const project = state.projects.find((p) => p.id === note.projectId)
    // Keep the original if it cannot fit the board's single-line title field.
    const firstLine = note.text.trim().split(/[\r\n]/, 1)[0]
    const title = firstLine.length <= 180 ? firstLine : firstLine.slice(0, 179).replace(/[\uD800-\uDBFF]$/, '') + '…'
    const task = { id: note.id, title, project: project?.title || '', projectId: project?.id || '', capture }
    if (title !== note.text) task.notes = note.text
    target = action === 'today' ? state.todos : state.workItems
    inserted = action === 'today' ? { ...task, plannedFor: today } : { ...task, status: 'Backlog' }
    target.push(inserted)
  }
  // The controller expires this one-step undo on the next content change.
  return () => {
    if (target) {
      const position = target.indexOf(inserted)
      if (position < 0) return
      target.splice(position, 1)
    }
    state.notes.splice(index, 0, note)
  }
}

// A single actionable entry per open task, regardless of the number of bookings.
export function deadlineRows(plan, projects, today, through) {
  const rows = []
  for (const { task, blocked, due } of plan.plans.values()) {
    if (task.status !== 'Done' && due && due <= through)
      rows.push({
        task,
        due,
        title: task.title,
        context: [task.project, blocked ? 'Blocked' : ''].filter(Boolean).join(' · '),
      })
  }
  for (const project of projects) {
    const members = plan.projects.get(project.id) || []
    if (members.length && members.every((p) => p.task.status === 'Done')) continue
    const due = projectDeadline(plan.projectWindows.get(project.id) || [], today)
    if (due && due <= through) rows.push({ project, due, title: project.title, context: 'Project deadline' })
  }
  return rows.sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title))
}
