// Version 4 backup labels are inert data. Restoring a note never contacts its source.
const labels = new Map([
  ['external', 'External'],
  ['telegram', 'Telegram'],
])

export const captureLabel = (source) => labels.get(source)
