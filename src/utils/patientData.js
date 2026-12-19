/**
 * Pure data formatting & normalization helpers.
 * IMPORTANT: Contains NO clinical thresholds or priority calculation rules.
 * All clinical urgency and warning evaluations come from the backend API.
 */

import { normalizeBackendPriority } from '../services/api'

export const PRIORITY_LABELS = {
  high: 'High Priority',
  medium: 'Medium Priority',
  low: 'Low Priority',
  insufficient: 'Insufficient Data',
}

export const ACVPU_OPTIONS = [
  { value: '', label: 'UNKNOWN / Not recorded' },
  { value: 'A', label: 'A — Alert' },
  { value: 'C', label: 'C — New Confusion' },
  { value: 'V', label: 'V — Voice' },
  { value: 'P', label: 'P — Pain' },
  { value: 'U', label: 'U — Unresponsive' },
]

export function hasValue(val) {
  if (val === null || val === undefined) return false
  if (typeof val === 'number') return !Number.isNaN(val)
  const s = String(val).trim()
  return s !== '' && s.toUpperCase() !== 'UNKNOWN' && s.toUpperCase() !== 'NOT AVAILABLE' && s.toUpperCase() !== 'NOT RECORDED'
}

export function displayValue(val, unit = '', fallback = 'UNKNOWN') {
  if (!hasValue(val)) return fallback
  return unit ? `${val} ${unit}` : String(val)
}

export function extractSystolicBp(bp) {
  if (!hasValue(bp)) return ''
  const str = String(bp).trim()
  const match = str.match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/)
  if (match) return Number(match[1])
  const num = Number(str)
  return !Number.isNaN(num) && num > 0 ? num : ''
}

/**
 * Normalize legacy patient record fields into the EHR vital sign schema
 * without inventing missing measurements or calculating priorities.
 */
export function normalizePatientRecord(p) {
  const v = p.vitals || {}
  const normalizedVitals = {
    respiratoryRate: hasValue(v.respiratoryRate) ? v.respiratoryRate : '',
    spo2: hasValue(v.spo2) ? v.spo2 : hasValue(v.oxygenSaturation) ? v.oxygenSaturation : '',
    systolicBp: hasValue(v.systolicBp) ? v.systolicBp : extractSystolicBp(v.bloodPressure),
    bloodPressure: hasValue(v.bloodPressure) ? v.bloodPressure : '',
    pulse: hasValue(v.pulse) ? v.pulse : hasValue(v.heartRate) ? v.heartRate : '',
    acvpu: hasValue(v.acvpu) ? String(v.acvpu).toUpperCase() : '',
    temperature: hasValue(v.temperature) ? v.temperature : '',
  }

  const rawPriority =
    p.backendEvaluation?.suggestedPriority ||
    p.backendEvaluation?.priority ||
    p.backendEvaluation?.suggested_priority ||
    p.suggestedPriority ||
    ''

  const bucketPriority = normalizeBackendPriority(rawPriority)

  const sex = hasValue(p.sex) ? p.sex : hasValue(p.gender) ? p.gender : ''

  return {
    ...p,
    sex,
    gender: sex,
    vitals: normalizedVitals,
    suggestedPriorityBucket: bucketPriority,
    evaluationSource: p.evaluationSource || (p.backendEvaluation ? 'backend' : 'local_fixture'),
    monitoringHistory: Array.isArray(p.monitoringHistory) ? p.monitoringHistory : [],
  }
}

export function getDisplayPriorityBucket(patient) {
  if (!patient) return 'insufficient'
  if (patient.staffOverride?.priority) {
    return normalizeBackendPriority(patient.staffOverride.priority)
  }
  if (patient.backendEvaluation) {
    const raw =
      patient.backendEvaluation.suggestedPriority ??
      patient.backendEvaluation.priority ??
      patient.backendEvaluation.suggested_priority
    return normalizeBackendPriority(raw)
  }
  if (patient.suggestedPriority) {
    return normalizeBackendPriority(patient.suggestedPriority)
  }
  return 'insufficient'
}

export function getMissingVitalNames(vitals = {}) {
  const missing = []
  if (!hasValue(vitals.respiratoryRate)) missing.push('Respiratory Rate')
  if (!hasValue(vitals.spo2)) missing.push('SpO2')
  if (!hasValue(vitals.systolicBp)) missing.push('Systolic Blood Pressure')
  if (!hasValue(vitals.pulse)) missing.push('Pulse')
  if (!hasValue(vitals.acvpu)) missing.push('ACVPU')
  if (!hasValue(vitals.temperature)) missing.push('Temperature')
  return missing
}

export function getPriorityLabel(bucket) {
  return PRIORITY_LABELS[bucket] || PRIORITY_LABELS.insufficient
}

export function getPriorityRank(bucket) {
  if (bucket === 'high') return 1
  if (bucket === 'medium') return 2
  if (bucket === 'low') return 3
  return 4
}
