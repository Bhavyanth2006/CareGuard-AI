import React from 'react'
import { Link } from 'react-router-dom'
import { PriorityBadge, WarningStatusText } from './PriorityBadge'
import { displayValue, getDisplayPriorityBucket, hasValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'

export default function PatientTable({ patients, emptyMessage = 'No patients match the selected filters.' }) {
  if (!patients || patients.length === 0) {
    return <div className="empty-state">{emptyMessage}</div>
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Patient ID</th>
            <th scope="col">Age</th>
            <th scope="col">Sex</th>
            <th scope="col">Chief Complaint</th>
            <th scope="col">Suggested Priority</th>
            <th scope="col">Warning Status</th>
            <th scope="col">Arrival Time</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {patients.map((patient) => {
            const bucket = getDisplayPriorityBucket(patient)
            const hasOverride = Boolean(patient.staffOverride)
            return (
              <tr key={patient.id}>
                <td className="mono" style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#23415B' }}>
                  {patient.id}
                </td>
                <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                  {hasValue(patient.age) ? patient.age : <span className="text-missing">UNKNOWN</span>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {hasValue(patient.sex) ? patient.sex : <span className="text-missing">UNKNOWN</span>}
                </td>
                <td className="complaint-cell">
                  {hasValue(patient.complaint) ? patient.complaint : <span className="text-missing">NOT AVAILABLE</span>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <div>
                    <PriorityBadge level={bucket} />
                  </div>
                  {hasOverride && (
                    <div style={{ fontSize: 11, color: '#707B85', marginTop: 2 }}>
                      Staff decision recorded
                    </div>
                  )}
                  {!hasOverride && patient.evaluationSource === 'pending_backend' && (
                    <div style={{ fontSize: 11, color: '#A56A1D', marginTop: 2 }}>
                      Pending backend
                    </div>
                  )}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <WarningStatusText patient={patient} />
                </td>
                <td className="tabular" style={{ whiteSpace: 'nowrap', color: '#707B85', fontSize: 12 }}>
                  {formatDateTime(patient.registeredAt)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <Link to={`/patients/${patient.id}`} className="link-btn">
                    View Details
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
