import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/dom'
import { mountWorkspace } from './controller'
import template from './template.html?raw'
import { emptyWorkspace } from './model'
let host, stop, saved
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  Element.prototype.scrollIntoView = vi.fn()
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  host = document.createElement('div')
  host.innerHTML = template
  document.body.append(host)
  saved = vi.fn()
  stop = mountWorkspace(host, emptyWorkspace(), saved)
})
afterEach(() => {
  stop()
  host.remove()
  vi.unstubAllGlobals()
})
const ui = () => within(host)
function capture(text, type) {
  fireEvent.click(ui().getByRole('button', { name: type, exact: true }))
  const field = ui().getByRole('textbox', { name: 'Quick capture' })
  fireEvent.input(field, { target: { value: text } })
  fireEvent.click(host.querySelector('.wd-capturebutton'))
}
describe('approved workflow in release controller', () => {
  it('starts empty and creates a project without fixture fallback', () => {
    expect(host.textContent).not.toMatch(/Home office|Website refresh|Renew license/)
    capture('My real project', 'Project')
    expect(saved.mock.lastCall[0].projects[0].title).toBe('My real project')
    fireEvent.click(ui().getByRole('button', { name: 'Projects', exact: true }))
    expect(ui().getByRole('heading', { name: 'My real project' })).toBeTruthy()
  })
  it('captures a task, selects today, completes and undoes without duplicate tasks', () => {
    capture('Send the report', 'Task')
    fireEvent.click(ui().getByRole('button', { name: 'Add to today', exact: true }))
    expect(saved.mock.lastCall[0].todos).toHaveLength(1)
    fireEvent.click(ui().getByRole('checkbox', { name: 'Complete Send the report' }))
    expect(saved.mock.lastCall[0].done).toHaveLength(1)
    expect(saved.mock.lastCall[0].todos).toHaveLength(0)
    fireEvent.click(ui().getAllByRole('button', { name: 'Undo', exact: true })[0])
    expect(saved.mock.lastCall[0].done).toHaveLength(0)
    expect(saved.mock.lastCall[0].todos).toHaveLength(1)
  })
  it('all four tabs render without projects', () => {
    for (const name of ['Projects', 'Boards', 'Calendar', 'Dashboard'])
      fireEvent.click(ui().getByRole('button', { name, exact: true }))
    expect(host.querySelector('.wd-projectcount').textContent).toBe('0 projects')
  })
})

