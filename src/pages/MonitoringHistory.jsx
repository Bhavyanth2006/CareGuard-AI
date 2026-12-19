import React, { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import { getPatientEvaluations, getPatientReadings, normalizeBackendPriority } from '../services/api'
import PriorityBadge from '../components/PriorityBadge'
import VitalTrendChart from '../components/VitalTrendChart'
import WarningList from '../components/WarningList'
import { displayValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/patient.css'

export default function MonitoringHistory() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { patients, recentMonitoringActivity } = useTriage()

  const queryPatient = searchParams.get('patient') || 'all'
  const [patientFilter, setPatientFilter] = useState(queryPatient)
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const [backendReadings, setBackendReadings] = useState([])
  const [backendEvaluations, setBackendEvaluations] = useState([])

  useEffect(() => {
    if (queryPatient !== patientFilter) {
      setPatientFilter(queryPatient)
    }
  }, [queryPatient])

  useEffect(() => {
    if (patientFilter === 'all') {
      setBackendReadings([])
      setBackendEvaluations([])
      setApiError('')
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)
    setApiError('')

    Promise.all([
      getPatientReadings(patientFilter, { limit: 200, offset: 0 }),
      getPatientEvaluations(patientFilter, { limit: 200, offset: 0 }),
    ])
      .then(([readingsRes, evalsRes]) => {
        if (!active) return
        setBackendReadings(Array.isArray(readingsRes?.items) ? readingsRes.items : [])
        setBackendEvaluations(Array.isArray(evalsRes?.items) ? evalsRes.items : [])
      })
      .catch((err) => {
        if (!active) return
        setApiError(err.message)
        setBackendReadings([])
        setBackendEvaluations([])
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [patientFilter])

  const filteredLocalEntries = useMemo(() => {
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
            Chronological backend log of vital-sign readings, monitoring evaluations, and warning changes.
          </p>
        </div>
        <Link to={patientFilter !== 'all' ? `/monitoring?patient=${patientFilter}` : '/monitoring'} className="btn btn-primary">
          Record vitals
        </Link>
      </div>

      <div className="content-sheet">
        <div className="toolbar">
          <div className="toolbar-count">
            {patientFilter === 'all'
              ? `Showing ${filteredLocalEntries.length} session evaluation record${filteredLocalEntries.length !== 1 ? 's' : ''} (select a patient for full backend history)`
              : `Backend records for ${patientFilter}: ${backendReadings.length} reading(s), ${backendEvaluations.length} evaluation(s)`}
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

        {apiError && (
          <div className="notice notice-error mb-md">
            <strong>Failed to load backend history:</strong> {apiError}
          </div>
        )}

        {loading ? (
          <div className="empty-state">Loading reading and evaluation history from backend…</div>
        ) : patientFilter !== 'all' ? (
          <>
            <section className="sheet-section" aria-labelledby="vital-trends-heading">
              <h3 id="vital-trends-heading" className="section-heading mb-sm">
                Vital trends ({patientFilter})
              </h3>
              <VitalTrendChart readings={backendReadings} patientId={patientFilter} />
            </section>

            <section className="sheet-section">
              <h3 className="section-heading mb-sm">Vital reading history ({backendReadings.length})</h3>
              {backendReadings.length === 0 ? (
                <p className="text-small text-muted">No vital readings recorded for {patientFilter} yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="vitals-table">
                    <thead>
                      <tr>
                        <th>Recorded at</th>
                        <th>Resp. rate</th>
                        <th>SpO2</th>
                        <th>Systolic BP</th>
                        <th>Pulse</th>
                        <th>ACVPU</th>
                        <th>Temp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {backendReadings.map((r, idx) => (
                        <tr key={`${r.recorded_at}-${idx}`}>
                          <td className="tabular cell-nowrap text-muted">{formatDateTime(r.recorded_at)}</td>
                          <td className="tabular">{displayValue(r.respiratory_rate, 'breaths/min', 'Not recorded')}</td>
                          <td className="tabular">{displayValue(r.spo2, '%', 'Not recorded')}</td>
                          <td className="tabular">{displayValue(r.systolic_bp, 'mmHg', 'Not recorded')}</td>
                          <td className="tabular">{displayValue(r.pulse, 'bpm', 'Not recorded')}</td>
                          <td>{displayValue(r.acvpu, '', 'Not recorded')}</td>
                          <td className="tabular">{displayValue(r.temperature, '°C', 'Not recorded')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="sheet-section">
              <h3 className="section-heading mb-sm">Evaluation history ({backendEvaluations.length})</h3>
              {backendEvaluations.length === 0 ? (
                <p className="text-small text-muted">
                  No backend monitoring evaluations recorded for {patientFilter} yet.{' '}
                  <Link to={`/monitoring?patient=${patientFilter}`} className="link-btn">Record vitals</Link> to evaluate.
                </p>
              ) : (
                backendEvaluations.map((ev, idx) => {
                  const changes = ev.monitoring_changes || {}
                  const reasons = Array.isArray(ev.evaluation_reasons) ? ev.evaluation_reasons : []
                  return (
                    <article key={`${ev.evaluated_at}-${idx}`} className="sheet-section">
                      <div className="row-between mb-sm">
                        <div>
                          <PriorityBadge level={normalizeBackendPriority(ev.suggested_priority)} />
                          <span className="text-small text-muted ml-sm">
                            {formatDateTime(ev.evaluated_at)}
                          </span>
                        </div>
                        {changes.priority_changed && (
                          <span className="text-small text-strong">
                            Priority changed: {changes.previous_priority || 'None'} → {changes.current_priority}
                          </span>
                        )}
                      </div>

                      {reasons[0] && <p className="mb-sm">{reasons[0]}</p>}
                      {changes.summary && (
                        <p className="text-small text-muted mb-sm">{changes.summary}</p>
                      )}

                      <WarningList
                        newWarnings={changes.newly_triggered_warnings || []}
                        continuingWarnings={changes.remaining_active_warnings || []}
                        resolvedWarnings={changes.warnings_no_longer_triggered || []}
                        warnings={ev.warning_indicators || []}
                        emptyText="No warning indicators triggered in this evaluation."
                      />
                    </article>
                  )
                })
              )}
            </section>
          </>
        ) : filteredLocalEntries.length === 0 ? (
          <div className="empty-state">
            No monitoring evaluations recorded in this session yet. Select a specific patient above to view persisted backend history, or{' '}
            <Link to="/monitoring" className="link-btn">Record vitals</Link>.
          </div>
        ) : (
          <div>
            {filteredLocalEntries.map((entry) => {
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
