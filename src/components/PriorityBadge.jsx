import React from 'react'
import { normalizeBackendPriority } from '../services/api'
import { getPriorityLabel } from '../utils/patientData'

export function PriorityBadge({ level, labelOverride = null }) {
  const bucket = normalizeBackendPriority(level)
  const text = labelOverride || getPriorityLabel(bucket)

  return (
    <span className={`priority-label priority-${bucket}`}>
      <span className="priority-dot" aria-hidden="true" />
      <span>{text}</span>
    </span>
  )
}

export function WarningStatusText({ patient }) {
  const newWarnings = patient?.backendEvaluation?.newWarnings?.length || 0
  const continuingWarnings = patient?.backendEvaluation?.continuingWarnings?.length || 0
  const missingCount = patient?.missingVitals?.length || 0

  if (newWarnings > 0) {
    return (
      <span className="warning-text-critical">
        {newWarnings} new warning{newWarnings > 1 ? 's' : ''}
      </span>
    )
  }

  if (patient?.needsReassessment) {
    return <span className="warning-text">Reassessment needed</span>
  }

  if (continuingWarnings > 0) {
    return (
      <span className="warning-text">
        {continuingWarnings} active warning{continuingWarnings > 1 ? 's' : ''}
      </span>
    )
  }

  if (missingCount > 0) {
    return <span className="warning-text">{missingCount} missing vital{missingCount > 1 ? 's' : ''}</span>
  }

  return <span className="warning-text-none">No active alerts</span>
}

export default PriorityBadge
