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
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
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
    setFieldErrors({})
    setFormError('')
    setApiError('')
    setLatestResult(null)
  }, [patient?.id])

  const handleSelectPatient = (id) => {
    setSelectedId(id)
    setSearchParams({ patient: id })
  }

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFormError('')
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const validate = () => {
    const next = {}
    const hasAny =
      form.respiratoryRate !== '' ||
      form.spo2 !== '' ||
      form.systolicBp !== '' ||
      form.pulse !== '' ||
      form.acvpu !== '' ||
      form.temperature !== ''

    if (!hasAny) {
      setFormError('Enter at least one vital sign reading before submitting.')
      return false
    }
    if (form.respiratoryRate !== '') {
      const n = Number(form.respiratoryRate)
      if (Number.isNaN(n) || n < 0 || n > 80) next.respiratoryRate = 'Range: 0–80 breaths/min.'
    }
    if (form.spo2 !== '') {
      const n = Number(form.spo2)
      if (Number.isNaN(n) || n < 40 || n > 100) next.spo2 = 'Range: 40–100%.'
    }
    if (form.systolicBp !== '') {
      const n = Number(form.systolicBp)
      if (Number.isNaN(n) || n < 40 || n > 300) next.systolicBp = 'Range: 40–300 mmHg.'
    }
    if (form.pulse !== '') {
      const n = Number(form.pulse)
      if (Number.isNaN(n) || n < 20 || n > 250) next.pulse = 'Range: 20–250 bpm.'
    }
    if (form.temperature !== '') {
      const n = Number(form.temperature)
      if (Number.isNaN(n) || n < 30 || n > 44) next.temperature = 'Range: 30.0–44.0 °C.'
    }
    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!patient || !validate()) return

    setFormError('')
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
          <h2 className="page-title">Record vitals</h2>
          <p className="page-subtitle">
            Submit updated vital readings to <span className="mono">{apiConfig.monitoringUrl}</span> for backend evaluation.
          </p>
        </div>
        <Link to={patient ? `/monitoring-history?patient=${patient.id}` : '/monitoring-history'} className="btn btn-secondary">
          Monitoring history
        </Link>
      </div>

      <div className="workspace-split">
        <aside className="selector-pane" aria-label="Select patient">
          <div className="selector-search">
            <input
              type="text"
              className="form-control"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient ID or complaint"
              aria-label="Search patients"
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
                      <span className="mono patient-id-tag">{p.id}</span>
                      {p.needsReassessment && (
                        <span className="selector-reassess">Reassess</span>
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

        <div className="content-sheet">
          {!patient ? (
            <div className="empty-state">Select a patient from the list.</div>
          ) : (
            <>
              <section className="sheet-section">
                <div className="row-between-start">
                  <div>
                    <div className="section-actions">
                      <span className="mono patient-id-tag">{patient.id}</span>
                      <PriorityBadge level={getDisplayPriorityBucket(patient)} />
                    </div>
                    <h3 className="section-heading mt-xs">{patient.name}</h3>
                    <p className="text-small text-muted mt-xs">
                      {patient.complaint} · Last updated: {formatDateTime(patient.lastUpdated)}
                    </p>
                  </div>

                  <div className="section-actions">
                    <Link to={`/patients/${patient.id}`} className="btn btn-secondary">
                      Patient details
                    </Link>
                    <Link to={`/review?patient=${patient.id}`} className="btn btn-secondary">
                      Override priority
                    </Link>
                  </div>
                </div>

                {patient.staffOverride && (
                  <div className="notice notice-info mt-md">
                    <strong>Previous staff decision preserved:</strong>{' '}
                    {patient.staffOverride.staffMember} recorded{' '}
                    <strong>{patient.staffOverride.priority.toUpperCase()}</strong> ({formatDateTime(patient.staffOverride.timestamp)}).
                    Submitting new readings will not silently overwrite that decision.
                  </div>
                )}
              </section>

              <section className="sheet-section">
                <h3 className="section-heading mb-sm">Current vital readings</h3>
                <VitalSigns vitals={patient.vitals} />
              </section>

              <form onSubmit={handleSubmit} className="sheet-section" noValidate>
                <h3 className="section-heading mb-xs">Record vitals</h3>
                <p className="form-hint mb-md">
                  Leave unmeasured fields blank. Priority and warning evaluation are returned by the backend API.
                </p>

                {formError && (
                  <div className="notice notice-error mb-md">{formError}</div>
                )}

                {apiError && (
                  <div className="notice notice-error mb-md">
                    <strong>Backend connection error:</strong> {apiError}
                    <div className="text-small mt-xs">
                      No local priority calculation was performed and no evaluation was saved.
                    </div>
                  </div>
                )}

                <div className="form-grid-3">
                  <div>
                    <label htmlFor="mon-rr" className="form-label">Respiratory rate (breaths/min)</label>
                    <input
                      id="mon-rr"
                      type="number"
                      className={`form-control${fieldErrors.respiratoryRate ? ' has-error' : ''}`}
                      value={form.respiratoryRate}
                      onChange={(e) => updateField('respiratoryRate', e.target.value)}
                      placeholder="Not recorded"
                    />
                    {fieldErrors.respiratoryRate && <p className="field-error">{fieldErrors.respiratoryRate}</p>}
                  </div>

                  <div>
                    <label htmlFor="mon-spo2" className="form-label">SpO2 (%)</label>
                    <input
                      id="mon-spo2"
                      type="number"
                      className={`form-control${fieldErrors.spo2 ? ' has-error' : ''}`}
                      value={form.spo2}
                      onChange={(e) => updateField('spo2', e.target.value)}
                      placeholder="Not recorded"
                    />
                    {fieldErrors.spo2 && <p className="field-error">{fieldErrors.spo2}</p>}
                  </div>

                  <div>
                    <label htmlFor="mon-sbp" className="form-label">Systolic BP (mmHg)</label>
                    <input
                      id="mon-sbp"
                      type="number"
                      className={`form-control${fieldErrors.systolicBp ? ' has-error' : ''}`}
                      value={form.systolicBp}
                      onChange={(e) => updateField('systolicBp', e.target.value)}
                      placeholder="Not recorded"
                    />
                    {fieldErrors.systolicBp && <p className="field-error">{fieldErrors.systolicBp}</p>}
                  </div>

                  <div>
                    <label htmlFor="mon-pulse" className="form-label">Pulse (bpm)</label>
                    <input
                      id="mon-pulse"
                      type="number"
                      className={`form-control${fieldErrors.pulse ? ' has-error' : ''}`}
                      value={form.pulse}
                      onChange={(e) => updateField('pulse', e.target.value)}
                      placeholder="Not recorded"
                    />
                    {fieldErrors.pulse && <p className="field-error">{fieldErrors.pulse}</p>}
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
                          {opt.value === '' ? 'Not recorded' : opt.label}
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
                      className={`form-control${fieldErrors.temperature ? ' has-error' : ''}`}
                      value={form.temperature}
                      onChange={(e) => updateField('temperature', e.target.value)}
                      placeholder="Not recorded"
                    />
                    {fieldErrors.temperature && <p className="field-error">{fieldErrors.temperature}</p>}
                  </div>
                </div>

                <div className="mt-md">
                  <label htmlFor="mon-note" className="form-label">Observation note (optional)</label>
                  <input
                    id="mon-note"
                    type="text"
                    className="form-control"
                    value={form.note}
                    onChange={(e) => updateField('note', e.target.value)}
                    placeholder="Not recorded"
                  />
                </div>

                <div className="row-end">
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Evaluating…' : 'Record vitals'}
                  </button>
                </div>
              </form>

              {latestResult && latestResult.evaluation && (
                <section className="sheet-section" aria-live="polite">
                  <div className="notice notice-success mb-md">
                    <strong>Backend evaluation received</strong> ({formatDateTime(latestResult.evaluation.evaluatedAt)}).
                    {latestResult.evaluation.priorityChanged && (
                      <span> Priority changed from previous evaluation.</span>
                    )}
                  </div>

                  <div className="comparison-grid mb-md">
                    <div className="comparison-col">
                      <div className="comparison-col-label">Previous evaluation</div>
                      <PriorityBadge level={latestResult.historyEntry.previousEvaluation?.priorityBucket} />
                    </div>
                    <div className="comparison-col">
                      <div className="comparison-col-label">Latest backend evaluation</div>
                      <PriorityBadge level={latestResult.evaluation.priorityBucket} />
                    </div>
                  </div>

                  {latestResult.evaluation.explanation && (
                    <p className="mb-md">{latestResult.evaluation.explanation}</p>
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
