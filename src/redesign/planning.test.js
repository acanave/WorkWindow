import { describe, it, expect } from 'vitest'
import { emptyWorkspace } from './model'
import {
  resizeParts,
  workspacePlan,
  bookingSegments,
  bookingKey,
  deadlinesFor,
  projectSummary,
  tasksFor,
  freeIntervals,
  planningGaps,
  intervalMinutes,
  taskCoverage,
  blockingReason,
} from './planning'
const project = { title: 'Test', id: 'p' }
const task = { title: 'Draft', id: 'a', status: 'Ready', project: 'Test' }
const today = '2030-06-03',
  fri = '2030-06-07'
const range = { id: 'w', itemId: 'a', type: 'task', start: today, end: fri, due: fri, effort: 60 }
const event = { id: 'a', title: 'Draft', project: 'Test', date: today, start: '10:00', end: '11:00' }
function summary(data) {
  const state = { ...emptyWorkspace(), projects: [project], workItems: [task], ...data }
  return projectSummary(state, project, tasksFor(state), today, '2030-05-28')
}
describe('planning rules', () => {
  it('preserves event-only compatibility without inferring a deadline', () => {
    const state = { ...emptyWorkspace(), events: [event] }
    expect(bookingKey(event)).toBe('a')
    expect(tasksFor(state)[0].date).toBeUndefined()
    expect(deadlinesFor(tasksFor(state), [], today)).toEqual([])
  })
  it('restores the original blocker, status, and deadline for booked work', () => {
    const s = summary({
      workItems: [{ ...task, status: 'In progress', blocked: 'Review', date: fri }],
      events: [event],
    })
    expect(s.blocked[0]).toMatchObject({ blocked: 'Review', date: fri, status: 'In progress' })
    expect(s.next).toBeUndefined()
  })
  it('does not double-credit a booking in overlapping windows', () => {
    expect(taskCoverage(task, [range, { ...range, id: 'w2' }], [event], today)).toMatchObject({
      estimate: 120,
      booked: 60,
      missing: 60,
    })
  })
  it('prevents one overbooked task from covering another', () => {
    const s = summary({
      workItems: [task, { ...task, id: 'b' }],
      workWindows: [range, { ...range, id: 'w2', itemId: 'b' }],
      events: [{ ...event, end: '12:00' }],
    })
    expect(s.booked).toBe(120)
    expect(s.missing).toBe(60)
  })
  it('uses both task and project boundaries inclusively', () => {
    expect(taskCoverage(task, [range], [{ ...event, date: fri }], today).missing).toBe(0)
    expect(taskCoverage(task, [range], [event], today, [{ ...range, start: '2030-06-04' }]).missing).toBe(60)
    expect(taskCoverage({ ...task, date: today }, [range], [{ ...event, date: fri }], today).missing).toBe(60)
  })
  it('does not merge two tasks with the same name', () => {
    expect(
      deadlinesFor(
        [
          { ...task, date: fri },
          { ...task, id: 'b', date: fri },
        ],
        [range],
        fri,
      ),
    ).toHaveLength(2)
  })
  it('uses all dependencies, including unknown prerequisites', () => {
    expect(blockingReason({ ...task, dependencies: ['missing'] }, new Map())).toMatch(/Missing/)
    const s = summary({ workItems: [{ ...task, id: 'second' }, task, { ...task, id: 'third', dependencies: ['a'] }] })
    expect(s.next.id).toBe('a')
    expect(s.unblocks).toBe(1)
  })
  it('prefers the earlier deadline among available tasks', () => {
    expect(
      summary({
        workItems: [
          { ...task, date: fri },
          { ...task, id: 'b', date: today },
        ],
      }).next.id,
    ).toBe('b')
  })
  it('merges busy intervals within the requested bounds', () => {
    expect(
      freeIntervals([event, { start: '10:30', end: '11:30' }, { start: '08:00', end: '09:30' }], 540, 720),
    ).toEqual([
      [570, 600],
      [690, 720],
    ])
  })
})
describe('capacity and schedule recovery', () => {
  const onlyToday = { ...range, end: today, due: today }
  it('offers split sessions around other projects and never changes the calendar', () => {
    const events = [{ ...event, id: 'external', project: 'Other', start: '09:30', end: '16:30' }]
    const state = { ...emptyWorkspace(), projects: [project], workItems: [task], workWindows: [onlyToday], events }
    const before = structuredClone(state)
    const { forecast } = projectSummary(state, project, tasksFor(state), today, today, 540)
    expect(forecast.shortfall).toBe(0)
    expect(forecast.suggestions.map((s) => [s.start, s.end])).toEqual([
      ['09:00', '09:30'],
      ['16:30', '17:00'],
    ])
    expect(state).toEqual(before)
  })
  it('reserves one remaining gap once and favors the earliest deadline', () => {
    const s = summary({
      workItems: [task, { ...task, id: 'b' }],
      events: [{ ...event, id: 'else', start: '00:00', end: '20:00' }],
      workWindows: [onlyToday, { ...onlyToday, id: 'w2', itemId: 'b' }],
    })
    expect(s.forecast.shortfall).toBe(60)
    expect(s.forecast.suggestions).toHaveLength(1)
  })
  it('replans a missed block from now, without moving it', () => {
    const state = {
      ...emptyWorkspace(),
      projects: [project],
      workItems: [task],
      workWindows: [onlyToday],
      events: [event],
    }
    const s = projectSummary(state, project, tasksFor(state), today, today, 20 * 60 + 15)
    expect(s.booked).toBe(0)
    expect(s.forecast.shortfall).toBe(15)
    expect(s.forecast.suggestions[0].start).toBe('20:15')
  })
  it('does not suggest blocked work or report an unexamined future deadline as impossible', () => {
    expect(
      summary({ workItems: [{ ...task, blocked: 'Waiting' }], workWindows: [range] }).forecast.suggestions,
    ).toEqual([])
    const later = { ...range, start: '2031-01-01', end: '2031-01-02', due: '2031-01-02' }
    expect(summary({ workWindows: [later] }).forecast).toEqual({ suggestions: [], shortfall: 0 })
  })
})
it('keeps travel and setup intact when changing focus time', () => {
  const parts = [
    ['Travel', 60],
    ['Setup', 15],
    ['Focus', 60],
    ['Buffer', 15],
  ]
  expect(resizeParts(parts, 180)).toEqual([
    ['Travel', 60],
    ['Setup', 15],
    ['Focus', 90],
    ['Buffer', 15],
  ])
  expect(resizeParts(parts, 45)).toBeNull()
  expect(parts[2][1]).toBe(60)
})

