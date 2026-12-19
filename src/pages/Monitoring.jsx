import React, { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import { getApiConfig } from '../services/api'
import PriorityBadge from '../components/PriorityBadge'
import VitalSigns from '../components/VitalSigns'
import WarningList from '../components/WarningList'
import { ACVPU_OPTIONS, getDisplayPriorityBucket, hasValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/patient.css'

const EMPTY_FORM = {
  respiratoryRate: '',
  spo2: '',
  systolicBp: '',
  pulse: '',
  acvpu: '',
  temperature: '',
  note: '',
}

export default function Monitoring() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { sortedPatients, submitMonitoringReading } = useTriage()
  const apiConfig = getApiConfig()

  const queryPatientId = searchParams.get('patient')
  const [selectedId, setSelectedId] = useState(queryPatientId || sortedPatients[0]?.id || '')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [validationError, setValidationError] = useState('')
  const [apiError, setApiError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [latestResult, setLatestResult] = useState(null)

  useEffect(() => {
    if (queryPatientId) setSelectedId(queryPatientId)
  }, [queryPatientId])

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = [...sortedPatients].sort((a, b) => {
      if (Boolean(a.needsReassessment) !== Boolean(b.needsReassessment)) {
        return a.needsReassessment ? -1 : 1
      }
      return 0
    })
    if (!q) return base
    return base.filter(
      (p) =>
        String(p.id || '').toLowerCase().includes(q) ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.complaint || '').toLowerCase().includes(q)
    )
  }, [sortedPatients, search])

  const patient = useMemo(
    () => sortedPatients.find((p) => p.id === selectedId) || sortedPatients[0] || null,
    [sortedPatients, selectedId]
  )

  useEffect(() => {
    if (!patient) return
    setForm({
      respiratoryRate: hasValue(patient.vitals.respiratoryRate) ? String(patient.vitals.respiratoryRate) : '',
      spo2: hasValue(patient.vitals.spo2) ? String(patient.vitals.spo2) : '',
      systolicBp: hasValue(patient.vitals.systolicBp) ? String(patient.vitals.systolicBp) : '',
      pulse: hasValue(patient.vitals.pulse) ? String(patient.vitals.pulse) : '',
      acvpu: hasValue(patient.vitals.acvpu) ? String(patient.vitals.acvpu) : '',
      temperature: hasValue(patient.vitals.temperature) ? String(patient.vitals.temperature) : '',
      note: '',
    })
    setValidationError('')
    setApiError('')
    setLatestResult(null)
  }, [patient?.id])

  const handleSelectPatient = (id) => {
    setSelectedId(id)
    setSearchParams({ patient: id })
  }

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setValidationError('')
  }

  const validate = () => {
    const hasAny =
      form.respiratoryRate !== '' ||
      form.spo2 !== '' ||
      form.systolicBp !== '' ||
      form.pulse !== '' ||
      form.acvpu !== '' ||
      form.temperature !== ''

    if (!hasAny) {
      return 'Enter at least one vital sign reading before submitting.'
    }
    if (form.respiratoryRate !== '') {
      const n = Number(form.respiratoryRate)
      if (Number.isNaN(n) || n < 0 || n > 80) return 'Respiratory Rate must be between 0 and 80 breaths/min.'
    }
    if (form.spo2 !== '') {
      const n = Number(form.spo2)
      if (Number.isNaN(n) || n < 40 || n > 100) return 'SpO2 must be between 40 and 100%.'
    }
    if (form.systolicBp !== '') {
      const n = Number(form.systolicBp)
      if (Number.isNaN(n) || n < 40 || n > 300) return 'Systolic Blood Pressure must be between 40 and 300 mmHg.'
    }
    if (form.pulse !== '') {
      const n = Number(form.pulse)
      if (Number.isNaN(n) || n < 20 || n > 250) return 'Pulse must be between 20 and 250 bpm.'
    }
    if (form.temperature !== '') {
      const n = Number(form.temperature)
      if (Number.isNaN(n) || n < 30 || n > 44) return 'Temperature must be between 30.0 and 44.0 °C.'
    }
    return ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!patient) return

    const errMsg = validate()
    if (errMsg) {
      setValidationError(errMsg)
      return
    }

    setValidationError('')
    setApiError('')
    setSubmitting(true)

    try {
      const result = await submitMonitoringReading(patient.id, form, form.note)
      setLatestResult(result)
      setForm((prev) => ({ ...prev, note: '' }))
    } catch (err) {
      setApiError(err.message)
      setLatestResult(null)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Patient Monitoring</h2>
          <p className="page-subtitle">
            Submit updated vital signs to <span className="mono">{apiConfig.monitoringUrl}</span> for backend evaluation.
          </p>
        </div>
        <Link to={patient ? `/monitoring-history?patient=${patient.id}` : '/monitoring-history'} className="btn btn-secondary">
          Monitoring History
        </Link>
      </div>

      <div className="workspace-split">
        {/* Patient Selector */}
        <aside className="selector-pane" aria-label="Select patient">
          <div className="selector-search">
            <input
              type="text"
              className="form-control"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Patient ID or complaint"
              aria-label="Search patients to monitor"
            />
          </div>
          <div className="selector-list">
            {filteredPatients.length === 0 ? (
              <div className="empty-state">No matching patients.</div>
            ) : (
              filteredPatients.map((p) => {
                const selected = p.id === patient?.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPatient(p.id)}
                    className={`selector-item${selected ? ' selected' : ''}${
                      !selected && p.needsReassessment ? ' alert' : ''
                    }`}
                  >
                    <div className="selector-item-top">
                      <span className="mono" style={{ fontWeight: 700, color: '#23415B' }}>
                        {p.id}
                      </span>
                      {p.needsReassessment && (
                        <span style={{ color: '#A56A1D', fontWeight: 600 }}>Reassess</span>
                      )}
                    </div>
                    <div className="selector-item-name">{p.name}</div>
                    <div className="selector-item-sub">{p.complaint}</div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        {/* Monitoring Workspace */}
        <div className="content-sheet">
          {!patient ? (
            <div className="empty-state">Select a patient from the list.</div>
          ) : (
            <>
              {/* Patient Header */}
              <section className="sheet-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontWeight: 700, color: '#23415B' }}>
                        {patient.id}
                      </span>
                      <PriorityBadge level={getDisplayPriorityBucket(patient)} />
                    </div>
                    <h3 className="section-heading" style={{ marginTop: 4 }}>{patient.name}</h3>
                    <p style={{ fontSize: 12.5, color: '#707B85', marginTop: 2 }}>
                      {patient.complaint} · Last updated: {formatDateTime(patient.lastUpdated)}
                    </p>
                  </div>

                  <div className="section-actions">
                    <Link to={`/patients/${patient.id}`} className="btn btn-secondary">
                      Patient Details
                    </Link>
                    <Link to={`/review?patient=${patient.id}`} className="btn btn-secondary">
                      Staff Review
                    </Link>
                  </div>
                </div>

                {patient.staffOverride && (
                  <div className="notice notice-info" style={{ marginTop: 12 }}>
                    <strong>Previous staff decision preserved:</strong>{' '}
                    {patient.staffOverride.staffMember} recorded{' '}
                    <strong>{patient.staffOverride.priority.toUpperCase()}</strong> ({formatDateTime(patient.staffOverride.timestamp)}).
                    Submitting new readings will not silently overwrite that decision.
                  </div>
                )}
              </section>

              {/* Current Readings Table */}
              <section className="sheet-section">
                <h3 className="section-heading" style={{ marginBottom: 10 }}>
                  Current Recorded Vital Signs
                </h3>
                <VitalSigns vitals={patient.vitals} />
              </section>

              {/* Monitoring Form */}
              <form onSubmit={handleSubmit} className="sheet-section" noValidate>
                <h3 className="section-heading" style={{ marginBottom: 4 }}>
                  Submit Updated Readings
                </h3>
                <p style={{ fontSize: 12, color: '#707B85', marginBottom: 14 }}>
                  Leave unknown fields blank. Evaluation is performed strictly by the backend monitoring endpoint.
                </p>

                {validationError && (
                  <div className="notice notice-error" style={{ marginBottom: 12 }}>
                    {validationError}
                  </div>
                )}

                {apiError && (
                  <div className="notice notice-error" style={{ marginBottom: 12 }}>
                    <strong>Backend connection error:</strong> {apiError}
                    <div style={{ marginTop: 4, fontSize: 12 }}>
                      No local priority calculation was performed and no evaluation was saved. Confirm the backend server is running and retry.
                    </div>
                  </div>
                )}

                <div className="form-grid-3">
                  <div>
                    <label htmlFor="mon-rr" className="form-label">Respiratory Rate (breaths/min)</label>
                    <input
                      id="mon-rr"
                      type="number"
                      min="0"
                      max="80"
                      className="form-control"
                      value={form.respiratoryRate}
                      onChange={(e) => updateField('respiratoryRate', e.target.value)}
                      placeholder="UNKNOWN"
                    />
                  </div>

                  <div>
                    <label htmlFor="mon-spo2" className="form-label">SpO2 (%)</label>
                    <input
                      id="mon-spo2"
                      type="number"
                      min="40"
                      max="100"
                      className="form-control"
                      value={form.spo2}
                      onChange={(e) => updateField('spo2', e.target.value)}
                      placeholder="UNKNOWN"
                    />
                  </div>

                  <div>
                    <label htmlFor="mon-sbp" className="form-label">Systolic BP (mmHg)</label>
                    <input
                      id="mon-sbp"
                      type="number"
                      min="40"
                      max="300"
                      className="form-control"
                      value={form.systolicBp}
                      onChange={(e) => updateField('systolicBp', e.target.value)}
                      placeholder="UNKNOWN"
                    />
                  </div>

                  <div>
                    <label htmlFor="mon-pulse" className="form-label">Pulse (bpm)</label>
                    <input
                      id="mon-pulse"
                      type="number"
                      min="20"
                      max="250"
                      className="form-control"
                      value={form.pulse}
                      onChange={(e) => updateField('pulse', e.target.value)}
                      placeholder="UNKNOWN"
                    />
                  </div>

                  <div>
                    <label htmlFor="mon-acvpu" className="form-label">ACVPU</label>
                    <select
                      id="mon-acvpu"
                      className="form-control"
                      value={form.acvpu}
                      onChange={(e) => updateField('acvpu', e.target.value)}
                    >
                      {ACVPU_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="mon-temp" className="form-label">Temperature (°C)</label>
                    <input
                      id="mon-temp"
                      type="number"
                      step="0.1"
                      min="30"
                      max="44"
                      className="form-control"
                      value={form.temperature}
                      onChange={(e) => updateField('temperature', e.target.value)}
                      placeholder="UNKNOWN"
                    />
                  </div>
                </div>

                <div style={{ marginTop: 14 }}>
                  <label htmlFor="mon-note" className="form-label">Observation Note (optional)</label>
                  <input
                    id="mon-note"
                    type="text"
                    className="form-control"
                    value={form.note}
                    onChange={(e) => updateField('note', e.target.value)}
                    placeholder="Repeat observation context"
                  />
                </div>

                <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Evaluating with backend…' : 'Submit Readings for Evaluation'}
                  </button>
                </div>
              </form>

              {/* Latest Backend Evaluation Result */}
              {latestResult && latestResult.evaluation && (
                <section className="sheet-section" aria-live="polite">
                  <div className="notice notice-success" style={{ marginBottom: 14 }}>
                    <strong>Backend evaluation received</strong> ({formatDateTime(latestResult.evaluation.evaluatedAt)}).
                    {latestResult.evaluation.priorityChanged && (
                      <span> Suggested priority changed from previous evaluation.</span>
                    )}
                  </div>

                  <div className="comparison-grid" style={{ marginBottom: 14 }}>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Previous Evaluation</div>
                      <PriorityBadge level={latestResult.historyEntry.previousEvaluation?.priorityBucket} />
                    </div>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Latest Backend Evaluation</div>
                      <PriorityBadge level={latestResult.evaluation.priorityBucket} />
                    </div>
                  </div>

                  {latestResult.evaluation.explanation && (
                    <p style={{ fontSize: 13, marginBottom: 12 }}>
                      {latestResult.evaluation.explanation}
                    </p>
                  )}

                  <WarningList
                    newWarnings={latestResult.evaluation.newWarnings}
                    continuingWarnings={latestResult.evaluation.continuingWarnings}
                    resolvedWarnings={latestResult.evaluation.resolvedWarnings}
                    warnings={latestResult.evaluation.warnings}
                  />
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
