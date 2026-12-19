import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import { fetchAiExplanation } from '../services/api'
import PriorityBadge from '../components/PriorityBadge'
import VitalSigns from '../components/VitalSigns'
import WarningList from '../components/WarningList'
import {
  getDisplayPriorityBucket,
  getMissingVitalNames,
  hasValue,
} from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/patient.css'

export default function PatientDetails() {
  const { patientId } = useParams()
  const { patients } = useTriage()
  const [aiStatus, setAiStatus] = useState(null)

  const patient = patients.find((p) => p.id === patientId)

  useEffect(() => {
    let active = true
    fetchAiExplanation({ patientId }).then((res) => {
      if (active) setAiStatus(res)
    })
    return () => {
      active = false
    }
  }, [patientId])

  if (!patient) {
    return (
      <div>
        <Link to="/" className="breadcrumb-link">← Back to Dashboard</Link>
        <div className="content-sheet">
          <div className="empty-state">
            Patient record <strong className="mono">{patientId}</strong> was not found.
          </div>
        </div>
      </div>
    )
  }

  const missingVitals = getMissingVitalNames(patient.vitals)
  const backendEval = patient.backendEvaluation
  const priorityBucket = getDisplayPriorityBucket(patient)
  const isBackendSource = patient.evaluationSource === 'backend'

  return (
    <div>
      <Link to="/" className="breadcrumb-link">← Back to Dashboard</Link>

      <div className="page-header">
        <div>
          <h2 className="page-title">
            Patient Record: <span className="mono" style={{ fontSize: 20 }}>{patient.id}</span>
          </h2>
          <p className="page-subtitle">
            {hasValue(patient.name) ? patient.name : 'Name NOT AVAILABLE'} · Arrived{' '}
            {formatDateTime(patient.registeredAt)}
          </p>
        </div>

        <div className="section-actions">
          <Link to={`/monitoring?patient=${patient.id}`} className="btn btn-primary">
            Update Monitoring Readings
          </Link>
          <Link to={`/monitoring-history?patient=${patient.id}`} className="btn btn-secondary">
            Monitoring History
          </Link>
          <Link to={`/review?patient=${patient.id}`} className="btn btn-secondary">
            Staff Review
          </Link>
        </div>
      </div>

      <div className="content-sheet">
        {/* Section 1: Patient Information */}
        <section className="sheet-section" aria-labelledby="patient-info-heading">
          <h3 id="patient-info-heading" className="section-heading" style={{ marginBottom: 12 }}>
            Patient Information
          </h3>

          <div className="detail-grid">
            <dl className="kv-list">
              <dt>Patient ID</dt>
              <dd className="mono">{patient.id}</dd>

              <dt>Age</dt>
              <dd>
                {hasValue(patient.age) ? (
                  `${patient.age} years`
                ) : (
                  <span className="text-missing">UNKNOWN</span>
                )}
              </dd>

              <dt>Sex</dt>
              <dd>
                {hasValue(patient.sex) ? (
                  patient.sex
                ) : (
                  <span className="text-missing">UNKNOWN</span>
                )}
              </dd>
            </dl>

            <dl className="kv-list">
              <dt>Chief Complaint</dt>
              <dd>
                {hasValue(patient.complaint) ? (
                  patient.complaint
                ) : (
                  <span className="text-missing">NOT AVAILABLE</span>
                )}
              </dd>

              <dt>Medical History</dt>
              <dd>
                {hasValue(patient.medicalHistory) ? (
                  patient.medicalHistory
                ) : (
                  <span className="text-missing">NOT AVAILABLE</span>
                )}
              </dd>

              <dt>Arrival Time</dt>
              <dd className="tabular">{formatDateTime(patient.registeredAt)}</dd>
            </dl>
          </div>
        </section>

        {/* Section 2: Vital Signs */}
        <section className="sheet-section" aria-labelledby="vitals-heading">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <h3 id="vitals-heading" className="section-heading">
              Vital Signs
            </h3>
            <span style={{ fontSize: 12, color: '#707B85' }}>
              Last updated: {formatDateTime(patient.lastUpdated)}
            </span>
          </div>

          <VitalSigns vitals={patient.vitals} />

          {missingVitals.length > 0 && (
            <div className="notice notice-warning" style={{ marginTop: 12 }}>
              <strong>Missing vital signs ({missingVitals.length}):</strong>{' '}
              {missingVitals.join(', ')}. Missing values are displayed as UNKNOWN and must never be assumed normal.
            </div>
          )}
        </section>

        {/* Section 3: Assessment */}
        <section className="sheet-section" aria-labelledby="assessment-heading">
          <h3 id="assessment-heading" className="section-heading" style={{ marginBottom: 12 }}>
            Assessment
          </h3>

          {!isBackendSource && (
            <div className="notice notice-info" style={{ marginBottom: 12 }}>
              {patient.evaluationSource === 'pending_backend' ? (
                <>
                  <strong>Backend evaluation pending:</strong>{' '}
                  {patient.backendError || 'No backend evaluation has succeeded yet. Submit readings to the backend API to retrieve a live assessment.'}
                </>
              ) : (
                <>
                  <strong>Local fixture record:</strong> This patient came from the pre-existing project dataset. Submit updated readings via Monitoring to fetch a live backend evaluation.
                </>
              )}
            </div>
          )}

          <dl className="kv-list" style={{ marginBottom: 14 }}>
            <dt>Backend Suggested Priority</dt>
            <dd>
              <PriorityBadge level={priorityBucket} />
            </dd>

            <dt>Evaluation Source</dt>
            <dd style={{ fontSize: 12.5, color: '#707B85' }}>
              {isBackendSource
                ? `Backend API (${formatDateTime(backendEval?.evaluatedAt)})`
                : patient.evaluationSource === 'pending_backend'
                ? 'Awaiting backend API response'
                : 'Local initial dataset (not evaluated by live backend)'}
            </dd>

            {patient.staffOverride && (
              <>
                <dt>Staff Decision</dt>
                <dd>
                  <PriorityBadge level={patient.staffOverride.priority} />
                  <div style={{ fontSize: 12, color: '#707B85', marginTop: 4 }}>
                    “{patient.staffOverride.reason}” — {patient.staffOverride.staffMember} (
                    {formatDateTime(patient.staffOverride.timestamp)})
                  </div>
                </dd>
              </>
            )}
          </dl>

          <h4 style={{ fontSize: 13, fontWeight: 700, color: '#303942', marginBottom: 6 }}>
            Warning Indicators &amp; Explanations
          </h4>

          {backendEval ? (
            <>
              {backendEval.explanation && (
                <p style={{ fontSize: 13, marginBottom: 10, color: '#303942' }}>
                  {backendEval.explanation}
                </p>
              )}
              <WarningList
                newWarnings={backendEval.newWarnings}
                continuingWarnings={backendEval.continuingWarnings}
                resolvedWarnings={backendEval.resolvedWarnings}
                warnings={backendEval.warnings}
              />
            </>
          ) : (
            <p style={{ fontSize: 12.5, color: '#707B85' }}>
              {patient.suggestionExplanation || 'No backend warning evaluation available yet.'}
            </p>
          )}

          {Array.isArray(backendEval?.missingFields) && backendEval.missingFields.length > 0 && (
            <div className="notice notice-warning" style={{ marginTop: 12 }}>
              <strong>Missing information reported by backend:</strong>{' '}
              {backendEval.missingFields.join(', ')}
            </div>
          )}
        </section>

        {/* Section 4: AI Explanation (Gemini via Backend Only) */}
        <section className="sheet-section" aria-labelledby="ai-explanation-heading">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <h3 id="ai-explanation-heading" className="section-heading">
              AI Explanation
            </h3>
            <span style={{ fontSize: 11.5, color: '#707B85' }}>
              Status: {aiStatus?.available ? 'Available' : 'Pending backend endpoint'}
            </span>
          </div>

          <div className="notice notice-info">
            {aiStatus?.message ||
              'Gemini-generated patient summaries will appear here once the backend AI explanation endpoint is connected. No API keys or direct model calls are used in the frontend.'}
          </div>
        </section>
      </div>
    </div>
  )
}
