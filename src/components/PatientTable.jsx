import React from 'react'
import { Link } from 'react-router-dom'
import { PriorityBadge, ReviewStatusText } from './PriorityBadge'
import { getDisplayPriorityBucket, hasValue } from '../utils/patientData'
import { formatRelativeTime } from '../utils/formatters'

export default function PatientTable({ patients, emptyMessage = 'No patients match the selected filters.' }) {
  if (!patients || patients.length === 0) {
    return <div className="empty-state">{emptyMessage}</div>
  }

  return (
    <div className="table-wrap">
      <table className="data-table queue-table">
        <thead>
          <tr>
            <th scope="col">Priority</th>
            <th scope="col">Patient ID</th>
            <th scope="col">Name</th>
            <th scope="col">Age</th>
            <th scope="col">Chief complaint</th>
            <th scope="col">Waiting</th>
            <th scope="col">Review status</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {patients.map((patient) => {
            const bucket = getDisplayPriorityBucket(patient)
            const isOverridden = patient.staffReviewStatus === 'Staff Override Applied'
            const reasonText =
              patient.backendEvaluation?.explanation ||
              patient.suggestionExplanation ||
              'Not recorded'

            return (
              <tr key={patient.id} className={`row-priority-${bucket}`}>
                <td className="cell-nowrap">
                  <PriorityBadge level={bucket} />
                  {isOverridden && <span className="overridden-tag">Overridden</span>}
                </td>
                <td className="mono cell-nowrap patient-id-tag">
                  {patient.id}
                </td>
                <td className="cell-nowrap">
                  <Link
                    to={`/patients/${patient.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link-btn"
                    title="Open all patient information in a new tab"
                  >
                    {hasValue(patient.name) ? patient.name : 'Not recorded'}
                  </Link>
                </td>
                <td className="tabular cell-nowrap">
                  {hasValue(patient.age) ? patient.age : <span className="text-missing">Not recorded</span>}
                </td>
                <td className="complaint-cell">
                  <div className="complaint-title" title={hasValue(patient.complaint) ? patient.complaint : ''}>
                    {hasValue(patient.complaint) ? patient.complaint : <span className="text-missing">Not recorded</span>}
                  </div>
                  <div className="complaint-reason" title={reasonText}>
                    {reasonText}
                  </div>
                </td>
                <td className="tabular cell-nowrap text-muted">
                  {formatRelativeTime(patient.registeredAt)}
                </td>
                <td className="cell-nowrap">
                  <ReviewStatusText patient={patient} />
                </td>
                <td className="cell-nowrap">
                  <Link to={`/patients/${patient.id}`} className="link-btn">
                    View details
                  </Link>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
