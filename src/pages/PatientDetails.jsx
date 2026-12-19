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
            Patient Record — <span className="mono" style={{ fontSize: 18 }}>{patient.id}</span>
          </h2>
          <p className="page-subtitle">
            {hasValue(patient.name) ? patient.name : 'Name unavailable'}
          </p>
        </div>

        <div className="section-actions">
          <Link to={`/monitoring?patient=${patient.id}`} className="btn btn-primary">
            Update Vital Readings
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
        {/* 1. Patient information */}
        <section className="sheet-section" aria-labelledby="sec-patient-info">
          <h3 id="sec-patient-info" className="section-heading" style={{ marginBottom: 10 }}>
            1. Patient Information
          </h3>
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
        </section>

        {/* 2. Chief complaint & 3. Medical history & 4. Arrival information */}
        <section className="sheet-section" aria-labelledby="sec-complaint">
          <div className="detail-grid">
            <div>
              <h3 id="sec-complaint" className="section-heading" style={{ marginBottom: 8 }}>
                2. Chief Complaint
              </h3>
              <p style={{ fontSize: 13 }}>
                {hasValue(patient.complaint) ? (
                  patient.complaint
                ) : (
                  <span className="text-missing">Unavailable</span>
                )}
              </p>

              <h3 className="section-heading" style={{ marginTop: 16, marginBottom: 8 }}>
                3. Medical History
              </h3>
              <p style={{ fontSize: 13 }}>
                {hasValue(patient.medicalHistory) ? (
                  patient.medicalHistory
                ) : (
                  <span className="text-missing">Unavailable</span>
                )}
              </p>
            </div>

            <div>
              <h3 className="section-heading" style={{ marginBottom: 8 }}>
                4. Arrival Information
              </h3>
              <dl className="kv-list">
                <dt>Arrival Time</dt>
                <dd className="tabular">{formatDateTime(patient.registeredAt)}</dd>

                <dt>Last Updated</dt>
                <dd className="tabular">{formatDateTime(patient.lastUpdated)}</dd>

                <dt>Observations</dt>
                <dd>
                  {hasValue(patient.observations) ? (
                    patient.observations
                  ) : (
                    <span className="text-missing">Unavailable</span>
                  )}
                </dd>
              </dl>
            </div>
          </div>
        </section>

        {/* 5. Current vital readings */}
        <section className="sheet-section" aria-labelledby="sec-vitals">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
            <h3 id="sec-vitals" className="section-heading">
              5. Current Vital Readings
            </h3>
            <span style={{ fontSize: 12, color: '#697580' }}>
              Recorded: {formatDateTime(patient.lastUpdated)}
            </span>
          </div>

          <VitalSigns vitals={patient.vitals} />

          {missingVitals.length > 0 && (
            <div className="notice notice-warning" style={{ marginTop: 12 }}>
              <strong>Unavailable vital readings ({missingVitals.length}):</strong>{' '}
              {missingVitals.join(', ')}. Missing readings are shown as UNKNOWN and are never treated as normal.
            </div>
          )}
        </section>

        {/* 6. Backend evaluation */}
        <section className="sheet-section" aria-labelledby="sec-evaluation">
          <h3 id="sec-evaluation" className="section-heading" style={{ marginBottom: 10 }}>
            6. Backend Evaluation
          </h3>

          {!isBackendSource && (
            <div className="notice notice-info" style={{ marginBottom: 12 }}>
              {patient.evaluationSource === 'pending_backend' ? (
                <>
                  <strong>Backend evaluation unavailable:</strong>{' '}
                  {patient.backendError || 'No backend evaluation has been received yet.'}
                </>
              ) : (
                <>
                  <strong>Initial fixture record:</strong> Submit updated vital readings via Monitoring to obtain a live backend evaluation.
                </>
              )}
            </div>
          )}

          <dl className="kv-list">
            <dt>Backend Suggested Priority</dt>
            <dd>
              <PriorityBadge level={priorityBucket} />
            </dd>

            <dt>Evaluation Explanation</dt>
            <dd style={{ fontSize: 13 }}>
              {backendEval?.explanation ||
                patient.suggestionExplanation || (
                  <span className="text-missing">Unavailable</span>
                )}
            </dd>

            <dt>Evaluation Source</dt>
            <dd style={{ fontSize: 12.5, color: '#697580' }}>
              {isBackendSource
                ? `Backend API (${formatDateTime(backendEval?.evaluatedAt)})`
                : patient.evaluationSource === 'pending_backend'
                ? 'Backend API unavailable'
                : 'Initial local dataset'}
            </dd>

            {patient.staffOverride && (
              <>
                <dt>Staff Decision</dt>
                <dd>
                  <PriorityBadge level={patient.staffOverride.priority} />
                  <div style={{ fontSize: 12, color: '#697580', marginTop: 4 }}>
                    “{patient.staffOverride.reason}” — {patient.staffOverride.staffMember} (
                    {formatDateTime(patient.staffOverride.timestamp)})
                  </div>
                </dd>
              </>
            )}
          </dl>
        </section>

        {/* 7. Warning indicators */}
        <section className="sheet-section" aria-labelledby="sec-warnings">
          <h3 id="sec-warnings" className="section-heading" style={{ marginBottom: 10 }}>
            7. Warning Indicators
          </h3>

          {backendEval ? (
            <WarningList
              newWarnings={backendEval.newWarnings}
              continuingWarnings={backendEval.continuingWarnings}
              resolvedWarnings={backendEval.resolvedWarnings}
              warnings={backendEval.warnings}
            />
          ) : (
            <p style={{ fontSize: 12.5, color: '#697580' }}>
              No backend warning indicators available for this record.
            </p>
          )}

          {Array.isArray(backendEval?.missingFields) && backendEval.missingFields.length > 0 && (
            <div className="notice notice-warning" style={{ marginTop: 12 }}>
              <strong>Missing fields reported by backend:</strong>{' '}
              {backendEval.missingFields.join(', ')}
            </div>
          )}
        </section>

        {/* 8. AI Explanation */}
        <section className="sheet-section" aria-labelledby="sec-ai">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <h3 id="sec-ai" className="section-heading">
              8. AI Explanation (Clinical Summary)
            </h3>
            <span style={{ fontSize: 12, color: '#697580' }}>
              {aiStatus?.available ? 'Summary available' : 'Unavailable'}
            </span>
          </div>

          <p style={{ fontSize: 12.5, color: '#697580', lineHeight: 1.5 }}>
            {aiStatus?.message ||
              'Backend AI clinical summary endpoint is currently unavailable. No summary has been generated.'}
          </p>
        </section>
      </div>
    </div>
  )
}