describe('shared calendar, any hour', () => {
  const second = { id: 'p2', title: 'Second' }
  const b = { ...task, id: 'b', project: second.title, projectId: second.id }
  function scenario(patch = {}) {
    const state = {
      ...emptyWorkspace(),
      projects: [project, second],
      workItems: [task, b],
      workWindows: [range, { ...range, id: 'w2', itemId: 'b', end: today, due: today }],
      ...patch,
    }
    return { state, plan: workspacePlan(state, tasksFor(state), today) }
  }
  it('gives the earlier deadline the first gap across projects and ignores render order', () => {
    const { state, plan } = scenario()
    expect(plan.suggestions.map((s) => [s.taskId, s.start, s.end])).toEqual([
      ['b', '08:00', '09:00'],
      ['a', '09:00', '10:00'],
    ])
    const reversed = { ...state, projects: [second, project], workItems: [b, task] }
    expect(workspacePlan(reversed, tasksFor(reversed), today).suggestions).toEqual(plan.suggestions)
    expect(projectSummary(state, project, tasksFor(state), today, today).forecast.suggestions).toEqual([
      plan.suggestions[1],
    ])
    expect(state.events).toHaveLength(0)
  })
  it('accounts for standalone tasks and booked time on the same calendar', () => {
    const { plan } = scenario({
      events: [{ ...event, id: 'busy', start: '00:00', end: '19:47' }],
      workItems: [task, { ...b, project: '', projectId: '' }],
    })
    expect(plan.suggestions.map((s) => [s.taskId, s.date, s.start, s.end])).toEqual([
      ['b', today, '19:47', '20:47'],
      ['a', today, '20:47', '21:00'],
      ['a', '2030-06-04', '08:00', '08:47'],
    ])
  })
  it('does not let blocked or completed tasks claim the last opening', () => {
    const { plan } = scenario({
      workItems: [task, { ...b, blocked: 'Review' }],
      events: [{ ...event, id: 'busy', start: '00:00', end: '20:00' }],
    })
    expect(plan.suggestions[0].taskId).toBe('a')
    expect(plan.plans.get('b').suggestions).toEqual([])
  })
  it('does not spend another project’s last hour twice', () => {
    const { plan } = scenario({
      events: [{ ...event, id: 'busy', start: '09:00', end: '24:00' }],
      workWindows: [
        { ...range, due: today, end: today },
        { ...range, id: 'w2', itemId: 'b', end: today, due: today },
      ],
    })
    expect(plan.suggestions).toHaveLength(1)
    expect([...plan.plans.values()].reduce((n, p) => n + p.shortfall, 0)).toBe(60)
  })
  it('considers project windows when choosing which project gets the earlier hour', () => {
    const { plan } = scenario({
      workWindows: [
        range,
        { ...range, id: 'w2', itemId: 'b' },
        { ...range, id: 'wp', type: 'project', itemId: second.id, due: today, end: today },
      ],
    })
    expect(plan.suggestions[0].taskId).toBe('b')
  })
  it('supports Saturday nights, Sunday mornings and year rollover', () => {
    for (const [date, next] of [
      ['2030-06-08', '2030-06-09'],
      ['2030-12-31', '2031-01-01'],
      ['2032-02-28', '2032-02-29'],
    ]) {
      expect(bookingSegments(date, '23:59', 17, [])).toEqual([
        { date, start: '23:59', end: '24:00' },
        { date: next, start: '00:00', end: '00:16' },
      ])
    }
    expect(bookingSegments(today, '00:00', 1440, [])).toEqual([{ date: today, start: '00:00', end: '24:00' }])
  })
  it('rejects the entire session on a second-day collision and permits adjacent blocks', () => {
    const next = { date: '2030-06-04', start: '00:15', end: '01:00' }
    expect(bookingSegments(today, '23:45', 31, [next])).toEqual([])
    expect(bookingSegments(today, '23:45', 30, [next])).toHaveLength(2)
  })
  it('credits actual minutes separately from scheduled time and clamps remaining without losing overtime', () => {
    const { plan } = scenario({
      events: [{ ...event, end: '10:15' }],
      effortLog: [
        { taskId: 'a', date: today, minutes: 20 },
        { taskId: 'a', date: today, minutes: 10 },
        { taskId: 'b', date: today, minutes: 75 },
      ],
    })
    expect(plan.plans.get('a')).toMatchObject({ estimate: 60, logged: 30, remaining: 30, booked: 15, missing: 15 })
    expect(plan.plans.get('b')).toMatchObject({
      estimate: 60,
      logged: 75,
      remaining: 0,
      booked: 0,
      missing: 0,
      suggestions: [],
    })
  })
  it('never infers logged time from a past booking or completion', () => {
    const { plan } = scenario({ events: [{ ...event, date: '2030-06-01' }], done: [{ ...b, completedOn: today }] })
    expect(plan.plans.get('a')).toMatchObject({ logged: 0, missing: 60, booked: 0 })
    expect(plan.plans.get('b')).toMatchObject({ logged: 0, remaining: 0, suggestions: [] })
  })
})

