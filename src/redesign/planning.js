import { validDate } from './effort'

// Version 4 uses event.id as the task link (including the existing planner SQL).
// Separate the individual calendar occurrence without changing that contract.
export const bookingKey = (event) => event.bookingId || event.id
export const minutes = (time) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
export const timeString = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
export const dependencies = (task) => [...new Set([...(task.dependencies || []), task.dependsOn].filter(Boolean))]
export const normalizedName = (title) => title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
export const projectIdFor = (state, title) => state.projects.find((p) => p.title === title)?.id || ''

export function tasksFor(state) {
  const tasks = new Map()
  const originals = new Map(state.workItems.map((t) => [t.id, t]))
  for (const source of ['done', 'events', 'todos', 'notes', 'workItems']) {
    for (const row of state[source]) {
      if ((source === 'notes' && row.type !== 'Task') || tasks.has(row.id)) continue
      const meta = state.taskMeta?.[row.id] || {}
      const base = originals.get(row.id)
      const task = { ...row }
      if (source === 'events') {
        // A legacy booking with no separate task has no known deadline.
        delete task.date
        delete task.start
        delete task.end
        delete task.bookingId
        delete task.sessionId
      }
      Object.assign(task, base, meta)
      const status =
        source === 'done'
          ? 'Done'
          : (meta.status !== 'Done' && meta.status) || base?.status || (source === 'notes' ? 'Backlog' : 'Ready')
      const project = state.projects.find((p) => p.id === task.projectId)?.title ?? task.project ?? ''
      tasks.set(row.id, { ...task, id: row.id, title: task.title || row.text, project, status, source })
    }
  }
  return [...tasks.values()]
}

// Keep the existing one-day calendar records. Check both dates before
// inserting anything so a conflict after midnight cannot leave half a booking.
export function bookingSegments(date, start, length, events) {
  if (
    !validDate(date) ||
    !Number.isInteger(length) ||
    length < 1 ||
    length > 1440 ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)
  )
    return []
  const finish = minutes(start) + length
  const segments = [{ date, start, end: timeString(Math.min(finish, 1440)) }]
  if (finish > 1440) {
    const next = new Date(date + 'T12:00:00Z')
    next.setUTCDate(next.getUTCDate() + 1)
    const nextDay = next.toISOString().slice(0, 10)
    if (!validDate(nextDay)) return []
    segments.push({ date: nextDay, start: '00:00', end: timeString(finish - 1440) })
  }
  if (
    segments.some((s) =>
      events.some((e) => e.date === s.date && minutes(s.start) < minutes(e.end) && minutes(s.end) > minutes(e.start)),
    )
  )
    return []
  return segments
}

export function addBooking(state, item, booking) {
  const task = tasksFor(state).find((t) => t.id === item.id)
  if (task && !state.workItems.some((t) => t.id === task.id)) {
    const { source: _source, ...original } = task
    state.workItems.push({ ...original, projectId: projectIdFor(state, task.project) })
  }
  const project = task?.project ?? item.project ?? ''
  const event = {
    ...booking,
    id: item.id,
    title: task?.title || item.title,
    project,
    projectId: projectIdFor(state, project),
  }
  state.events.push(event)
  state.todos = state.todos.filter((t) => t.id !== item.id)
  state.notes = state.notes.filter((t) => t.id !== item.id)
  return event
}

export function deadlinesFor(tasks, windows, date) {
  const done = new Set(tasks.filter((t) => t.status === 'Done').map((t) => t.id))
  const found = windows
    .filter((w) => (w.due || w.end) === date && (w.type === 'project' || !done.has(w.itemId)))
    .map((w) => ({ id: w.id, itemId: w.itemId, title: w.title, kind: 'window', date }))
  for (const t of tasks) {
    if (t.status !== 'Done' && t.date === date && !found.some((d) => d.itemId === t.id))
      found.push({ id: t.id, itemId: t.id, title: t.title, kind: 'task', date })
  }
  return found
}

export function blockingReason(task, byId) {
  if (task.status === 'Done') return ''
  if (task.blocked) return task.blocked
  for (const id of dependencies(task)) {
    const other = byId.get(id)
    if (!other) return 'Missing prerequisite — review task details.'
    if (other.status !== 'Done') return 'Waiting for ' + other.title
  }
  return ''
}

const due = (w) => w.due || w.end
const first = (dates) => dates.filter(Boolean).sort()[0]
const within = (day, w) => day >= w.start && day <= w.end && day <= due(w)
const sum = (items, key) => items.reduce((total, item) => total + item[key], 0)
const groupBy = (rows, key) => {
  const map = new Map()
  for (const row of rows) {
    if (!map.has(row[key])) map.set(row[key], [])
    map.get(row[key]).push(row)
  }
  return map
}

