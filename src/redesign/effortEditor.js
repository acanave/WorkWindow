import { validEffort } from './effort'

export function effortEditor({ el, button, task, plan, state, today, durationLabel }) {
  const section = el('details', 'wb-editorwide ww-effort')
  const summary = el('summary', 'cursor-interaction')
  const rows = el('div', 'wc-windowfields')
  const fields = []
  const original = state.effortLog || []
  function update() {
    const total = fields.reduce((n, row) => n + Number(row.amount.value || 0), 0)
    const remaining = task.status === 'Done' ? 0 : Math.max(0, plan.estimate - total)
    summary.textContent =
      'Time worked · ' +
      durationLabel(total) +
      ' logged' +
      (plan.estimate
        ? ' · ' + durationLabel(plan.estimate) + ' estimated · ' + durationLabel(remaining) + ' remaining'
        : ' · No estimate')
  }
  function add(entry) {
    const row = el('div', 'ww-hour-row')
    const pair = el('div', 'wc-planpair')
    function input(label, type, value) {
      const wrap = el('label', 'wb-editorfield', label)
      const field = el('input')
      field.type = type
      field.value = value
      field.required = true
      wrap.append(field)
      pair.append(wrap)
      return field
    }
    const date = input('Work date', 'date', entry.date)
    date.max = today
    const amount = input('Minutes worked', 'number', entry.minutes)
    amount.min = '1'
    amount.max = '1440'
    amount.step = '1'
    amount.addEventListener('input', update)
    const fieldsForRow = { date, amount, entry }
    fields.push(fieldsForRow)
    row.append(
      pair,
      button('Remove', () => {
        fields.splice(fields.indexOf(fieldsForRow), 1)
        row.remove()
        update()
      }),
    )
    rows.append(row)
    return amount
  }
  for (const entry of state.effortLog || []) if (entry.taskId === task.id) add(entry)
  section.append(
    summary,
    el(
      'p',
      'wp-stat',
      durationLabel(plan.booked) +
        ' booked ahead within the deadline. Add only time you actually worked. Save changes to apply.',
    ),
    rows,
    button('Add time', () => add({ date: today, minutes: '' }).focus(), 'wc-btn'),
  )
  section.addEventListener(
    'invalid',
    () => {
      section.open = true
    },
    true,
  )
  update()
  return {
    section,
    read() {
      const edits = new Map(
        fields.map(({ date, amount, entry }) => [
          entry,
          { ...entry, taskId: task.id, date: date.value, minutes: Number(amount.value) },
        ]),
      )
      const log = []
      for (const entry of original) {
        if (entry.taskId !== task.id) log.push(entry)
        else if (edits.has(entry)) {
          log.push(edits.get(entry))
          edits.delete(entry)
        }
      }
      log.push(...edits.values())
      if (!validEffort(log) || fields.some(({ date }) => date.value > today)) {
        section.open = true
        return null
      }
      return log
    },
  }
}
