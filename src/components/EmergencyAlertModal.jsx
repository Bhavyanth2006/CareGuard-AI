import React from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from './Modal'
import PriorityBadge from './PriorityBadge'
import { getPriorityLabel, hasValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'

export default function EmergencyAlertModal({
  alerts = [],
  isOpen,
  onClose,
  onAcknowledge,
  onSnooze,
}) {
  const navigate = useNavigate()

  if (!isOpen || alerts.length === 0) return null

  const current = alerts[0]
  const totalCount = alerts.length
  const countLabel = totalCount > 1 ? `1 of ${totalCount}` : null

  const handleViewPatient = () => {
    onClose?.()
    navigate(`/patients/${current.patientId}`)
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      urgent
      title="Urgent attention needed"
      subtitle="Readings need staff review"
      headerTag={countLabel}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onSnooze(current.id)}
          >
            Snooze 5 min
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleViewPatient}
          >
            View patient
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => onAcknowledge(current.id)}
          >
            Acknowledge
          </button>
        </>
      }
    >
      <div className="stack-md">
        <dl className="kv-list">
          <dt>Patient ID</dt>
          <dd className="mono patient-id-tag">{current.patientId}</dd>

          <dt>Name</dt>
          <dd>{hasValue(current.patientName) ? current.patientName : 'Not recorded'}</dd>

          <dt>Age</dt>
          <dd>{hasValue(current.age) ? `${current.age} years` : 'Not recorded'}</dd>

          <dt>Chief complaint</dt>
          <dd>{hasValue(current.complaint) ? current.complaint : 'Not recorded'}</dd>

          <dt>Time of reading</dt>
          <dd className="tabular">{formatDateTime(current.readingTime)}</dd>
        </dl>

        <div>
          <p className="form-label">What changed</p>
          {current.changes && current.changes.length > 0 ? (
            <ul className="warning-list">
              {current.changes.map((line, idx) => (
                <li key={idx} className="warning-list-item new">
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-small text-muted">
              Suggested priority increased to High priority. Readings need staff review.
            </p>
          )}
        </div>

        <div className="comparison-grid">
          <div className="comparison-col">
            <div className="comparison-col-label">Previous priority</div>
            <PriorityBadge level={current.previousPriority} />
          </div>
          <div className="comparison-col">
            <div className="comparison-col-label">New suggested priority</div>
            <PriorityBadge level={current.newPriority} />
          </div>
        </div>

        {current.staffOverridePriority && (
          <div className="notice notice-info">
            Staff priority is currently{' '}
            <strong>{getPriorityLabel(current.staffOverridePriority)}</strong>; new readings suggest{' '}
            <strong>{getPriorityLabel(current.newPriority)}</strong>. Staff decision was not changed.
          </div>
        )}
      </div>
    </Modal>
  )
}
