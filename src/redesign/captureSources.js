// The source is display metadata. It never confers permission to write.
// Keep the original Telegram identifier readable in version 4 backups.
const labels = new Map([
  ['external', 'External'],
  ['telegram', 'Telegram'],
])

export const captureLabel = (source) => labels.get(source)
