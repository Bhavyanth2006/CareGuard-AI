import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import PatientTable from '../components/PatientTable'
import { PriorityBadge } from '../components/PriorityBadge'
import { getDisplayPriorityBucket } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/dashboard.css'

const PRIORITY_FILTER_OPTIONS = [
  { key: 'all', label: 'All priorities' },
  { key: 'high', label: 'High priority' },
  { key: 'medium', label: 'Medium priority' },
  { key: 'low', label: 'Low priority' },
  { key: 'insufficient', label: 'Insufficient data' },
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
      <div className="page-header">
        <div>
          <h2 className="page-title">Emergency Department Queue</h2>
          <p className="page-subtitle">
            Patient priority queue and recent monitoring activity.
          </p>
        </div>
        <Link to="/register" className="btn btn-primary">
          Register patient
        </Link>
      </div>

      {/* Compact 5-count summary strip */}
      <div className="stats-strip" role="region" aria-label="Queue summary statistics">
        <button
          type="button"
          className={`stat-cell${priorityFilter === 'all' ? ' active' : ''}`}
          onClick={() => setPriorityFilter('all')}
        >
          <div className="stat-label">Total patients</div>
          <div className="stat-value">{stats.total}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'high' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'high' ? 'all' : 'high'))}
        >
          <div className="stat-label">High priority</div>
          <div className="stat-value">{stats.high}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'medium' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'medium' ? 'all' : 'medium'))}
        >
          <div className="stat-label">Medium priority</div>
          <div className="stat-value">{stats.medium}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'low' ? ' active' : ''}`}
          onClick={() => setPriorityFilter((prev) => (prev === 'low' ? 'all' : 'low'))}
        >
          <div className="stat-label">Low priority</div>
          <div className="stat-value">{stats.low}</div>
        </button>

        <button
          type="button"
          className={`stat-cell${priorityFilter === 'insufficient' ? ' active' : ''}`}
          onClick={() =>
            setPriorityFilter((prev) => (prev === 'insufficient' ? 'all' : 'insufficient'))
          }
        >
          <div className="stat-label">Insufficient data</div>
          <div className="stat-value">{stats.insufficient}</div>
        </button>
      </div>

      {/* Main Patient Priority Queue */}
      <section className="content-sheet" aria-labelledby="queue-heading">
        <div className="toolbar">
          <div>
            <h3 id="queue-heading" className="section-heading">
              Patient review queue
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
              placeholder="Search patient ID or complaint"
              aria-label="Search patients"
            />
            <select
              className="form-control toolbar-select"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by priority"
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
            Recent monitoring activity
          </h3>
          <Link to="/monitoring-history" className="link-btn">
            View monitoring history
          </Link>
        </div>

        <div className="content-sheet">
          {recentMonitoringActivity.length === 0 ? (
            <div className="empty-state">
              No backend monitoring evaluations recorded yet.{' '}
              <Link to="/monitoring" className="link-btn">Record vitals</Link> to log activity.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table queue-table">
                <thead>
                  <tr>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Patient ID</th>
                    <th scope="col">Previous priority</th>
                    <th scope="col">Current priority</th>
                    <th scope="col">Warnings</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentMonitoringActivity.slice(0, 6).map((item) => {
                    const newCount = item.currentEvaluation?.newWarnings?.length || 0
                    const resCount = item.currentEvaluation?.resolvedWarnings?.length || 0
                    return (
                      <tr key={item.id}>
                        <td className="tabular cell-nowrap text-muted">
                          {formatDateTime(item.timestamp)}
                        </td>
                        <td className="mono patient-id-tag">
                          {item.patientId}
                        </td>
                        <td>
                          <PriorityBadge level={item.previousEvaluation?.priorityBucket} />
                        </td>
                        <td>
                          <PriorityBadge level={item.currentEvaluation?.priorityBucket} />
                        </td>
                        <td className="text-small text-muted">
                          {newCount > 0 ? `${newCount} new` : resCount > 0 ? `${resCount} resolved` : 'No change'}
                        </td>
                        <td>
                          <Link to={`/patients/${item.patientId}`} className="link-btn">
                            View details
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
