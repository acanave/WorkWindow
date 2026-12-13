import { expect, it } from 'vitest'
import { emptyWorkspace } from './model'
import { hasRecords, parseBackup } from './restore'
const original = {
  ...emptyWorkspace(),
  cal: { mode: 'week' },
  notes: [{ id: 'n', text: 'my notes' }],
  projects: [{ id: 'pr', title: 'Project' }],
  events: ['12:00', '13:00'].map((start, i) => ({
    id: 'a',
    bookingId: 'block' + i,
    title: 'Draft',
    start,
    end: i ? '14:00' : '13:00',
    date: '2030-06-05',
  })),
}
it('restores a native export with split sessions without importing navigation', () => {
  const state = parseBackup(JSON.stringify(original))
  expect(state.events).toEqual(original.events)
  expect(state.notes).toEqual(original.notes)
  expect(state.cal).toBeUndefined()
  expect(hasRecords(state)).toBe(true)
  expect(hasRecords(emptyWorkspace())).toBe(false)
})
it.each([
  { events: [{ ...original.events[0], end: '11:00' }] },
  { events: [{ ...original.events[0], date: '2030-02-30' }] },
  { events: [original.events[0], original.events[0]] },
  { notes: [null] },
  { taskMeta: { a: { dependencies: 'wrong' } } },
  { projects: [...original.projects, { id: 'b', title: ' project ' }] },
  { workWindows: [{ id: 'w', title: 'Missing dates' }] },
  { format: 'unrelated' },
])('rejects invalid backup %j', (patch) => {
  expect(() => parseBackup(JSON.stringify({ ...original, ...patch }))).toThrow()
})

it('round-trips worked minutes, rejecting orphaned and invalid entries', () => {
  const log = { taskId: 'a', date: '2030-06-04', minutes: 42 }
  const load = (entry) => parseBackup(JSON.stringify({ ...original, effortLog: [entry] }))
  expect(load(log).effortLog).toEqual([log])
  for (const patch of [
    { taskId: 'unknown' },
    { minutes: 0 },
    { minutes: 1441 },
    { minutes: -1 },
    { date: '2030-02-29' },
  ])
    expect(() => load({ ...log, ...patch })).toThrow()
})
