import React, { useState } from 'react'
import { NavLink } from 'react-router-dom'

const NAV_ITEMS = [
  { to: '/', label: 'Queue', end: true },
  { to: '/register', label: 'Register patient' },
  { to: '/monitoring', label: 'Record vitals', alertKey: 'reassessment' },
  { to: '/monitoring-history', label: 'Monitoring history' },
  { to: '/review', label: 'Override priority' },
  { to: '/audit', label: 'Audit history' },
]

export default function Sidebar({
  isOpen,
  onClose,
  reassessmentCount = 0,
  onResetDemo,
}) {
  const [toolsOpen, setToolsOpen] = useState(false)

  return (
    <>
      <div
        className={`sidebar-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="sidebar-group-label">Navigation</div>
          {NAV_ITEMS.map(({ to, label, end, alertKey }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => onClose?.()}
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            >
              <span>{label}</span>
              {alertKey === 'reassessment' && reassessmentCount > 0 && (
                <span
                  className="sidebar-count"
                  title={`${reassessmentCount} patient(s) flagged for reassessment`}
                >
                  {reassessmentCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen}
          >
            <span>System tools</span>
            <span>{toolsOpen ? '−' : '+'}</span>
          </button>

          {toolsOpen && (
            <div className="sidebar-util-list">
              <button
                type="button"
                className="sidebar-util-btn danger"
                onClick={() => {
                  onClose?.()
                  onResetDemo?.()
                }}
              >
                Reset local data
              </button>
            </div>
          )}

          <p className="sidebar-disclaimer">
            Clinical decision support prototype. Backend evaluations are authoritative; staff retain final decisions.
          </p>
        </div>
      </aside>
    </>
  )
}