describe('daily planning for personal and professional tasks', () => {
  it('counts only remaining gaps within 8 AM to 9 PM without double counting busy time', () => {
    const busy = [
      { start: '06:00', end: '08:30' },
      { start: '08:15', end: '09:00' },
      { start: '12:00', end: '13:00' },
      { start: '20:30', end: '22:30' },
      { start: '22:30', end: '23:45' },
    ]
    expect(intervalMinutes(planningGaps([]))).toBe(13 * 60)
    expect(planningGaps(busy, 7 * 60)).toEqual([
      [540, 720],
      [780, 1230],
    ])
    expect(planningGaps(busy, 12 * 60 + 18)).toEqual([[780, 1230]])
    expect(planningGaps([], 21 * 60 - 1)).toEqual([[1259, 1260]])
    expect(planningGaps([], 21 * 60)).toEqual([])
  })
  it('shares Saturday across a client deadline, a personal errand and an evening reservation', () => {
    const day = '2030-06-08'
    const state = {
      ...emptyWorkspace(),
      projects: [project],
      workItems: [
        { ...task, title: 'Client proposal' },
        { id: 'b', title: 'Pick up groceries', date: day },
      ],
      workWindows: [
        { ...range, start: day, end: '2030-06-09', due: '2030-06-09' },
        { ...range, id: 'errand', itemId: 'b', start: day, end: day, due: day, effort: 25 },
      ],
      events: [{ id: 'dinner', title: 'Family dinner', date: day, start: '19:30', end: '20:30' }],
    }
    const plan = workspacePlan(state, tasksFor(state), day, 19 * 60)
    expect(plan.suggestions.map((s) => [s.taskId, s.date, s.start, s.end])).toEqual([
      ['b', day, '19:00', '19:25'],
      ['a', day, '19:25', '19:30'],
      ['a', day, '20:30', '21:00'],
      ['a', '2030-06-09', '08:00', '08:25'],
    ])
  })
  it('credits manual early and late reservations without using those hours for suggestions', () => {
    const state = {
      ...emptyWorkspace(),
      workItems: [task],
      workWindows: [range],
      events: [
        { ...event, start: '06:00', end: '06:15' },
        { ...event, start: '22:00', end: '22:30' },
      ],
    }
    const plan = workspacePlan(state, tasksFor(state), today, 5 * 60)
    expect(plan.plans.get('a')).toMatchObject({ booked: 45, missing: 15 })
    expect(plan.suggestions).toEqual([{ taskId: 'a', date: today, start: '08:00', end: '08:15' }])
    expect(workspacePlan({ ...state, events: [] }, tasksFor(state), today, 21 * 60).suggestions[0]).toMatchObject({
      date: '2030-06-04',
      start: '08:00',
    })
  })
})
