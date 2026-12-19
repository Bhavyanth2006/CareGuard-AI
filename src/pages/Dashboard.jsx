import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import PatientTable from '../components/PatientTable'
import { PriorityBadge } from '../components/PriorityBadge'
import { getDisplayPriorityBucket } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/dashboard.css'

const PRIORITY_FILTER_OPTIONS = [
  { key: 'all', label: 'All Priorities' },
  { key: 'high', label: 'High Priority' },
  { key: 'medium', label: 'Medium Priority' },
  { key: 'low', label: 'Low Priority' },
  { key: 'insufficient', label: 'Insufficient Data' },
]

export default function Dashboard() {
  const { sortedPatients, stats, recentMonitoringActivity } = useTriage()
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sortedPatients.filter((p) => {
      const bucket = getDisplayPriorityBucket(p)
      if (priorityFilter !== 'all' && bucket !== priorityFilter) {
        return false
      }
      if (!q) return true
      return (
        String(p.id || '').toLowerCase().includes(q) ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.complaint || '').toLowerCase().includes(q)
      )
    })
  }, [sortedPatients, search, priorityFilter])

  const hasFilters = search.trim() !== '' || priorityFilter !== 'all'

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h2 className="page-title">Emergency Department Dashboard</h2>
          <p className="page-subtitle">
            Patient review queue and recent monitoring activity. Connect backend API for live triage evaluations.
          </p>
        </div>
        <Link to="/register" className="btn btn-primary">
          Register Patient
        </Link>
      </div>

      {/* 5 Summary Statistics in a single clean strip */}
      <div className="stats-strip" role="region" aria-label="Queue summary statistics">
        <button
          type="button"
          className={`stat-cell${priorityFilter === 'all' ? ' active' : ''}`}
          onClick={() => setPriorityFilter('all')}
        >
          <div className="stat-label">Total Patients</div>
          <div className="stat-value">{stats.total}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'high' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'high' ? 'all' : 'high'))}
        >
          <div className="stat-label">High Priority</div>
          <div className="stat-value high">{stats.high}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'medium' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'medium' ? 'all' : 'medium'))}
        >
          <div className="stat-label">Medium Priority</div>
          <div className="stat-value medium">{stats.medium}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'low' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'low' ? 'all' : 'low'))}
        >
          <div className="stat-label">Low Priority</div>
          <div className="stat-value low">{stats.low}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'insufficient' ? ' active' : ''}`}
          onClick={() =>
            setPriorityFilter((prev) => (prev === 'insufficient' ? 'all' : 'insufficient'))
          }
        >
          <div className="stat-label">Insufficient Data</div>
          <div className="stat-value insufficient">{stats.insufficient}</div>
        </button>
      </div>

      {/* Main Patient Priority / Review Queue */}
      <section className="content-sheet" aria-labelledby="queue-heading">
        <div className="toolbar">
          <div>
            <h3 id="queue-heading" className="section-heading">
              Patient Priority Queue
            </h3>
            <span className="toolbar-count">
              Showing {filteredPatients.length} of {sortedPatients.length} patients
            </span>
          </div>

          <div className="toolbar-controls">
            <input
              type="text"
              className="form-control toolbar-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Patient ID or complaint"
              aria-label="Search patients"
            />
            <select
              className="form-control toolbar-select"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by suggested priority"
            >
              {PRIORITY_FILTER_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setSearch('')
                  setPriorityFilter('all')
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        <PatientTable patients={filteredPatients} />
      </section>

      {/* Recent Monitoring Activity */}
      <section className="sub-section" aria-labelledby="recent-monitoring-heading">
        <div className="sub-section-header">
          <h3 id="recent-monitoring-heading" className="section-heading">
            Recent Monitoring Activity
          </h3>
          <Link to="/monitoring-history" className="link-btn">
            View full monitoring history
          </Link>
        </div>

        <div className="content-sheet">
          {recentMonitoringActivity.length === 0 ? (
            <div className="empty-state">
              No backend monitoring evaluations recorded yet. Submit updated vital signs on the{' '}
              <Link to="/monitoring" className="link-btn">Monitoring</Link> page to record activity.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Patient ID</th>
                    <th scope="col">Previous Priority</th>
                    <th scope="col">Current Priority</th>
                    <th scope="col">Warnings Summary</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentMonitoringActivity.slice(0, 6).map((item) => {
                    const newCount = item.currentEvaluation?.newWarnings?.length || 0
                    const resCount = item.currentEvaluation?.resolvedWarnings?.length || 0
                    return (
                      <tr key={item.id}>
                        <td className="tabular" style={{ whiteSpace: 'nowrap', color: '#707B85' }}>
                          {formatDateTime(item.timestamp)}
                        </td>
                        <td className="mono" style={{ fontWeight: 600, color: '#23415B' }}>
                          {item.patientId}
                        </td>
                        <td>
                          <PriorityBadge level={item.previousEvaluation?.priorityBucket} />
                        </td>
                        <td>
                          <PriorityBadge level={item.currentEvaluation?.priorityBucket} />
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {newCount > 0 && (
                            <span className="warning-text-critical" style={{ marginRight: 10 }}>
                              {newCount} new
                            </span>
                          )}
                          {resCount > 0 && (
                            <span style={{ color: '#347653', fontWeight: 600 }}>
                              {resCount} resolved
                            </span>
                          )}
                          {newCount === 0 && resCount === 0 && (
                            <span className="warning-text-none">No change</span>
                          )}
                        </td>
                        <td>
                          <Link to={`/patients/${item.patientId}`} className="link-btn">
                            View Details
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
