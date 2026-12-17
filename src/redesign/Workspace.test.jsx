import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyWorkspace } from './model'
const harness = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), change: null, mounts: [] }))
vi.mock('./controller', () => ({
  mountWorkspace: (_host, state, change) => {
    harness.change = change
    harness.mounts.push(state)
    return () => {}
  },
}))
vi.mock('./cloud', async (original) => ({
  ...(await original()),
  workspaceRepository: () => ({ load: harness.load, save: harness.save }),
}))
import Workspace from './Workspace'
const client = {},
  user = { id: 'owner' }
const key = 'workwindow:redesigned:owner'
const deferred = () => {
  let resolve
  const promise = new Promise((r) => {
    resolve = r
  })
  return { promise, resolve }
}
beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  harness.change = null
  harness.mounts = []
})
afterEach(cleanup)

// React can paint the save status before the effect installs the workspace DOM and handlers.
async function waitForWorkspace(message = 'Saved') {
  await screen.findByText(message)
  await waitFor(() => expect(harness.mounts).toHaveLength(1))
}

describe('workspace cloud lifecycle', () => {
  it('retains unsynced edits after reload and blocks stale drafts from overwriting remote work', async () => {
    const draft = emptyWorkspace()
    draft.notes.push({ id: 'draft', text: 'Keep this thought' })
    localStorage.setItem(key, JSON.stringify({ state: draft, revision: 1, dirty: true }))
    harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 2 })
    render(<Workspace client={client} user={user} />)
    await waitForWorkspace('Newer work was saved elsewhere — your edits are kept here')
    expect(harness.mounts.at(-1).notes[0].text).toBe('Keep this thought')
    act(() => harness.change({ ...draft, selected: 'draft' }))
    expect(harness.save).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(key)).dirty).toBe(true)
  })
  it('does not replace a newly saved edit with an older in-flight refresh', async () => {
    const refresh = deferred()
    harness.load.mockResolvedValueOnce({ state: emptyWorkspace(), revision: 1 }).mockReturnValueOnce(refresh.promise)
    harness.save.mockResolvedValue(2)
    render(<Workspace client={client} user={user} />)
    await waitForWorkspace()
    act(() => window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(harness.load).toHaveBeenCalledTimes(2))
    const edited = emptyWorkspace()
    edited.notes.push({ id: 'new', text: 'Latest edit' })
    await act(async () => harness.change(edited))
    await screen.findByText('Saved')
    await act(async () => refresh.resolve({ state: emptyWorkspace(), revision: 1 }))
    expect(harness.mounts).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem(key)).state.notes[0].text).toBe('Latest edit')
  })
  it('never opens an empty editable workspace after a cloud load failure', async () => {
    harness.load.mockRejectedValue(new Error('Connection unavailable'))
    render(<Workspace client={client} user={user} />)
    await screen.findByRole('alert')
    expect(harness.mounts).toHaveLength(0)
    expect(harness.save).not.toHaveBeenCalled()
  })
  it('keeps navigation local, skips identical saves, and still saves real edits once', async () => {
    const initial = emptyWorkspace()
    harness.load.mockResolvedValue({ state: initial, revision: 1 })
    harness.save.mockResolvedValue(2)
    render(<Workspace client={client} user={user} />)
    await waitForWorkspace()
    const viewed = { ...initial, page: 'boards', boardFilter: 'Test', selected: 'test' }
    await act(async () => harness.change(viewed))
    await act(async () => harness.change(structuredClone(viewed)))
    expect(harness.save).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem(key)).dirty).toBe(false)
    expect(JSON.parse(localStorage.getItem(key)).state.page).toBe('boards')
    const edited = { ...viewed, notes: [{ id: 'real-edit', text: 'Keep actual edits' }] }
    await act(async () => harness.change(edited))
    await act(async () => harness.change(structuredClone(edited)))
    expect(harness.save).toHaveBeenCalledTimes(1)
  })
  it('does not mark navigation during an in-flight content save as unsaved work', async () => {
    const save = deferred()
    harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 1 })
    harness.save.mockReturnValue(save.promise)
    render(<Workspace client={client} user={user} />)
    await waitForWorkspace()
    const edited = { ...emptyWorkspace(), notes: [{ id: 'edit', text: 'A change' }] }
    act(() => harness.change(edited))
    act(() => harness.change({ ...edited, page: 'calendar' }))
    await act(async () => save.resolve(2))
    expect(harness.save).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(key)).dirty).toBe(false)
    expect(JSON.parse(localStorage.getItem(key)).state.page).toBe('calendar')
  })
})

