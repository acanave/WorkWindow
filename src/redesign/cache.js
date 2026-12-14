export function captureChanged(a, b) {
  const draft = (state) => (state?.captureDraft?.text ? state.captureDraft : null)
  return JSON.stringify(draft(a)) !== JSON.stringify(draft(b))
}

// Remember which version this tab actually read. A navigation or late save callback
// must never mark a different tab's pending workspace as clean.
export function deviceCache(id) {
  const prefix = import.meta.env.MODE === 'capture-demo' ? 'workwindow:capture-demo:' : 'workwindow:redesigned:'
  const key = prefix + (id || 'local')
  let last
  function read() {
    last = localStorage.getItem(key)
    return JSON.parse(last || 'null')
  }
  function write(state, revision, dirty) {
    const current = localStorage.getItem(key)
    if (current !== last) {
      const other = JSON.parse(current || 'null')
      if (!id || !other || other.dirty || other.revision > revision) return false
      // An unfinished capture is device-only, even when the cloud revision is clean.
      if (captureChanged(JSON.parse(last || 'null')?.state, other.state)) return false
    }
    const next = JSON.stringify({ state, revision, dirty })
    if (next !== current) localStorage.setItem(key, next)
    last = next
    return true
  }
  return { read, write, unchanged: () => localStorage.getItem(key) === last }
}