export function freeIntervals(events, start, end) {
  const gaps = []
  let cursor = start
  for (const event of [...events].sort((a, b) => minutes(a.start) - minutes(b.start))) {
    const from = minutes(event.start),
      to = minutes(event.end)
    if (from >= end) break
    if (from > cursor) gaps.push([cursor, from])
    cursor = Math.max(cursor, to)
  }
  if (cursor < end) gaps.push([cursor, end])
  return gaps
}

// A shared planning horizon for all kinds of tasks. Manual bookings and
// credit for time already reserved intentionally use the full calendar day.
const planningStart = 8 * 60
const planningEnd = 21 * 60
export const planningLabel = '8 AM–9 PM'
export function planningGaps(events, nowMinutes = 0) {
  return freeIntervals(events, Math.max(planningStart, nowMinutes), planningEnd)
}

export function canSuggestOn(plan, day) {
  if (!plan) return true
  return (
    !plan.blocked &&
    (!plan.task.date || day <= plan.task.date) &&
    (!plan.windows.length || plan.windows.some((w) => within(day, w))) &&
    (!plan.slots.length || plan.slots.some((s) => s.left > 0 && within(day, s.w)))
  )
}

export const intervalMinutes = (ranges) => ranges.reduce((total, [a, b]) => total + b - a, 0)

// Actual work reduces the original estimate exactly once, regardless of when it
// was logged. Future time is a reservation, never evidence of work performed.
export function taskCoverage(task, windows, events, today, projectWindows = [], nowMinutes = 0, logged = 0) {
  const slots = windows.map((w) => ({ w, left: w.effort })).sort((a, b) => due(a.w).localeCompare(due(b.w)))
  const estimate = sum(slots, 'left')
  let credit = logged
  for (const slot of slots) {
    const applied = Math.min(slot.left, credit)
    slot.left -= applied
    credit -= applied
  }
  const remaining = task.status === 'Done' ? 0 : sum(slots, 'left')
  let booked = 0
  for (const event of events.filter((e) => e.id === task.id).sort((a, b) => a.date.localeCompare(b.date))) {
    const day = event.date
    if (
      day < today ||
      (task.date && day > task.date) ||
      (projectWindows.length && !projectWindows.some((w) => within(day, w)))
    )
      continue
    let available = minutes(event.end) - Math.max(minutes(event.start), day === today ? nowMinutes : 0)
    if (available <= 0 || (slots.length && !slots.some((s) => within(day, s.w)))) continue
    booked += available
    for (const slot of slots) {
      if (!within(day, slot.w)) continue
      const used = Math.min(slot.left, available)
      slot.left -= used
      available -= used
      if (!available) break
    }
  }
  return { estimate, logged, remaining, booked, missing: task.status === 'Done' ? 0 : sum(slots, 'left'), slots }
}

const stages = ['In progress', 'Ready', 'Backlog']
const rank = (a, b) =>
  Number(a.future) - Number(b.future) ||
  a.due.localeCompare(b.due) ||
  b.unblocks - a.unblocks ||
  Number(b.intended) - Number(a.intended) ||
  stages.indexOf(a.task.status) - stages.indexOf(b.task.status) ||
  a.task.id.localeCompare(b.task.id)

// Compute once per workspace snapshot. Project summaries are views of this
// allocation, so the order in which projects render cannot consume time twice.
export function workspacePlan(state, tasks, today, nowMinutes = 0) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const projectIds = new Map(state.projects.map((p) => [p.title, p.id]))
  const projectWindows = new Map(state.projects.map((p) => [p.id, []]))
  const ranges = groupBy(
    state.workWindows.filter((w) => w.type !== 'project'),
    'itemId',
  )
  for (const w of state.workWindows)
    if (w.type === 'project') projectWindows.get(w.itemId || projectIds.get(w.title))?.push(w)
  const intended = new Set(
    [...state.todos.filter((t) => t.plannedFor === today), ...state.events.filter((e) => e.date === today)].map(
      (t) => t.id,
    ),
  )
  const unblocks = new Map()
  for (const task of tasks)
    if (task.status !== 'Done') for (const id of dependencies(task)) unblocks.set(id, (unblocks.get(id) || 0) + 1)
  const events = groupBy(state.events, 'id')
  const logs = groupBy(state.effortLog || [], 'taskId')
  const plans = tasks.map((task) => {
    const projectId = task.projectId || projectIds.get(task.project) || ''
    const windows = projectWindows.get(projectId) || []
    const taskWindows = ranges.get(task.id) || []
    const nextStart = first(taskWindows.filter((w) => due(w) >= today).map((w) => w.start))
    const coverage = taskCoverage(
      task,
      taskWindows,
      events.get(task.id) || [],
      today,
      windows,
      nowMinutes,
      sum(logs.get(task.id) || [], 'minutes'),
    )
    return {
      task,
      projectId,
      windows,
      ...coverage,
      blocked: blockingReason(task, byId),
      intended: intended.has(task.id),
      due: first([task.date, ...taskWindows.map(due)]) || '9999-12-31',
      future: !!nextStart && nextStart > today,
      unblocks: unblocks.get(task.id) || 0,
      shortfall: 0,
      suggestions: [],
    }
  })
  const available = plans.filter((p) => p.task.status !== 'Done' && !p.blocked).sort(rank)
  const suggestions = allocate(available, state, today, nowMinutes)
  return {
    plans: new Map(plans.map((p) => [p.task.id, p])),
    projects: groupBy(plans, 'projectId'),
    projectWindows,
    suggestions,
  }
}

