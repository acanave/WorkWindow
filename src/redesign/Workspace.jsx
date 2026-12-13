import { useEffect, useRef, useState } from 'react'
import { mountWorkspace } from './controller'
import template from './template.html?raw'
import './workspace.css'
import { emptyWorkspace, migrateWorkspace, exportWorkspace, sameWorkspaceContent, withLocalView } from './model'
import { createSaveQueue, workspaceRepository } from './cloud'
import { hasRecords, parseBackup } from './restore'
import { captureChanged, deviceCache } from './cache'

function editing(host) {
  return (
    document.visibilityState === 'hidden' ||
    host?.querySelector(
      'dialog[open], .wd-dashboardview:not([hidden]) .wd-planform, .wp-view:not([hidden]) .wp-add input[placeholder]:not(:placeholder-shown)',
    ) ||
    /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)
  )
}

export default function Workspace({ client = null, user = null, onSignOut }) {
  const host = useRef(null),
    latest = useRef(null),
    queue = useRef(null),
    dirty = useRef(false),
    cache = useRef(null),
    paused = useRef(false),
    version = useRef(0),
    replace = useRef(null)
  const [workspace, setWorkspace] = useState(null),
    [status, setStatus] = useState('loading'),
    [error, setError] = useState(''),
    [generation, setGeneration] = useState(0),
    [recovery, setRecovery] = useState(null)
  const id = user?.id
  function pauseForOtherTab() {
    paused.current = true
    queue.current?.stop()
    setStatus('other-tab')
  }
  useEffect(() => {
    paused.current = false
    let disposed = false,
      refreshRunning = false,
      ready = false
    const repository = client && id ? workspaceRepository(client, id) : null
    const device = deviceCache(id)
    cache.current = device
    function connect(revision) {
      queue.current?.stop()
      version.current = revision
      if (!repository) return
      queue.current = createSaveQueue(repository, revision, {
        status(next) {
          if (next === 'saved' && dirty.current) return
          setStatus(next)
        },
        saved(snapshot, next) {
          version.current = next
          dirty.current = !sameWorkspaceContent(latest.current, snapshot)
          try {
            if (!device.write(latest.current, next, dirty.current)) {
              // Stop before the next queued request can overwrite the other tab's work.
              pauseForOtherTab()
            }
          } catch {
            // The server accepted this snapshot. Keep any newer changes queued.
          }
        },
      })
    }
    async function start() {
      let cached
      try {
        cached = device.read()
        const loaded = repository
          ? await repository.load()
          : {
              state: cached?.state ? migrateWorkspace(cached.state) : emptyWorkspace(),
              revision: cached?.revision || 0,
            }
        if (disposed) return
        // The discard decision applies only to the snapshot the user saw.
        if (!device.unchanged() || (replace.current && !replace.current.unchanged())) {
          throw new Error('The workspace changed in another tab. Retry to load the latest copy.')
        }
        const pending = !!repository && !!cached?.dirty && !replace.current
        const value = pending ? migrateWorkspace(cached.state) : withLocalView(loaded.state, cached?.state)
        if (!pending && !device.write(value, loaded.revision, false))
          throw new Error('The workspace changed during loading. Retry to get the latest copy.')
        replace.current = null
        latest.current = value
        dirty.current = pending
        connect(loaded.revision)
        setWorkspace(value)
        setStatus(repository ? 'saved' : 'local')
        setRecovery(null)
        setError('')
        ready = true
        if (repository && pending) {
          if (cached.revision !== loaded.revision) {
            version.current = cached.revision
            queue.current.stop()
            setStatus('conflict')
          } else queue.current.push(value)
        }
      } catch (e) {
        if (!disposed) {
          replace.current = null
          setRecovery(cached?.state || null)
          setError(e.message)
          setStatus('error')
        }
      }
    }
    start()
    async function refresh() {
      if (
        !ready ||
        disposed ||
        paused.current ||
        !repository ||
        refreshRunning ||
        dirty.current ||
        editing(host.current)
      )
        return
      refreshRunning = true
      const requested = version.current
      try {
        const remote = await repository.load()
        if (
          disposed ||
          paused.current ||
          dirty.current ||
          editing(host.current) ||
          version.current !== requested ||
          remote.revision <= requested
        )
          return
        const value = withLocalView(remote.state, latest.current)
        if (!device.write(value, remote.revision, false)) return
        latest.current = value
        connect(remote.revision)
        setWorkspace(value)
      } catch {
        // Retain the visible workspace until the next refresh.
      } finally {
        refreshRunning = false
      }
    }
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, 30000)
    const leave = (e) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      disposed = true
      queue.current?.stop()
      queue.current = null
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('beforeunload', leave)
    }
  }, [client, id, generation])

  useEffect(() => {
    const container = host.current
    if (!workspace || !container) return
    container.innerHTML = template
    let active = true
    const unmount = mountWorkspace(container, workspace, (value) => {
      if (!active) return
      const changed = !sameWorkspaceContent(latest.current, value)
      const draftChanged = captureChanged(latest.current, value)
      latest.current = value
      if (paused.current) {
        if (changed || draftChanged) dirty.current = true
        return
      }
      dirty.current = dirty.current || (!!client && changed)
      try {
        if (!cache.current.write(value, version.current, !!client && dirty.current)) {
          if (changed || draftChanged || dirty.current) {
            dirty.current = true
            pauseForOtherTab()
          }
          return
        }
      } catch {
        dirty.current = true
        setStatus('storage-error')
        if (client && changed) queue.current?.push(value)
        return
      }
      if (client && changed) queue.current?.push(value)
      else if (!client) {
        dirty.current = false
        setStatus('local')
      }
    })
    return () => {
      active = false
      unmount()
      container.replaceChildren()
    }
  }, [workspace, client, id])

  async function restoreLocal(file) {
    if (!file || client || !workspace) return
    const original = latest.current
    try {
      if (hasRecords(original))
        throw new Error('Restore requires an empty local workspace. Open a fresh browser profile to inspect a backup.')
      const restored = parseBackup(await file.text())
      if (original !== latest.current || !cache.current.unchanged())
        throw new Error('The local workspace changed during import. Try again.')
      if (!window.confirm('Restore this backup into this empty local workspace? It will stay in this browser.')) return
      if (!cache.current.write(restored, 0, false))
        throw new Error('The local workspace changed during import. Try again.')
      latest.current = restored
      setWorkspace(restored)
      setError('')
    } catch (e) {
      setError(e instanceof SyntaxError ? 'Choose a valid WorkWindow JSON backup.' : e.message)
    }
  }

  function reloadSaved() {
    if (workspace && dirty.current) {
      if (!cache.current.unchanged()) {
        pauseForOtherTab()
        return
      }
      if (
        !window.confirm(
          'Discard this device’s unsynced edits and load the saved workspace? Export a backup first if you want to keep these edits.',
        )
      )
        return
      replace.current = cache.current
    }
    // Keep the original draft until a successful load, including on repeated failures.
    setWorkspace(null)
    setStatus('loading')
    setError('')
    setGeneration((n) => n + 1)
  }
  const labels = {
    loading: 'Loading your workspace…',
    saving: 'Saving…',
    saved: 'Saved',
    local: 'Saved on this device',
    error: workspace ? 'Unable to sync — export your edits before leaving' : 'Unable to load your workspace',
    conflict: 'Newer work was saved elsewhere — your edits are kept here',
    'other-tab': 'This workspace changed in another tab. Export your edits before reloading.',
    'storage-error': 'Device storage is full — export your work now',
  }
  return (
    <>
      <div className="release-status" role="region" aria-label="Workspace account and sync">
        <span role="status">{labels[status]}</span>
        {(workspace || recovery) && (
          <button onClick={() => exportWorkspace(workspace ? latest.current : recovery)}>Export backup</button>
        )}
        {status === 'error' && workspace && <button onClick={() => queue.current?.retry()}>Retry save</button>}
        {(status === 'conflict' || (!workspace && error)) && (
          <button onClick={reloadSaved}>{workspace ? 'Load saved workspace' : 'Retry load'}</button>
        )}
        {onSignOut && (
          <button disabled={!['saved', 'local'].includes(status)} onClick={onSignOut}>
            Sign out
          </button>
        )}
      </div>
      {status === 'conflict' && (
        <p className="release-notice" role="alert">
          To avoid overwriting newer work, saving is paused. Export this device’s edits, then load the saved workspace
          and reconcile the differences.
        </p>
      )}
      {error && (
        <p className="release-notice" role="alert">
          {error} Your existing work has not been replaced.
        </p>
      )}
      <div
        ref={host}
        onDragOver={(event) => {
          if (!client && event.dataTransfer.types.includes('Files')) event.preventDefault()
        }}
        onDrop={(event) => {
          if (client || !event.dataTransfer.files.length) return
          event.preventDefault()
          if (event.dataTransfer.files.length === 1) restoreLocal(event.dataTransfer.files[0])
          else setError('Drop one WorkWindow backup at a time.')
        }}
      />
    </>
  )
}