function seed(data) {
  stop()
  host.innerHTML = template
  stop = mountWorkspace(host, { ...emptyWorkspace(), ...data }, saved)
}
const q = (s) => host.querySelector(s)
const nav = (p) => fireEvent.click(q('[data-page="' + p + '"]'))
const latest = () => saved.mock.lastCall[0]
const project = { title: 'Launch', id: 'pr' }
const task = { id: 'a', title: 'Design', project: 'Launch', status: 'Backlog' }
const windowA = {
  id: 'w',
  itemId: 'a',
  type: 'task',
  title: 'Design',
  start: '2030-06-04',
  end: '2030-06-07',
  due: '2030-06-07',
  effort: 60,
}
function book(key, date, time = '10:00', duration = 60) {
  q('.wc-planitem').value = key
  expect(q('.wc-planitem').value).toBe(key)
  q('.wc-plandate').value = date
  q('.wc-planstart').value = time
  q('.wc-duration').value = String(duration)
  fireEvent.click(q('.wc-save'))
  expect(q('.wc-error').textContent).toBe('')
}
describe('scheduling across views', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-06-03T08:00:00'))
  })
  afterEach(() => vi.useRealTimers())
  it('books Wednesday with just one Friday deadline', () => {
    seed({ projects: [project], workItems: [task], workWindows: [windowA] })
    nav('calendar')
    book('work:a', '2030-06-05')
    expect([...host.querySelectorAll('.wc-anchor')].map((x) => x.getAttribute('aria-label'))).toEqual([
      'Design deadline, Friday, Jun 7',
    ])
  })
  it('preserves a quick-capture date and makes the deadline selectable after reload', () => {
    seed({ notes: [{ id: 'a', type: 'Task', text: 'Design', date: '2030-06-07' }] })
    nav('calendar')
    book('note:a', '2030-06-05')
    expect(latest().workItems[0].date).toBe('2030-06-07')
    seed(latest())
    fireEvent.click(q('.wc-anchor'))
    expect(q('.wc-itemdetail').textContent).toContain('Friday, Jun 7')
  })
  it('keeps the deadline when booking through Today', () => {
    seed({})
    capture('Report Friday', 'Task')
    fireEvent.click(ui().getByRole('button', { name: 'Add to today' }))
    fireEvent.click(q('.wd-todo button'))
    fireEvent.click(q('.wd-planform button'))
    expect(latest().events[0].date).toBe('2030-06-03')
    expect(latest().workItems[0].date).toBe('2030-06-07')
  })
  it('does not count bookings beyond a task deadline', () => {
    seed({ projects: [project], workItems: [task], workWindows: [windowA] })
    nav('calendar')
    book('work:a', '2030-06-10')
    nav('projects')
    expect(q('.ww-planningtext').textContent).toContain('1h more to book')
  })
  it('recommends currently available work ahead of a future start', () => {
    seed({ projects: [project], workItems: [task, { ...task, id: 'b', title: 'Ready now' }], workWindows: [windowA] })
    nav('projects')
    expect(q('.wp-next strong').textContent).toBe('Ready now')
  })
  it('rejects duplicate project names from capture and sticky conversion', () => {
    capture('Launch', 'Project')
    capture('  LAUNCH  ', 'Project')
    expect(latest().projects).toHaveLength(1)
    capture('launch', 'Sticky')
    fireEvent.click(q('.wd-shape'))
    fireEvent.click([...host.querySelectorAll('.wd-types button')].find((x) => x.textContent === 'Project'))
    expect(latest().projects).toHaveLength(1)
    expect(q('.wd-note')).not.toBeNull()
  })
  it('keeps split sessions linked through reload, completion and undo', () => {
    seed({ projects: [project], workItems: [task], workWindows: [windowA] })
    nav('calendar')
    book('work:a', '2030-06-05', '10:00', 30)
    fireEvent.click(q('.wc-anchor[data-work-kind=window]'))
    fireEvent.click(q('.wc-itemdetail button'))
    expect(q('.wc-planitem').value).toBe('work:a')
    book('work:a', '2030-06-06', '14:00', 30)
    const events = latest().events
    expect(events.map((e) => e.id)).toEqual(['a', 'a'])
    expect(events.map((e) => e.projectId)).toEqual(['pr', 'pr'])
    expect(new Set(events.map((e) => e.bookingId)).size).toBe(2)
    seed(latest())
    expect(q('.wc-itemdetail').textContent).toContain('2 PM')
    nav('projects')
    expect(q('.ww-planningtext').textContent).toContain('1h booked')
    expect(q('.ww-planningtext').textContent).toContain('Enough time booked')
    nav('calendar')
    fireEvent.click(q('.wc-itemdetail button'))
    expect(latest().events).toHaveLength(0)
    expect(latest().done).toHaveLength(1)
    seed(latest())
    nav('dashboard')
    fireEvent.click(q('.wd-donelist button'))
    expect(latest().events).toEqual(events)
    expect(latest().workItems).toHaveLength(1)
  })
  it('identifies today’s badge by task id after deferring an earlier task', () => {
    seed({
      projects: [project, { id: 'p2', title: 'Other' }],
      todos: [
        { ...task, plannedFor: '2030-06-04' },
        { ...task, id: 'b', title: 'Call', project: 'Other' },
      ],
    })
    expect(q('.wd-todo .ww-project-ribbon').textContent).toBe('Other')
  })
  it('keeps edited card details while adding a project window and scheduling', () => {
    seed({ projects: [project], workItems: [task] })
    nav('projects')
    fireEvent.click(q('.wp-tasktile'))
    const form = q('.wb-editor')
    const dates = form.querySelectorAll('input[type=date]')
    dates[0].value = windowA.start
    dates[1].value = windowA.due
    form.querySelector('input[type=number]').value = '1.5'
    form.querySelector('textarea').value = 'Keep the draft'
    fireEvent.click(form.querySelector('.wb-editoractions button'))
    expect(q('.wb-editnotice').textContent).toContain('Saved')
    expect(latest().workWindows[0].effort).toBe(90)
    q('.wb-card-dialog').close()
    nav('calendar')
    book('work:a', '2030-06-05')
    nav('projects')
    expect(q('.ww-planningtext').textContent).toContain('30m more to book')
    expect(latest().workItems[0].notes).toBe('Keep the draft')
  })
})

