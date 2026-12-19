import React from 'react'
import { Link } from 'react-router-dom'
import { PriorityBadge, ReviewStatusText } from './PriorityBadge'
import { getDisplayPriorityBucket, hasValue } from '../utils/patientData'
import { formatDateTime, formatRelativeTime } from '../utils/formatters'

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
            <th scope="col">Chief complaint</th>
            <th scope="col">Arrival time</th>
            <th scope="col">Current priority</th>
            <th scope="col">Last monitored</th>
            <th scope="col">Review status</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {patients.map((patient) => {
            const bucket = getDisplayPriorityBucket(patient)
            const lastMonitored =
              Array.isArray(patient.monitoringHistory) && patient.monitoringHistory.length > 0
                ? formatRelativeTime(patient.monitoringHistory[0].timestamp)
                : formatRelativeTime(patient.lastUpdated)

            return (
              <tr key={patient.id}>
                <td className="mono" style={{ whiteSpace: 'nowrap', fontWeight: 600, color: '#263B4A' }}>
                  {patient.id}
                </td>
                <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                  {hasValue(patient.age) ? patient.age : <span className="text-missing">UNKNOWN</span>}
                </td>
                <td className="complaint-cell">
                  {hasValue(patient.complaint) ? patient.complaint : <span className="text-missing">Unavailable</span>}
                </td>
                <td className="tabular" style={{ whiteSpace: 'nowrap', color: '#697580', fontSize: 12 }}>
                  {formatDateTime(patient.registeredAt)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <PriorityBadge level={bucket} />
                </td>
                <td className="tabular" style={{ whiteSpace: 'nowrap', color: '#697580', fontSize: 12 }}>
                  {lastMonitored}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <ReviewStatusText patient={patient} />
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
