/**
 * Compact "how long ago" wording for the status bar, which has room for about six characters.
 * Anything older than a week falls back to a date, because "23d ago" stops being meaningful.
 */
export function formatTimeAgo(value: string | null, now: Date = new Date(), locale = 'en-GB'): string | null {
  if (!value) return null
  const moment = new Date(value)
  if (Number.isNaN(moment.getTime())) return null

  const elapsedMinutes = Math.floor((now.getTime() - moment.getTime()) / 60_000)
  if (elapsedMinutes < 0) return 'Just now'
  if (elapsedMinutes < 1) return 'Just now'
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`

  const elapsedHours = Math.floor(elapsedMinutes / 60)
  if (elapsedHours < 24) return `${elapsedHours}h ago`

  const elapsedDays = Math.floor(elapsedHours / 24)
  if (elapsedDays === 1) return 'Yesterday'
  if (elapsedDays < 7) return `${elapsedDays}d ago`

  return moment.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
}

/** The exact moment, for the chip's tooltip and screen reader label. */
export function formatExactMoment(value: string | null, locale = 'en-GB'): string | null {
  if (!value) return null
  const moment = new Date(value)
  if (Number.isNaN(moment.getTime())) return null
  return moment.toLocaleString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
