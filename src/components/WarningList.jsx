import React from 'react'

function normalizeWarningItem(item) {
  if (typeof item === 'string') {
    return { title: item, detail: '' }
  }
  if (item && typeof item === 'object') {
    return {
      title: item.title || item.label || item.name || item.code || 'Warning indicator',
      detail: item.explanation || item.detail || item.description || item.message || '',
    }
  }
  return { title: String(item), detail: '' }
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
    return (
      <p style={{ fontSize: 12.5, color: '#707B85' }}>
        {emptyText}
      </p>
    )
  }

  return (
    <ul className="warning-list">
      {newWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`new-${idx}`} className="warning-list-item new">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag" style={{ color: '#B93838' }}>Newly triggered</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
          </li>
        )
      })}

      {continuingWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`cont-${idx}`} className="warning-list-item continuing">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag" style={{ color: '#A56A1D' }}>Continuing</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
          </li>
        )
      })}

      {resolvedWarnings.map((w, idx) => {
        const item = normalizeWarningItem(w)
        return (
          <li key={`res-${idx}`} className="warning-list-item resolved">
            <div className="warning-item-title">
              <span>{item.title}</span>
              <span className="warning-tag" style={{ color: '#347653' }}>No longer triggered</span>
            </div>
            {item.detail && <p className="warning-item-detail">{item.detail}</p>}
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
            </li>
          )
        })}
    </ul>
  )
}
