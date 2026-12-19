import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import { getApiConfig } from '../services/api'
import PriorityBadge from '../components/PriorityBadge'
import { ACVPU_OPTIONS } from '../utils/patientData'

const INITIAL_FORM = {
  name: '',
  age: '',
  sex: '',
  complaint: '',
  medicalHistory: '',
  observations: '',
  respiratoryRate: '',
  spo2: '',
  systolicBp: '',
  pulse: '',
  acvpu: '',
  temperature: '',
}

export default function Registration() {
  const { generateNextPatientId, registerPatient } = useTriage()
  const apiConfig = getApiConfig()
  const [form, setForm] = useState(INITIAL_FORM)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  const nextId = useMemo(() => generateNextPatientId(), [generateNextPatientId])

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const validate = () => {
    const next = {}
    if (!form.complaint.trim()) {
      next.complaint = 'Enter the chief complaint.'
    }
    if (form.age !== '') {
      const n = Number(form.age)
      if (Number.isNaN(n) || n < 0 || n > 125) next.age = 'Age must be between 0 and 125.'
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
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return

    setSubmitting(true)
    setResult(null)
    try {
      const res = await registerPatient({ ...form, id: nextId })
      setResult(res)
      setForm(INITIAL_FORM)
      setErrors({})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ maxWidth: 820 }}>
      <div className="page-header">
        <div>
          <h2 className="page-title">Register Patient</h2>
          <p className="page-subtitle">
            Submits intake data to <span className="mono">{apiConfig.triageUrl}</span>. Missing fields are saved as UNKNOWN.
          </p>
        </div>
      </div>

      {result && (
        <div
          className={`notice ${result.backendError ? 'notice-warning' : 'notice-success'}`}
          style={{ marginBottom: 16 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <div>
              <strong>Patient {result.patient.id} registered.</strong>{' '}
              <PriorityBadge level={result.patient.suggestedPriority} />
              {result.backendError && (
                <div style={{ marginTop: 4, fontSize: 12 }}>
                  Backend connection error: {result.backendError} No priority was calculated locally.
                </div>
              )}
            </div>
            <Link to={`/patients/${result.patient.id}`} className="link-btn">
              View Patient Details
            </Link>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="content-sheet" noValidate>
        <fieldset className="sheet-section">
          <legend className="section-heading" style={{ marginBottom: 12 }}>
            Patient Information
          </legend>
          <div className="form-grid-2">
            <div>
              <label htmlFor="reg-id" className="form-label">Patient ID</label>
              <input id="reg-id" type="text" className="form-control mono" value={nextId} readOnly />
            </div>
            <div>
              <label htmlFor="reg-name" className="form-label">Patient Name (optional)</label>
              <input
                id="reg-name"
                type="text"
                className="form-control"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder="Full name or walk-in label"
              />
            </div>
            <div>
              <label htmlFor="reg-age" className="form-label">Age (years)</label>
              <input
                id="reg-age"
                type="number"
                className={`form-control${errors.age ? ' has-error' : ''}`}
                value={form.age}
                onChange={(e) => updateField('age', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.age && <p className="field-error">{errors.age}</p>}
            </div>
            <div>
              <label htmlFor="reg-sex" className="form-label">Sex</label>
              <select
                id="reg-sex"
                className="form-control"
                value={form.sex}
                onChange={(e) => updateField('sex', e.target.value)}
              >
                <option value="">UNKNOWN</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="sheet-section">
          <legend className="section-heading" style={{ marginBottom: 12 }}>
            Complaint &amp; History
          </legend>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label htmlFor="reg-complaint" className="form-label">
                Chief Complaint <span style={{ color: '#B93838' }}>*</span>
              </label>
              <input
                id="reg-complaint"
                type="text"
                className={`form-control${errors.complaint ? ' has-error' : ''}`}
                value={form.complaint}
                onChange={(e) => updateField('complaint', e.target.value)}
                placeholder="Primary reason for emergency attendance"
                required
              />
              {errors.complaint && <p className="field-error">{errors.complaint}</p>}
            </div>
            <div>
              <label htmlFor="reg-history" className="form-label">Medical History (optional)</label>
              <textarea
                id="reg-history"
                rows={2}
                className="form-control"
                value={form.medicalHistory}
                onChange={(e) => updateField('medicalHistory', e.target.value)}
                placeholder="NOT AVAILABLE"
              />
            </div>
            <div>
              <label htmlFor="reg-obs" className="form-label">Additional Observations (optional)</label>
              <textarea
                id="reg-obs"
                rows={2}
                className="form-control"
                value={form.observations}
                onChange={(e) => updateField('observations', e.target.value)}
                placeholder="Arrival notes"
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="sheet-section">
          <legend className="section-heading" style={{ marginBottom: 4 }}>
            Vital Signs (Optional at Intake)
          </legend>
          <p className="form-hint" style={{ marginBottom: 12 }}>
            Blank readings are recorded as UNKNOWN and are never assumed normal.
          </p>
          <div className="form-grid-3">
            <div>
              <label htmlFor="reg-rr" className="form-label">Respiratory Rate (breaths/min)</label>
              <input
                id="reg-rr"
                type="number"
                className={`form-control${errors.respiratoryRate ? ' has-error' : ''}`}
                value={form.respiratoryRate}
                onChange={(e) => updateField('respiratoryRate', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.respiratoryRate && <p className="field-error">{errors.respiratoryRate}</p>}
            </div>
            <div>
              <label htmlFor="reg-spo2" className="form-label">SpO2 (%)</label>
              <input
                id="reg-spo2"
                type="number"
                className={`form-control${errors.spo2 ? ' has-error' : ''}`}
                value={form.spo2}
                onChange={(e) => updateField('spo2', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.spo2 && <p className="field-error">{errors.spo2}</p>}
            </div>
            <div>
              <label htmlFor="reg-sbp" className="form-label">Systolic BP (mmHg)</label>
              <input
                id="reg-sbp"
                type="number"
                className={`form-control${errors.systolicBp ? ' has-error' : ''}`}
                value={form.systolicBp}
                onChange={(e) => updateField('systolicBp', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.systolicBp && <p className="field-error">{errors.systolicBp}</p>}
            </div>
            <div>
              <label htmlFor="reg-pulse" className="form-label">Pulse (bpm)</label>
              <input
                id="reg-pulse"
                type="number"
                className={`form-control${errors.pulse ? ' has-error' : ''}`}
                value={form.pulse}
                onChange={(e) => updateField('pulse', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.pulse && <p className="field-error">{errors.pulse}</p>}
            </div>
            <div>
              <label htmlFor="reg-acvpu" className="form-label">ACVPU</label>
              <select
                id="reg-acvpu"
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
              <label htmlFor="reg-temp" className="form-label">Temperature (°C)</label>
              <input
                id="reg-temp"
                type="number"
                step="0.1"
                className={`form-control${errors.temperature ? ' has-error' : ''}`}
                value={form.temperature}
                onChange={(e) => updateField('temperature', e.target.value)}
                placeholder="UNKNOWN"
              />
              {errors.temperature && <p className="field-error">{errors.temperature}</p>}
            </div>
          </div>
        </fieldset>

        <div className="sheet-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setForm(INITIAL_FORM)
              setErrors({})
            }}
          >
            Clear form
          </button>
          <div className="section-actions">
            <Link to="/" className="btn btn-secondary">Cancel</Link>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Submitting to backend…' : 'Register & Evaluate'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