export function projectDeadline(windows, today) {
  return first(windows.map(due).filter((day) => day >= today)) || windows.map(due).sort().at(-1)
}

export function projectSummary(
  state,
  project,
  tasks,
  today,
  weekStart,
  nowMinutes = 0,
  plan = workspacePlan(state, tasks, today, nowMinutes),
) {
  const members = plan.projects.get(project.id) || []
  const windows = plan.projectWindows.get(project.id) || []
  const open = members.filter((p) => p.task.status !== 'Done')
  const blocked = open.filter((p) => p.blocked).map((p) => p.task)
  const next = open.filter((p) => !p.blocked).sort(rank)[0]
  const recent = members
    .map((p) => p.task)
    .filter((t) => t.status === 'Done' && t.completedOn >= weekStart && t.completedOn <= today)
    .sort((a, b) => b.completedOn.localeCompare(a.completedOn))
  return {
    forecast: {
      suggestions: plan.suggestions.filter((s) => plan.plans.get(s.taskId).projectId === project.id),
      shortfall: sum(open, 'shortfall'),
    },
    tasks: members.map((p) => p.task),
    done: members.length - open.length,
    blocked,
    next: next?.task,
    nextDue: next?.due === '9999-12-31' ? null : next?.due,
    unblocks: next?.unblocks || 0,
    windows,
    open: open.map((p) => p.task),
    deadline: projectDeadline(windows, today),
    booked: sum(open, 'booked'),
    missing: sum(open, 'missing'),
    remaining: sum(open, 'remaining'),
    logged: sum(members, 'logged'),
    estimatedCount: open.filter((p) => p.estimate > 0).length,
    openEffort: sum(open, 'estimate'),
    recent,
  }
}

// Project boundaries can shorten an individual task's effective deadline.
// Each job owns an independent remaining estimate. No stored data is changed.
function allocate(available, state, today, nowMinutes) {
  const jobs = available
    .flatMap((p) =>
      p.slots
        .filter((s) => s.left > 0)
        .map(({ w, left }) => {
          let end = first([w.end, due(w), p.task.date])
          if (p.windows.length) {
            const eligible = p.windows.filter(
              (range) => range.start <= end && first([range.end, due(range)]) >= w.start,
            )
            if (eligible.length)
              end = first([
                end,
                eligible
                  .map((range) => first([range.end, due(range)]))
                  .sort()
                  .at(-1),
              ])
          }
          return { p, start: w.start, end, left }
        }),
    )
    .sort((a, b) => a.end.localeCompare(b.end) || rank(a.p, b.p))
  const suggestions = []
  if (!jobs.length) return suggestions
  const events = groupBy(state.events, 'date')
  const date = new Date(today + 'T12:00:00Z')
  let day = today
  for (let i = 0; i < 30 && day <= jobs.at(-1).end; i++) {
    const gaps = planningGaps(events.get(day) || [], i === 0 ? nowMinutes : 0)
    for (const [from, to] of gaps) {
      let cursor = from
      for (const job of jobs) {
        if (to <= cursor) break
        if (
          !job.left ||
          day < job.start ||
          day > job.end ||
          (job.p.windows.length && !job.p.windows.some((w) => within(day, w)))
        )
          continue
        while (job.left && to > cursor) {
          const length = Math.min(120, to - cursor, job.left)
          const suggestion = {
            taskId: job.p.task.id,
            date: day,
            start: timeString(cursor),
            end: timeString(cursor + length),
          }
          suggestions.push(suggestion)
          job.p.suggestions.push(suggestion)
          cursor += length
          job.left = Math.max(0, job.left - length)
        }
      }
    }
    date.setUTCDate(date.getUTCDate() + 1)
    day = date.toISOString().slice(0, 10)
    if (jobs.every((j) => !j.left)) break
  }
  for (const job of jobs) if (job.end < day) job.p.shortfall += job.left
  return suggestions
}

// Resizing a window changes flexible work, never silently deletes named overhead.
export function resizeParts(parts, effort) {
  if (!parts?.length) return [['Focus', effort]]
  if (parts.reduce((sum, [, n]) => sum + n, 0) === effort) return parts
  const fixed = parts.filter(([name]) => name !== 'Focus')
  const remaining = effort - fixed.reduce((sum, [, n]) => sum + n, 0)
  if (remaining < 0) return null
  if (!remaining) return fixed
  if (fixed.length === parts.length) return [...fixed, ['Focus', remaining]]
  const index = parts.findIndex(([name]) => name === 'Focus')
  return [...fixed.slice(0, index), ['Focus', remaining], ...fixed.slice(index)]
}
