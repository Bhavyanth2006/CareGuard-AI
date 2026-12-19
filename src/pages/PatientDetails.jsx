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
  const [aiLoading, setAiLoading] = useState(false)

  const patient = patients.find((p) => p.id === patientId)

  useEffect(() => {
    let active = true
    setAiLoading(true)
    fetchAiExplanation({ patientId })
      .then((res) => {
        if (active) setAiStatus(res)
      })
      .finally(() => {
        if (active) setAiLoading(false)
      })
    return () => {
      active = false
    }
  }, [patientId, patient?.lastUpdated])

  if (!patient) {
    return (
      <div>
        <Link to="/" className="breadcrumb-link">← Back to queue</Link>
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
      <Link to="/" className="breadcrumb-link">← Back to queue</Link>

      <div className="page-header">
        <div>
          <h2 className="page-title">
            Patient record — <span className="mono">{patient.id}</span>
          </h2>
          <p className="page-subtitle">
            {hasValue(patient.name) ? patient.name : 'Not recorded'}
          </p>
        </div>

        <div className="section-actions">
          <Link to={`/monitoring?patient=${patient.id}`} className="btn btn-primary">
            Record vitals
          </Link>
          <Link to={`/monitoring-history?patient=${patient.id}`} className="btn btn-secondary">
            Monitoring history
          </Link>
          <Link to={`/review?patient=${patient.id}`} className="btn btn-secondary">
            Override priority
          </Link>
        </div>
      </div>

      <div className="content-sheet">
        {/* 1. Patient information */}
        <section className="sheet-section" aria-labelledby="sec-patient-info">
          <h3 id="sec-patient-info" className="section-heading mb-sm">
            1. Patient information
          </h3>
          <dl className="kv-list">
            <dt>Patient ID</dt>
            <dd className="mono">{patient.id}</dd>

            <dt>Age</dt>
            <dd>
              {hasValue(patient.age) ? (
                `${patient.age} years`
              ) : (
                <span className="text-missing">Not recorded</span>
              )}
            </dd>

            <dt>Sex</dt>
            <dd>
              {hasValue(patient.sex) ? (
                patient.sex
              ) : (
                <span className="text-missing">Not recorded</span>
              )}
            </dd>
          </dl>
        </section>

        {/* 2. Chief complaint, 3. Medical history, 4. Arrival information */}
        <section className="sheet-section" aria-labelledby="sec-complaint">
          <div className="detail-grid">
            <div>
              <h3 id="sec-complaint" className="section-heading mb-sm">
                2. Chief complaint
              </h3>
              <p>
                {hasValue(patient.complaint) ? (
                  patient.complaint
                ) : (
                  <span className="text-missing">Not recorded</span>
                )}
              </p>

              <h3 className="section-heading mt-md mb-sm">
                3. Medical history
              </h3>
              <p>
                {hasValue(patient.medicalHistory) ? (
                  patient.medicalHistory
                ) : (
                  <span className="text-missing">Not recorded</span>
                )}
              </p>
            </div>

            <div>
              <h3 className="section-heading mb-sm">
                4. Arrival information
              </h3>
              <dl className="kv-list">
                <dt>Arrival time</dt>
                <dd className="tabular">{formatDateTime(patient.registeredAt)}</dd>

                <dt>Last updated</dt>
                <dd className="tabular">{formatDateTime(patient.lastUpdated)}</dd>

                <dt>Observations</dt>
                <dd>
                  {hasValue(patient.observations) ? (
                    patient.observations
                  ) : (
                    <span className="text-missing">Not recorded</span>
                  )}
                </dd>
              </dl>
            </div>
          </div>
        </section>

        {/* 5. Current vital readings */}
        <section className="sheet-section" aria-labelledby="sec-vitals">
          <div className="row-between mb-sm">
            <h3 id="sec-vitals" className="section-heading">
              5. Current vital readings
            </h3>
            <span className="text-small text-muted">
              Recorded: {formatDateTime(patient.lastUpdated)}
            </span>
          </div>

          <VitalSigns vitals={patient.vitals} />

          {missingVitals.length > 0 && (
            <div className="notice mt-md">
              <strong>Not recorded ({missingVitals.length}):</strong>{' '}
              {missingVitals.join(', ')}. Missing readings are never assumed normal.
            </div>
          )}
        </section>

        {/* 6. Backend evaluation */}
        <section className="sheet-section" aria-labelledby="sec-evaluation">
          <h3 id="sec-evaluation" className="section-heading mb-sm">
            6. Backend evaluation
          </h3>

          {!isBackendSource && (
            <div className="notice notice-info mb-md">
              {patient.evaluationSource === 'unevaluated' ? (
                <>
                  <strong>Not yet evaluated:</strong> Submit vital readings via Record vitals to generate a deterministic backend evaluation. Unevaluated patients are never marked LOW.
                </>
              ) : patient.evaluationSource === 'pending_backend' ? (
                <>
                  <strong>Backend evaluation not recorded:</strong>{' '}
                  {patient.backendError || 'No backend evaluation has been received yet.'}
                </>
              ) : (
                <>
                  <strong>Initial fixture record:</strong> Submit updated vital readings via Record vitals to obtain a live backend evaluation.
                </>
              )}
            </div>
          )}

          <dl className="kv-list">
            <dt>Suggested priority</dt>
            <dd>
              <PriorityBadge level={priorityBucket} />
            </dd>

            <dt>Explanation</dt>
            <dd>
              {backendEval?.explanation ||
                patient.suggestionExplanation || (
                  <span className="text-missing">Not recorded</span>
                )}
            </dd>

            <dt>Evaluation source</dt>
            <dd className="text-small text-muted">
              {isBackendSource
                ? `Backend API (${formatDateTime(backendEval?.evaluatedAt)})`
                : patient.evaluationSource === 'pending_backend'
                ? 'Backend API unavailable'
                : 'Initial local dataset'}
            </dd>

            {patient.staffOverride && (
              <>
                <dt>Staff decision</dt>
                <dd>
                  <PriorityBadge level={patient.staffOverride.priority} />
                  <div className="text-small text-muted mt-xs">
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
          <h3 id="sec-warnings" className="section-heading mb-sm">
            7. Warning indicators
          </h3>

          {backendEval ? (
            <WarningList
              newWarnings={backendEval.newWarnings}
              continuingWarnings={backendEval.continuingWarnings}
              resolvedWarnings={backendEval.resolvedWarnings}
              warnings={backendEval.warnings}
            />
          ) : (
            <p className="text-small text-muted">
              No backend warning indicators recorded for this patient.
            </p>
          )}

          {Array.isArray(backendEval?.missingFields) && backendEval.missingFields.length > 0 && (
            <div className="notice mt-md">
              <strong>Missing fields reported by backend:</strong>{' '}
              {backendEval.missingFields.join(', ')}
            </div>
          )}
        </section>

        {/* 8. AI Explanation */}
        <section className="sheet-section" aria-labelledby="sec-ai">
          <div className="row-between mb-sm">
            <h3 id="sec-ai" className="section-heading">
              8. AI explanation (software-generated summary)
            </h3>
            <span className="text-small text-muted">
              {aiLoading
                ? 'Loading…'
                : aiStatus?.available
                ? aiStatus.status === 'gemini'
                  ? 'AI-generated (Gemini)'
                  : 'Deterministic fallback'
                : aiStatus?.status === 'http_409'
                ? 'No evaluation yet'
                : 'Unavailable'}
            </span>
          </div>

          {aiLoading ? (
            <p className="text-small text-muted">Fetching explanation from backend…</p>
          ) : aiStatus?.available ? (
            <>
              <p className="mb-sm">{aiStatus.message}</p>
              {aiStatus.data?.explanation?.fallback_reason && (
                <p className="text-small text-muted mb-xs">
                  Fallback reason: {aiStatus.data.explanation.fallback_reason}
                </p>
              )}
              {aiStatus.data?.disclaimer && (
                <p className="text-small text-muted">{aiStatus.data.disclaimer}</p>
              )}
            </>
          ) : (
            <p className="text-small text-muted">
              {aiStatus?.message ||
                'No explanation available yet. Submit vital readings to evaluate this patient first.'}
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