const unsynced = () => {
  const state = emptyWorkspace()
  state.notes.push({ id: 'draft', text: 'Only copy' })
  localStorage.setItem(key, JSON.stringify({ state, revision: 1, dirty: true }))
  return localStorage.getItem(key)
}
it('keeps the only draft exportable through failed loads and retries', async () => {
  const original = unsynced()
  harness.load
    .mockRejectedValueOnce(new Error('offline'))
    .mockRejectedValueOnce(new Error('again'))
    .mockResolvedValueOnce({ state: emptyWorkspace(), revision: 2 })
  render(<Workspace client={client} user={user} />)
  await screen.findByText('Export backup')
  await act(async () => screen.getByText('Retry load').click())
  expect(localStorage.getItem(key)).toBe(original)
  await act(async () => screen.getByText('Retry load').click())
  expect(harness.mounts.at(-1).notes[0].text).toBe('Only copy')
  expect(harness.save).not.toHaveBeenCalled()
})
it('discards stale edits only after confirmation and successful load', async () => {
  const original = unsynced()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  try {
    harness.load
      .mockResolvedValueOnce({ state: emptyWorkspace(), revision: 2 })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ state: emptyWorkspace(), revision: 2 })
    render(<Workspace client={client} user={user} />)
    const reload = await screen.findByText('Load saved workspace')
    await act(async () => reload.click())
    expect(harness.load).toHaveBeenCalledTimes(1)
    await act(async () => reload.click())
    expect(localStorage.getItem(key)).toBe(original)
    await act(async () => screen.getByText('Retry load').click())
    await act(async () => screen.getByText('Load saved workspace').click())
    expect(JSON.parse(localStorage.getItem(key)).dirty).toBe(false)
    expect(harness.mounts.at(-1).notes).toEqual([])
  } finally {
    confirm.mockRestore()
  }
})
it('re-checks for a new editor before applying a slow refresh', async () => {
  const refresh = deferred()
  harness.load.mockResolvedValueOnce({ state: emptyWorkspace(), revision: 1 }).mockReturnValueOnce(refresh.promise)
  const { container } = render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  act(() => window.dispatchEvent(new Event('focus')))
  expect(harness.load).toHaveBeenCalledTimes(2)
  const dialog = document.createElement('dialog')
  dialog.open = true
  container.querySelector('#ww-day-concept').append(dialog)
  await act(async () => refresh.resolve({ state: emptyWorkspace(), revision: 2 }))
  expect(dialog.isConnected).toBe(true)
  expect(harness.mounts).toHaveLength(1)
})
it('protects a different tab’s draft from navigation and local changes', async () => {
  harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 1 })
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  const other = unsynced()
  act(() => harness.change({ ...emptyWorkspace(), page: 'calendar' }))
  act(() => harness.change({ ...emptyWorkspace(), notes: [{ id: 'other', text: 'New' }] }))
  expect(localStorage.getItem(key)).toBe(other)
  expect(harness.save).not.toHaveBeenCalled()
  expect(screen.getByText(/another tab/)).toBeInTheDocument()
})
it('keeps capture edits on device without advancing the cloud revision', async () => {
  harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 1 })
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  act(() => harness.change({ ...emptyWorkspace(), captureDraft: { text: 'still typing', type: 'Task' } }))
  expect(harness.save).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem(key)).state.captureDraft.text).toBe('still typing')
})
it('restores only into an empty local workspace after explicit confirmation', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  try {
    const { container } = render(<Workspace />)
    await waitForWorkspace('Saved on this device')
    const draft = { ...emptyWorkspace(), notes: [{ id: 'n', text: 'recover me' }] }
    const drop = () =>
      act(async () => {
        const e = new Event('drop', { bubbles: true, cancelable: true })
        Object.defineProperty(e, 'dataTransfer', { value: { files: [{ text: async () => JSON.stringify(draft) }] } })
        container.querySelector('#ww-day-concept').dispatchEvent(e)
      })
    await drop()
    expect(harness.mounts.at(-1).notes).toEqual([])
    await drop()
    expect(harness.mounts.at(-1).notes).toEqual(draft.notes)
    await drop()
    expect(screen.getByRole('alert')).toHaveTextContent('empty local workspace')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(harness.save).not.toHaveBeenCalled()
  } finally {
    confirm.mockRestore()
  }
})

