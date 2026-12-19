import React, { useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutList,
  UserPlus,
  Activity,
  Clock,
  SlidersHorizontal,
  FileText,
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Queue', icon: LayoutList, end: true },
  { to: '/register', label: 'Register patient', icon: UserPlus },
  { to: '/monitoring', label: 'Record vitals', icon: Activity, alertKey: 'reassessment' },
  { to: '/monitoring-history', label: 'Monitoring history', icon: Clock },
  { to: '/review', label: 'Override priority', icon: SlidersHorizontal },
  { to: '/audit', label: 'Audit history', icon: FileText },
]

export default function Sidebar({
  isOpen,
  onClose,
  reassessmentCount = 0,
  onSimulateEmergency,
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
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, alertKey }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => onClose?.()}
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            >
              <span className="sidebar-link-inner">
                <Icon size={15} className="sidebar-icon" aria-hidden="true" />
                <span>{label}</span>
              </span>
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
            <span>Demo controls</span>
            <span>{toolsOpen ? '−' : '+'}</span>
          </button>

          {toolsOpen && (
            <div className="sidebar-util-list">
              <button
                type="button"
                className="sidebar-util-btn"
                onClick={() => {
                  onClose?.()
                  onSimulateEmergency?.()
                }}
              >
                Simulate emergency
              </button>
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
            Decision support only. Staff make the final decision.
          </p>
        </div>
      </aside>
    </>
  )
}
