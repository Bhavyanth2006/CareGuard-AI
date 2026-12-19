import React from 'react'
import { normalizeBackendPriority } from '../services/api'
import { getPriorityLabel } from '../utils/patientData'

export function PriorityBadge({ level, labelOverride = null }) {
  const bucket = normalizeBackendPriority(level)
  const text = labelOverride || getPriorityLabel(bucket)

  return <span className={`priority-label priority-${bucket}`}>{text}</span>
}

export function ReviewStatusText({ patient }) {
  if (patient?.needsReassessment) {
    return <span className="warning-text">Reassessment needed</span>
  }

  if (patient?.staffReviewStatus === 'Staff Override Applied') {
    return <span style={{ fontSize: 12, color: '#263B4A', fontWeight: 500 }}>Override applied</span>
  }

  if (patient?.staffReviewStatus === 'Staff Reviewed') {
    return <span style={{ fontSize: 12, color: '#347653', fontWeight: 500 }}>Reviewed</span>
  }

  return <span style={{ fontSize: 12, color: '#697580' }}>Awaiting review</span>
}

export default PriorityBadge
