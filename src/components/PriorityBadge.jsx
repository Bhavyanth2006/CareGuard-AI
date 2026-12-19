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
    return <span className="review-status reviewed">Reassessment needed</span>
  }

  if (patient?.staffReviewStatus === 'Staff Override Applied') {
    return <span className="review-status reviewed">Overridden</span>
  }

  if (patient?.staffReviewStatus === 'Staff Reviewed') {
    return <span className="review-status reviewed">Reviewed</span>
  }

  return <span className="review-status">Awaiting review</span>
}

export default PriorityBadge
