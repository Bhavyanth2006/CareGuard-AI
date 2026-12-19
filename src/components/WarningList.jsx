import React from 'react'

function normalizeWarningItem(item) {
  if (typeof item === 'string') {
    return { title: item, detail: '', meta: '' }
  }
  if (item && typeof item === 'object') {
    const title = item.title || item.label || item.name || item.parameter || item.code || 'Warning indicator'
    const detail = item.reason || item.explanation || item.detail || item.description || item.message || ''
    const metaParts = []
    if (item.severity) metaParts.push(String(item.severity))
    if (item.value !== undefined && item.value !== null) metaParts.push(`value: ${item.value}`)
    if (item.threshold_rule) metaParts.push(`rule: ${item.threshold_rule}`)
    return {
      title,
      detail,
      meta: metaParts.join(' · '),
    }
  }
  return { title: String(item), detail: '', meta: '' }
}

export default function WarningList({
  newWarnings = [],
  continuingWarnings = [],
  resolvedWarnings = [],
  warnings = [],
  emptyText = 'No warning indicators reported by the backend.',
}) {
  const hasCategorized =
    newWarnings.length > 0 || continuingWarnings.length > 0 || resolvedWarnings.length > 0

  if (!hasCategorized && warnings.length === 0) {
    return <p className="text-small text-muted">{emptyText}</p>
  }

  return (
    <ul className="warning-list">
      {newWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`new-${idx}`} className="warning-list-item new">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag warning-tag-new">Newly triggered</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
            {item.meta && <p className="warning-item-detail text-muted">{item.meta}</p>}
          </li>
        )
      })}

      {continuingWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`cont-${idx}`} className="warning-list-item continuing">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag warning-tag-continuing">Continuing</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
            {item.meta && <p className="warning-item-detail text-muted">{item.meta}</p>}
          </li>
        )
      })}

      {resolvedWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`res-${idx}`} className="warning-list-item resolved">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag warning-tag-resolved">No longer triggered</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
            {item.meta && <p className="warning-item-detail text-muted">{item.meta}</p>}
          </li>
        )
      })}

      {!hasCategorized &&
        warnings.map((w, idx) => {
          const item = normalizeWarningItem(w)
          return (
            <li key={`gen-${idx}`} className="warning-list-item continuing">
              <div className="warning-item-title">
                <span>{item.title}</span>
                <span className="warning-tag">Warning</span>
              </div>
              {item.detail && <p className="warning-item-detail">{item.detail}</p>}
              {item.meta && <p className="warning-item-detail text-muted">{item.meta}</p>}
            </li>
          )
        })}
    </ul>
  )
}
