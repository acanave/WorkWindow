export function validDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day)) return false
  const d = new Date(day + 'T12:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === day
}
export function validEffort(log) {
  if (!Array.isArray(log)) return false
  const totals = new Map()
  return log.every((entry) => {
    if (
      !entry ||
      typeof entry.taskId !== 'string' ||
      !entry.taskId.trim() ||
      !validDate(entry.date) ||
      !Number.isInteger(entry.minutes) ||
      entry.minutes < 1
    )
      return false
    const total = (totals.get(entry.date) || 0) + entry.minutes
    totals.set(entry.date, total)
    return total <= 1440
  })
}
