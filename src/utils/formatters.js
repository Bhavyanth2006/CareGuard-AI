export function formatTime(isoString) {
  if (!isoString) return 'Not Recorded'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Not Recorded'
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function formatDateTime(isoString) {
  if (!isoString) return 'Not Recorded'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Not Recorded'
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'Unknown'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 45) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ${diffMin % 60}m ago`
  return formatDateTime(isoString)
}