it('suggests a gap for the whole selected duration and preserves a manual start', () => {
  seed({
    workItems: [task],
    events: [{ id: 'busy', title: 'Meeting', date: '2035-06-05', start: '08:30', end: '09:30' }],
  })
  nav('calendar')
  fireEvent.change(q('.wc-plandate'), { target: { value: '2035-06-05' } })
  expect(q('.wc-planstart').value).toBe('08:00')
  fireEvent.change(q('.wc-duration'), { target: { value: '60' } })
  expect(q('.wc-planstart').value).toBe('09:30')
  fireEvent.input(q('.wc-planstart'), { target: { value: '15:00' } })
  fireEvent.change(q('.wc-duration'), { target: { value: '90' } })
  expect(q('.wc-planstart').value).toBe('15:00')
})

it('keeps a task and its project together after reassigning two booked sessions', () => {
  seed({ projects: [project, { id: 'second', title: 'Second' }], workItems: [task] })
  nav('calendar')
  book('work:a', '2035-06-05')
  book('work:a', '2035-06-06')
  nav('boards')
  fireEvent.click(q('.wb-cardtitle'))
  const form = q('.wb-editor')
  within(form).getByLabelText('Project').value = 'Second'
  within(form).getByLabelText('Task title').value = 'Updated'
  fireEvent.click(form.querySelector('.wb-editoractions button'))
  expect(latest().events.map((e) => e.projectId)).toEqual(['second', 'second'])
  expect(latest().workItems[0].title).toBe('Updated')
  expect(latest().taskMeta.a.projectId).toBe('second')
})

