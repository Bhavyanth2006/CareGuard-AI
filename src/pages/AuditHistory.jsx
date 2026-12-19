import React, { useMemo, useState } from 'react'
import { useTriage } from '../context/TriageContext'
import { normalizeBackendPriority } from '../services/api'
import PriorityBadge from '../components/PriorityBadge'
import { getPriorityLabel } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'

export default function AuditHistory() {
  const { auditHistory, pushToast } = useTriage()
  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('all')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return auditHistory.filter((rec) => {
      const decisionBucket = normalizeBackendPriority(rec.newStaffPriority)
      if (priorityFilter !== 'all' && decisionBucket !== priorityFilter) return false
      if (!q) return true
      return (
        String(rec.patientId || '').toLowerCase().includes(q) ||
        String(rec.patientName || '').toLowerCase().includes(q) ||
        String(rec.reason || '').toLowerCase().includes(q) ||
        String(rec.staffMember || '').toLowerCase().includes(q)
      )
    })
  }, [auditHistory, search, priorityFilter])

  const handleExportCsv = () => {
    const headers = [
      'Audit ID',
      'Date and Time',
      'Patient ID',
      'Patient Name',
      'Previous Suggestion',
      'Staff Decision',
      'Action Type',
      'Reason',
      'Staff Member',
    ]
    const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const rows = filtered.map((r) => [
      r.id,
      r.timestamp,
      r.patientId,
      r.patientName,
      getPriorityLabel(normalizeBackendPriority(r.previousSuggestedPriority)),
      getPriorityLabel(normalizeBackendPriority(r.newStaffPriority)),
      r.actionType,
      r.reason,
      r.staffMember,
    ])
    const csv = [headers, ...rows].map((row) => row.map(esc).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `careguard-audit-history-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    pushToast({
      type: 'success',
      title: 'Audit log exported',
      message: `Exported ${filtered.length} record(s) to CSV.`,
    })
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Audit History</h2>
          <p className="page-subtitle">
            Append-only log of staff priority decisions ({auditHistory.length} records).
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
        >
          Export CSV
        </button>
      </div>

      <div className="content-sheet">
        <div className="toolbar">
          <span className="toolbar-count">
            Showing {filtered.length} of {auditHistory.length} records
          </span>
          <div className="toolbar-controls">
            <input
              type="text"
              className="form-control toolbar-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Patient ID, staff, reason"
              aria-label="Search audit history"
            />
            <select
              className="form-control toolbar-select"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filter by staff decision"
            >
              <option value="all">All Decisions</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
              <option value="insufficient">Insufficient Data</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">No audit records match your filters.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Date and Time</th>
                  <th scope="col">Patient ID</th>
                  <th scope="col">Previous Suggestion</th>
                  <th scope="col">Staff Decision</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Staff Member</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((rec) => (
                  <tr key={rec.id}>
                    <td className="tabular" style={{ whiteSpace: 'nowrap' }} title={rec.id}>
                      {formatDateTime(rec.timestamp)}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className="mono" style={{ fontWeight: 600, color: '#23415B' }}>
                        {rec.patientId}
                      </div>
                      {rec.patientName && (
                        <div style={{ fontSize: 11.5, color: '#707B85' }}>{rec.patientName}</div>
                      )}
                    </td>
                    <td>
                      <PriorityBadge level={rec.previousSuggestedPriority} />
                    </td>
                    <td>
                      <PriorityBadge level={rec.newStaffPriority} />
                      {rec.actionType === 'Staff Override Applied' && (
                        <div style={{ fontSize: 11, color: '#707B85', marginTop: 2 }}>
                          Override
                        </div>
                      )}
                    </td>
                    <td style={{ maxWidth: 320 }}>{rec.reason}</td>
                    <td style={{ whiteSpace: 'nowrap', color: '#707B85' }}>{rec.staffMember}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