it('lets a completed project form refresh but preserves unsaved text on blur', async () => {
  harness.load
    .mockResolvedValueOnce({ state: emptyWorkspace(), revision: 1 })
    .mockResolvedValue({ state: emptyWorkspace(), revision: 2 })
  const { container } = render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  const view = container.querySelector('.wp-view')
  view.hidden = false
  view.innerHTML = '<form class="wp-add"><input placeholder="Note"><input type="datetime-local"></form>'
  const text = view.querySelector('input')
  text.value = 'draft'
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(harness.load).toHaveBeenCalledTimes(1)
  text.value = ''
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(harness.mounts).toHaveLength(2)
})
it('does not discard another tab’s changes while a confirmed load is in flight', async () => {
  const remote = deferred()
  unsynced()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  try {
    harness.load.mockResolvedValueOnce({ state: emptyWorkspace(), revision: 2 }).mockReturnValueOnce(remote.promise)
    const { container } = render(<Workspace client={client} user={user} />)
    await screen.findByText('Load saved workspace')
    await act(async () => screen.getByText('Load saved workspace').click())
    expect(container.querySelector('#ww-day-concept')).toBeNull()
    const other = JSON.stringify({
      state: { ...emptyWorkspace(), notes: [{ id: 'b', text: 'Changed from another tab' }] },
      dirty: true,
      revision: 2,
    })
    localStorage.setItem(key, other)
    await act(async () => remote.resolve({ state: emptyWorkspace(), revision: 2 }))
    expect(localStorage.getItem(key)).toBe(other)
    expect(screen.getByRole('alert')).toHaveTextContent('another tab')
  } finally {
    confirm.mockRestore()
  }
})

it('pauses queued edits when another tab takes over during a save', async () => {
  const save = deferred()
  harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 1 })
  harness.save.mockReturnValueOnce(save.promise).mockResolvedValue(3)
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  const initial = { ...emptyWorkspace(), workItems: [{ id: 'a', title: 'Family dinner' }] }
  const pending = { ...initial, effortLog: [{ taskId: 'a', date: '2026-12-01', minutes: 17 }] }
  act(() => harness.change(initial))
  act(() => harness.change(pending))
  const other = unsynced()
  await act(async () => save.resolve(2))
  expect(localStorage.getItem(key)).toBe(other)
  expect(harness.save).toHaveBeenCalledTimes(1)
  expect(screen.getByText(/another tab/)).toBeInTheDocument()
  // Finishing the other tab's save must not silently re-enable this stale tab.
  const clean = JSON.stringify({ state: emptyWorkspace(), revision: 2, dirty: false })
  localStorage.setItem(key, clean)
  act(() => harness.change({ ...pending, page: 'boards' }))
  expect(localStorage.getItem(key)).toBe(clean)
  const leave = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leave)
  expect(leave.defaultPrevented).toBe(true)
})

it('protects unsaved Quick Capture text in another tab even at the same cloud revision', async () => {
  harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 2 })
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  const other = JSON.stringify({
    revision: 2,
    dirty: false,
    state: { ...emptyWorkspace(), captureDraft: { text: 'Call client', type: 'Task' } },
  })
  localStorage.setItem(key, other)
  act(() => harness.change({ ...emptyWorkspace(), page: 'calendar' }))
  expect(localStorage.getItem(key)).toBe(other)
  expect(harness.save).not.toHaveBeenCalled()
})

it('preserves the latest logged time and overnight reservations through a failed save and retry', async () => {
  const task = { id: 'a', title: 'Overnight maintenance' }
  const state = {
    ...emptyWorkspace(),
    workItems: [task],
    events: [
      { ...task, bookingId: 'b', sessionId: 'b', date: '2026-12-01', start: '23:45', end: '24:00' },
      { ...task, bookingId: 'c', sessionId: 'b', date: '2026-12-02', start: '00:00', end: '00:15' },
    ],
  }
  harness.load.mockResolvedValue({ state: emptyWorkspace(), revision: 8 })
  harness.save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(9)
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  await act(async () => harness.change(state))
  const updated = { ...state, effortLog: [{ taskId: 'a', date: '2026-12-01', minutes: 15 }] }
  act(() => harness.change(updated))
  expect(JSON.parse(localStorage.getItem(key))).toEqual({ state: updated, revision: 8, dirty: true })
  await act(async () => screen.getByText('Retry save').click())
  expect(harness.save).toHaveBeenLastCalledWith(updated, 8)
  expect(JSON.parse(localStorage.getItem(key))).toEqual({ state: updated, revision: 9, dirty: false })
})

it('receives an inbox note on focus without rewriting it or dropping the local draft', async () => {
  const note = {
    id: 'inbox-1',
    text: 'Check the school calendar',
    capture: { via: 'external', reviewed: false, at: '2030-06-03T09:30:00+00:00' },
  }
  const captureDraft = { type: 'Sticky', text: 'Half written' }
  localStorage.setItem(key, JSON.stringify({ state: { ...emptyWorkspace(), captureDraft }, revision: 1, dirty: false }))
  harness.load
    .mockResolvedValueOnce({ state: emptyWorkspace(), revision: 1 })
    .mockResolvedValueOnce({ state: { ...emptyWorkspace(), notes: [note] }, revision: 2 })
  render(<Workspace client={client} user={user} />)
  await waitForWorkspace()
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(harness.mounts.at(-1)).toMatchObject({ notes: [note], captureDraft })
  expect(JSON.parse(localStorage.getItem(key))).toMatchObject({ revision: 2, dirty: false })
  expect(harness.save).not.toHaveBeenCalled()
})
