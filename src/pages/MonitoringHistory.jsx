import React, { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import PriorityBadge from '../components/PriorityBadge'
import WarningList from '../components/WarningList'
import { displayValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/patient.css'

export default function MonitoringHistory() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { patients, recentMonitoringActivity } = useTriage()

  const queryPatient = searchParams.get('patient') || 'all'
  const [patientFilter, setPatientFilter] = useState(queryPatient)

  const filteredEntries = useMemo(() => {
    if (patientFilter === 'all') return recentMonitoringActivity
    return recentMonitoringActivity.filter((e) => e.patientId === patientFilter)
  }, [recentMonitoringActivity, patientFilter])

  const handleFilterChange = (val) => {
    setPatientFilter(val)
    if (val === 'all') setSearchParams({})
    else setSearchParams({ patient: val })
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Monitoring History</h2>
          <p className="page-subtitle">
            Chronological log of backend monitoring evaluations, vital sign comparisons, and warning changes.
          </p>
        </div>
        <Link to="/monitoring" className="btn btn-primary">
          Record New Readings
        </Link>
      </div>

      <div className="content-sheet">
        <div className="toolbar">
          <div style={{ fontSize: 12.5, color: '#707B85' }}>
            Showing {filteredEntries.length} evaluation record{filteredEntries.length !== 1 ? 's' : ''}
          </div>
          <div className="toolbar-controls">
            <label htmlFor="history-patient-filter" style={{ fontSize: 12, color: '#707B85' }}>
              Patient:
            </label>
            <select
              id="history-patient-filter"
              className="form-control toolbar-select"
              value={patientFilter}
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <option value="all">All Patients</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="empty-state">
            No backend monitoring evaluations have been recorded yet
            {patientFilter !== 'all' ? ` for ${patientFilter}` : ''}. Submit updated readings on the{' '}
            <Link to="/monitoring" className="link-btn">Monitoring</Link> page to build history.
          </div>
        ) : (
          <div>
            {filteredEntries.map((entry) => {
              const prev = entry.previousVitals || {}
              const latest = entry.latestVitals || {}
              const currEval = entry.currentEvaluation || {}
              const prevEval = entry.previousEvaluation || {}

              return (
                <article key={entry.id} className="sheet-section">
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                    <div>
                      <span className="mono" style={{ fontWeight: 700, color: '#23415B' }}>
                        {entry.patientId}
                      </span>{' '}
                      <span style={{ fontWeight: 600 }}>{entry.patientName}</span>
                      <div style={{ fontSize: 12, color: '#707B85', marginTop: 2 }}>
                        {formatDateTime(entry.timestamp)} · {entry.note}
                      </div>
                    </div>
                    <Link to={`/patients/${entry.patientId}`} className="link-btn">
                      View Patient Details
                    </Link>
                  </div>

                  {/* Evaluation comparison */}
                  <div className="comparison-grid" style={{ marginBottom: 12 }}>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Previous Evaluation</div>
                      <PriorityBadge level={prevEval.priorityBucket} />
                    </div>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Current Backend Evaluation</div>
                      <PriorityBadge level={currEval.priorityBucket} />
                      {currEval.priorityChanged && (
                        <div style={{ fontSize: 11.5, color: '#A56A1D', marginTop: 4, fontWeight: 600 }}>
                          Priority changed
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Previous vs Latest Vital Signs */}
                  <div className="table-wrap" style={{ marginBottom: 12 }}>
                    <table className="vitals-table">
                      <thead>
                        <tr>
                          <th>Vital Sign</th>
                          <th>Previous Reading</th>
                          <th>Latest Reading</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { key: 'respiratoryRate', label: 'Respiratory Rate', unit: 'breaths/min' },
                          { key: 'spo2', label: 'SpO2', unit: '%' },
                          { key: 'systolicBp', label: 'Systolic BP', unit: 'mmHg' },
                          { key: 'pulse', label: 'Pulse', unit: 'bpm' },
                          { key: 'acvpu', label: 'ACVPU', unit: '' },
                          { key: 'temperature', label: 'Temperature', unit: '°C' },
                        ].map((row) => (
                          <tr key={row.key}>
                            <td>{row.label}</td>
                            <td className="tabular" style={{ color: '#707B85' }}>
                              {displayValue(prev[row.key], row.unit)}
                            </td>
                            <td className="vitals-value">
                              {displayValue(latest[row.key], row.unit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <WarningList
                    newWarnings={currEval.newWarnings || []}
                    continuingWarnings={currEval.continuingWarnings || []}
                    resolvedWarnings={currEval.resolvedWarnings || []}
                    warnings={currEval.warnings || []}
                    emptyText="No warnings reported in this evaluation."
                  />
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
