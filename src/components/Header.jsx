import React, { useEffect, useState } from 'react'
import { DEMO_STAFF_MEMBERS } from '../data/mockPatients'

function formatShortStaff(full) {
  const idx = full.indexOf('(')
  return idx > 0 ? full.slice(0, idx).trim() : full
}

export default function Header({ onMenuClick, activeStaff, onChangeStaff }) {
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const dateLabel = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  const timeLabel = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          className="header-menu-btn"
          onClick={onMenuClick}
          aria-label="Toggle navigation menu"
        >
          Menu
        </button>
        <span className="header-brand">CareGuard AI</span>
        <span className="header-divider" aria-hidden="true" />
        <span className="header-subtitle">
          Emergency Triage and Dynamic Patient Monitoring System
        </span>
      </div>

      <div className="header-right">
        <span className="header-clock">
          {dateLabel} &nbsp;{timeLabel}
        </span>
        <span className="header-divider" aria-hidden="true" />
        <label htmlFor="header-staff" className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
          Active staff member
        </label>
        <select
          id="header-staff"
          className="header-staff-select"
          value={activeStaff}
          onChange={(e) => onChangeStaff(e.target.value)}
        >
          {DEMO_STAFF_MEMBERS.map((member) => (
            <option key={member} value={member}>
              {formatShortStaff(member)}
            </option>
          ))}
        </select>
      </div>
    </header>
  )
}