describe('flexible booking and time worked', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-06-08T22:45:00'))
  })
  afterEach(() => vi.useRealTimers())
  it('leaves late starts open for manual entry and preserves them across date changes', () => {
    seed({ workItems: [task] })
    nav('calendar')
    fireEvent.change(q('.wc-duration'), { target: { value: '121' } })
    expect(q('.wc-planstart').value).toBe('')
    expect(q('.wc-daydetail').textContent).toContain('0h open within 8 AM–9 PM')
    fireEvent.input(q('.wc-planstart'), { target: { value: '23:41' } })
    fireEvent.change(q('.wc-plandate'), { target: { value: '2030-06-09' } })
    expect(q('.wc-planstart').value).toBe('23:41')
  })
  it('avoids suggesting a session that would run past a deadline but allows an explicit booking', () => {
    seed({ workItems: [{ ...task, date: '2030-06-08' }] })
    nav('calendar')
    fireEvent.change(q('.wc-duration'), { target: { value: '121' } })
    expect(q('.wc-planstart').value).toBe('')
    expect(q('.wc-error').textContent).toBe('')
    book('work:a', '2030-06-08', '23:41', 121)
    expect(q('.wc-status').textContent).toContain('outside')
    expect(latest().events).toHaveLength(2)
  })
  it('defers both halves of a new overnight session without removing a later reservation', () => {
    seed({
      workItems: [task],
      events: [{ id: 'a', bookingId: 'later', title: task.title, date: '2030-06-10', start: '01:00', end: '02:00' }],
    })
    nav('calendar')
    book('work:a', '2030-06-08', '23:41', 40)
    nav('dashboard')
    fireEvent.click(q('.ww-deferblock'))
    fireEvent.click(q('.ww-deferdialog .ww-reviewactions button'))
    expect(latest().events.map((e) => e.bookingId)).toEqual(['later'])
    expect(latest().todos[0].sessionId).toBeUndefined()
  })
  it('keeps worked time and both overnight segments across completion and undo', () => {
    const effortLog = [{ taskId: 'a', date: '2030-06-08', minutes: 19 }]
    seed({ workItems: [task], effortLog })
    nav('calendar')
    book('work:a', '2030-06-08', '23:41', 40)
    const events = latest().events
    fireEvent.click(q('.wc-itemdetail button'))
    expect(latest().effortLog).toEqual(effortLog)
    expect(latest().done).toHaveLength(1)
    nav('dashboard')
    fireEvent.click(q('.wd-donelist button'))
    expect(latest().effortLog).toEqual(effortLog)
    expect(latest().events).toEqual(events)
  })
  it('books across midnight from Calendar without creating a duplicate card', () => {
    seed({ projects: [project], workItems: [task] })
    nav('calendar')
    book('work:a', '2030-06-08', '23:59', 181)
    const state = latest()
    expect(state.events.map((e) => [e.date, e.start, e.end])).toEqual([
      ['2030-06-08', '23:59', '24:00'],
      ['2030-06-09', '00:00', '03:00'],
    ])
    expect(state.events[0].sessionId).toBe(state.events[1].sessionId)
    expect(state.events[0].bookingId).not.toBe(state.events[1].bookingId)
    seed(state)
    nav('boards')
    expect(host.querySelectorAll('.wb-cardtitle')).toHaveLength(1)
  })
  it('accepts an overnight Dashboard booking without an hours setting', () => {
    seed({ todos: [{ ...task, plannedFor: '2030-06-08' }] })
    fireEvent.click(q('.wd-todo button'))
    fireEvent.input(q('.wd-planform input[type=time]'), { target: { value: '23:51' } })
    fireEvent.change(q('.wd-planform input[type=number]'), { target: { value: '21' } })
    fireEvent.click(q('.wd-planform button'))
    expect(latest().events.map((e) => e.end)).toEqual(['24:00', '00:12'])
  })
  it('prevents partial overnight writes when the next day has a conflict', () => {
    seed({
      workItems: [task],
      events: [{ id: 'other', title: 'Other', date: '2030-06-09', start: '00:01', end: '01:00' }],
    })
    nav('calendar')
    q('.wc-planitem').value = 'work:a'
    q('.wc-planstart').value = '23:59'
    q('.wc-duration').value = '10'
    fireEvent.click(q('.wc-save'))
    expect(q('.wc-error').textContent).toMatch(/overlaps/)
    expect(latest().events).toHaveLength(1)
  })
  it('turns an evening suggestion into a booking only on Save', () => {
    vi.setSystemTime(new Date('2030-06-08T20:23:00'))
    seed({
      projects: [project],
      workItems: [task],
      workWindows: [{ ...windowA, start: '2030-06-08', end: '2030-06-08', due: '2030-06-08', effort: 37 }],
    })
    nav('calendar')
    fireEvent.click(q('.ww-suggestion'))
    expect(q('.wc-planstart').value).toBe('20:23')
    expect(q('.wc-duration').value).toBe('37')
    expect(latest().events).toHaveLength(0)
    fireEvent.click(q('.wc-save'))
    expect(latest().events[0].end).toBe('21:00')
    expect(q('.ww-suggestion')).toBeNull()
  })
  it('logs, corrects, and removes actual minutes with no change to the estimate or booked time', () => {
    seed({
      projects: [project],
      workItems: [task],
      workWindows: [{ ...windowA, end: '2030-06-10', due: '2030-06-10' }],
    })
    nav('projects')
    fireEvent.click(q('.wp-tasktile'))
    const saveCard = () => fireEvent.click(q('.wb-editoractions button'))
    fireEvent.click(q('.ww-effort summary'))
    fireEvent.click(q('.ww-effort button'))
    fireEvent.input(q('.ww-effort input[type=number]'), { target: { value: '23' } })
    saveCard()
    expect(latest().effortLog).toEqual([{ date: '2030-06-08', minutes: 23, taskId: 'a' }])
    expect(latest().workWindows[0].effort).toBe(60)
    expect(latest().events).toEqual([])
    expect(q('.ww-planningtext').textContent).toContain('37m remaining')
    seed(latest())
    fireEvent.click(q('.wp-tasktile'))
    fireEvent.input(q('.ww-effort input[type=number]'), { target: { value: '41' } })
    saveCard()
    expect(latest().effortLog).toHaveLength(1)
    expect(latest().effortLog[0].minutes).toBe(41)
    fireEvent.click(q('.ww-hour-row button'))
    saveCard()
    expect(latest().effortLog).toEqual([])
  })
})

