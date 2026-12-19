import React from 'react'
import { displayValue, hasValue } from '../utils/patientData'

const VITAL_ROWS = [
  { key: 'respiratoryRate', label: 'Respiratory Rate', unit: 'breaths/min' },
  { key: 'spo2', label: 'SpO2', unit: '%' },
  { key: 'systolicBp', label: 'Systolic Blood Pressure', unit: 'mmHg' },
  { key: 'pulse', label: 'Pulse', unit: 'bpm' },
  { key: 'acvpu', label: 'ACVPU', unit: '' },
  { key: 'temperature', label: 'Temperature', unit: '°C' },
]

export default function VitalSigns({ vitals = {} }) {
  return (
    <div className="table-wrap">
      <table className="vitals-table">
        <thead>
          <tr>
            <th scope="col">Parameter</th>
            <th scope="col">Latest Value</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {VITAL_ROWS.map(({ key, label, unit }) => {
            const val = vitals[key]
            const recorded = hasValue(val)
            return (
              <tr key={key}>
                <td>{label}</td>
                <td className="vitals-value">
                  {recorded ? (
                    displayValue(val, unit, 'Not recorded')
                  ) : (
                    <span className="text-missing">Not recorded</span>
                  )}
                </td>
                <td className={recorded ? 'vital-status-recorded' : 'vital-status-missing'}>
                  {recorded ? 'Recorded' : 'Not recorded — do not assume normal'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
