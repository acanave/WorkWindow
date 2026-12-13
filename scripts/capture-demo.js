// Only bundled by build-local.mjs --capture-demo. Use the app's own device
// cache in its isolated demo namespace. No model, backend or Telegram session.
import { emptyWorkspace } from '../src/redesign/model'
import { deviceCache } from '../src/redesign/cache'

if (import.meta.env.MODE !== 'capture-demo') throw new Error('Demo build only')
function day(offset) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}
function message(text) {
  return {
    id: crypto.randomUUID(),
    text,
    project: 'Inbox',
    projectId: 'inbox',
    when: 'From Telegram',
    capture: { via: 'telegram', reviewed: false, at: new Date().toISOString() },
  }
}
function samples() {
  return {
    ...emptyWorkspace(),
    projects: [
      { id: 'inbox', title: 'Inbox' },
      { id: 'home', title: 'Family' },
      { id: 'work', title: 'Client work' },
    ],
    notes: [
      message('Check if the school permission slip is due tomorrow'),
      message('Ask the photographer about Saturday availability'),
    ],
    workItems: [
      { id: 'a', title: 'Send the revised estimate', project: 'Client work', status: 'Ready', date: day(-1) },
      { id: 'b', title: 'Return the library books', project: 'Family', status: 'Backlog', date: day(1) },
      { id: 'c', title: 'Confirm the walkthrough', project: 'Client work', status: 'Ready', date: day(3) },
    ],
  }
}
const cache = deviceCache(null)
if (!cache.read()) cache.write(samples(), 0, false)
const bar = document.createElement('form')
bar.style.cssText =
  'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 4%;font:14px system-ui;background:#18324b;color:white'
bar.innerHTML = `<strong>Offline demo · Sample data</strong>
  <input aria-label="Simulated Telegram message" required maxlength="300" placeholder="Type a thought to try the inbox…" style="min-width:12rem;flex:1;padding:8px 12px;background:white;color:#18324b;border-radius:6px">
  <button style="padding:8px 12px;border-radius:6px;background:#a6ebd6;color:#15324b;font-weight:600">Simulate Telegram</button>
  <button type="button" style="text-decoration:underline">Reset examples</button>`
document.body.prepend(bar)
bar.addEventListener('submit', (event) => {
  event.preventDefault()
  const text = bar.querySelector('input').value
  if (!text.trim()) return
  const { state } = cache.read()
  state.notes.unshift(message(text))
  state.page = 'dashboard'
  if (cache.write(state, 0, false)) location.reload()
})
bar.querySelector('[type=button]').onclick = () => {
  cache.read()
  if (cache.write(samples(), 0, false)) location.reload()
}