it('refreshes calendar capacity at 9 PM while retaining a manual late-night booking draft', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  try {
    vi.setSystemTime(new Date('2030-06-08T20:59:30'))
    seed({ workItems: [task] })
    nav('calendar')
    expect(q('.wc-daydetail').textContent).toContain('1m open within 8 AM–9 PM')
    fireEvent.input(q('.wc-planstart'), { target: { value: '23:47' } })
    vi.advanceTimersByTime(30000)
    expect(q('.wc-daydetail').textContent).toContain('0h open within 8 AM–9 PM')
    expect(q('.wc-planstart').value).toBe('23:47')
  } finally {
    stop()
    stop = () => {}
    vi.useRealTimers()
  }
})

describe('Inbox review and deadlines', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-06-03T08:00:00'))
  })
  afterEach(() => vi.useRealTimers())
  const incoming = {
    id: 'telegram-1',
    text: 'Call tomorrow <img src=x>',
    project: 'Launch',
    projectId: 'pr',
    when: 'From Telegram',
    capture: { via: 'telegram', reviewed: false, at: '2030-06-01T10:08:05.321+00:00' },
  }
  const others = [1, 2, 3].map((i) => ({ id: 'n' + i, text: 'Ordinary sticky ' + i }))
  const review = (label) => fireEvent.click(within(q('.wd-note')).getByRole('button', { name: label }))
  it('reviews an external note alongside legacy captures without mislabeling the group', () => {
    const external = {
      ...incoming,
      id: 'another',
      when: 'From integration',
      capture: { ...incoming.capture, via: 'external' },
    }
    seed({ projects: [project], notes: [external, incoming] })
    expect(q('.wd-backlog .wd-subtitle').textContent).toBe('2 notes to review')
    expect(q('.wd-note-tag').textContent).toContain('External')
    review('Make task')
    expect(latest().workItems.at(-1).capture).toMatchObject({ via: 'external', reviewed: true })
    expect(q('.wd-backlog .wd-subtitle').textContent).toContain('1 from Telegram')
    fireEvent.click(q('.ww-toast button'))
    expect(latest().notes).toEqual([external, incoming])
    seed({ projects: [project], notes: [external] })
    expect(q('.wd-backlog .wd-subtitle').textContent).toBe('1 note to review')
  })
  it.each(['Add to today', 'Make task', 'Keep sticky', 'Dismiss'])(
    'prioritizes a plain message, supports %s and undoes it once',
    (label) => {
      const notes = [...others, incoming]
      seed({ projects: [project], notes })
      expect(q('.wd-backlog .wd-subtitle').textContent).toContain('1 from Telegram')
      expect(q('.wd-note').textContent).toContain('Launch')
      expect(q('.wd-note p').textContent).toBe(incoming.text)
      expect(q('.wd-note img')).toBeNull()
      review(label)
      const state = latest()
      expect(state.notes.length).toBe(label === 'Keep sticky' ? 4 : 3)
      expect(state.todos.length).toBe(label === 'Add to today' ? 1 : 0)
      expect(state.workItems.length).toBe(label === 'Make task' ? 1 : 0)
      expect(state.events).toEqual([])
      expect(state.reminders).toEqual([])
      const moved = [...state.todos, ...state.workItems, ...state.notes].find((n) => n.id === incoming.id)
      if (label === 'Dismiss') expect(moved).toBeUndefined()
      else {
        expect(moved.capture.reviewed).toBe(true)
        expect(moved.date).toBeUndefined()
        expect(moved.projectId).toBe(project.id)
        if (label === 'Make task') expect(moved).toMatchObject({ status: 'Backlog', title: incoming.text })
        if (label === 'Add to today') expect(moved).toMatchObject({ plannedFor: '2030-06-03', title: incoming.text })
      }
      expect(q('.wd-backlog .wd-subtitle').textContent).not.toContain('Telegram')
      fireEvent.click(q('.ww-toast button'))
      expect(latest()).toMatchObject({ notes, todos: [], workItems: [] })
      expect(q('.wd-backlog .wd-subtitle').textContent).toContain('1 from Telegram')
      seed(state)
      expect(q('.wd-backlog .wd-subtitle').textContent).not.toContain('Telegram')
    },
  )
  it('preserves long and multiline input in task notes and expires Undo after the next change', () => {
    const text = 'A'.repeat(178) + '😀 at the library\nBring the forms'
    seed({ projects: [project], notes: [{ ...incoming, text }] })
    review('Make task')
    expect(latest().workItems[0]).toMatchObject({ title: 'A'.repeat(178) + '…', notes: text })
    const undo = q('.ww-toast button')
    capture('Some other thought', 'Sticky')
    fireEvent.click(undo)
    expect(latest().workItems[0].notes).toBe(text)
    expect(latest().notes.map((n) => n.text)).toEqual(['Some other thought'])
  })
  it('lists open deadlines through day seven in order and opens the selected task', () => {
    const dates = ['2030-06-02', '2030-06-03', '2030-06-09', '2030-06-10']
    seed({
      projects: [project],
      workWindows: [windowA],
      workItems: [task, ...dates.map((date, i) => ({ id: 'd' + i, title: 'Due ' + i, date, status: 'Ready' }))],
      done: [{ id: 'done', title: 'Finished', date: dates[0], completedOn: dates[0] }],
    })
    expect(q('.ww-dayreview').textContent).toContain('Deadlines need attention')
    expect([...host.querySelectorAll('.ww-deadline strong')].map((e) => e.textContent)).toEqual([
      'Due 0',
      'Due 1',
      'Design',
      'Due 2',
    ])
    expect(q('.ww-deadline').textContent).toContain('Overdue')
    expect(q('.ww-deadlines details summary').textContent).toContain('1 more')
    fireEvent.click(q('.ww-deadline'))
    expect(q('.wb-editor')).toBeTruthy()
  })
  it('links a project deadline to the project and hides it once all tasks are done', () => {
    const workWindows = [{ ...windowA, type: 'project', itemId: 'pr', title: 'Launch' }]
    seed({ projects: [project], workWindows, workItems: [task] })
    expect(q('.ww-deadline').textContent).toContain('Project deadline')
    fireEvent.click(q('.ww-deadline'))
    expect(latest().projectSelected).toBe('pr')
    seed({ projects: [project], workWindows, done: [{ ...task, status: 'Done', completedOn: '2030-06-02' }] })
    expect(q('.ww-deadlines').hidden).toBe(true)
  })
})
