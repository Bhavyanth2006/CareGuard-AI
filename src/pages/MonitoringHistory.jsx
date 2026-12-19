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
          <h2 className="page-title">Monitoring history</h2>
          <p className="page-subtitle">
            Chronological log of backend monitoring evaluations, vital sign comparisons, and warning changes.
          </p>
        </div>
        <Link to="/monitoring" className="btn btn-primary">
          Record vitals
        </Link>
      </div>

      <div className="content-sheet">
        <div className="toolbar">
          <div className="toolbar-count">
            Showing {filteredEntries.length} evaluation record{filteredEntries.length !== 1 ? 's' : ''}
          </div>
          <div className="toolbar-controls">
            <label htmlFor="history-patient-filter" className="history-filter-label">
              Patient:
            </label>
            <select
              id="history-patient-filter"
              className="form-control toolbar-select"
              value={patientFilter}
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <option value="all">All patients</option>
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
            No backend monitoring evaluations recorded yet
            {patientFilter !== 'all' ? ` for ${patientFilter}` : ''}.{' '}
            <Link to="/monitoring" className="link-btn">Record vitals</Link> to build history.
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
                  <div className="row-between mb-md">
                    <div>
                      <span className="mono patient-id-tag">{entry.patientId}</span>{' '}
                      <span className="text-strong">{entry.patientName}</span>
                      <div className="text-small text-muted mt-xs">
                        {formatDateTime(entry.timestamp)} · {entry.note}
                      </div>
                    </div>
                    <Link to={`/patients/${entry.patientId}`} className="link-btn">
                      View details
                    </Link>
                  </div>

                  <div className="comparison-grid mb-md">
                    <div className="comparison-col">
                      <div className="comparison-col-label">Previous evaluation</div>
                      <PriorityBadge level={prevEval.priorityBucket} />
                    </div>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Current backend evaluation</div>
                      <PriorityBadge level={currEval.priorityBucket} />
                      {currEval.priorityChanged && (
                        <div className="text-small text-strong mt-xs">
                          Priority changed
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="table-wrap mb-md">
                    <table className="vitals-table">
                      <thead>
                        <tr>
                          <th>Vital sign</th>
                          <th>Previous reading</th>
                          <th>Latest reading</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { key: 'respiratoryRate', label: 'Respiratory rate', unit: 'breaths/min' },
                          { key: 'spo2', label: 'SpO2', unit: '%' },
                          { key: 'systolicBp', label: 'Systolic BP', unit: 'mmHg' },
                          { key: 'pulse', label: 'Pulse', unit: 'bpm' },
                          { key: 'acvpu', label: 'ACVPU', unit: '' },
                          { key: 'temperature', label: 'Temperature', unit: '°C' },
                        ].map((row) => (
                          <tr key={row.key}>
                            <td>{row.label}</td>
                            <td className="tabular history-prev-val">
                              {displayValue(prev[row.key], row.unit, 'Not recorded')}
                            </td>
                            <td className="vitals-value">
                              {displayValue(latest[row.key], row.unit, 'Not recorded')}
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
