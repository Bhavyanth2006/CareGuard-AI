/**
 * Centralized API service layer connecting CareGuard AI React UI to the FastAPI backend.
 *
 * Uses VITE_API_BASE_URL (default: http://127.0.0.1:8000).
 * React NEVER independently calculates clinical priority, invents missing vital
 * values, or overrides backend deterministic evaluations.
 */

const RAW_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
export const API_BASE_URL = String(RAW_BASE_URL).replace(/\/+$/, '')

export const API_ENDPOINTS = {
  health: '/health',
  patients: '/api/patients',
  patientDetail: (patientId) => `/api/patients/${encodeURIComponent(patientId)}`,
  patientReadings: (patientId) => `/api/patients/${encodeURIComponent(patientId)}/readings`,
  patientEvaluations: (patientId) => `/api/patients/${encodeURIComponent(patientId)}/evaluations`,
  patientExplain: (patientId) => `/api/patients/${encodeURIComponent(patientId)}/explain`,
  triageEvaluate: '/api/triage/evaluate',
  monitoringEvaluate: '/api/monitoring/evaluate',
  aiExplanation: '/api/patients/{patient_id}/explain',
}

const DEFAULT_TIMEOUT_MS = 10000

export function getApiConfig() {
  return {
    baseUrl: API_BASE_URL,
    healthUrl: `${API_BASE_URL}${API_ENDPOINTS.health}`,
    patientsUrl: `${API_BASE_URL}${API_ENDPOINTS.patients}`,
    triageUrl: `${API_BASE_URL}${API_ENDPOINTS.triageEvaluate}`,
    monitoringUrl: `${API_BASE_URL}${API_ENDPOINTS.monitoringEvaluate}`,
    aiExplanationAvailable: true,
  }
}

function buildQueryString(params = {}) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value))
    }
  })
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

function formatValidationDetails(detail) {
  if (typeof detail === 'string') return detail
  if (!Array.isArray(detail)) return null
  const parts = detail
    .map((item) => {
      if (typeof item === 'string') return item
      if (!item || typeof item !== 'object') return null
      const loc = Array.isArray(item.loc)
        ? item.loc.filter((seg) => seg !== 'body').join('.')
        : ''
      const msg = item.msg || 'Invalid value'
      return loc ? `${loc}: ${msg}` : msg
    })
    .filter(Boolean)
  return parts.length > 0 ? parts.join('; ') : null
}

function extractErrorMessage(data, response) {
  if (data && typeof data === 'object') {
    if (typeof data.error?.message === 'string' && data.error.message.trim()) {
      return data.error.message.trim()
    }
    const validationMsg = formatValidationDetails(data.detail)
    if (validationMsg) return validationMsg
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim()
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim()
    }
  }
  return `HTTP ${response.status} ${response.statusText || 'Request failed'}`.trim()
}

async function requestJson(
  method,
  path,
  body = undefined,
  { timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const url = `${API_BASE_URL}${path}`
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  try {
    const headers = { Accept: 'application/json' }
    const init = { method, headers, signal: controller.signal }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }

    const response = await fetch(url, init)
    const contentType = response.headers.get('content-type') || ''
    let data = null

    if (response.status !== 204) {
      const rawText = await response.text()
      if (rawText) {
        if (contentType.includes('application/json')) {
          data = JSON.parse(rawText)
        } else {
          data = { message: rawText }
        }
      }
    }

    if (!response.ok) {
      const message = extractErrorMessage(data, response)
      const err = new Error(`Backend request failed (${response.status}): ${message}`)
      err.status = response.status
      err.code = data?.error?.code || null
      err.url = url
      err.data = data
      throw err
    }

    return data
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(
        `Request to ${url} timed out after ${Math.round(timeoutMs / 1000)} seconds.`
      )
      timeoutErr.code = 'TIMEOUT'
      timeoutErr.url = url
      throw timeoutErr
    }
    if (err instanceof TypeError) {
      const networkErr = new Error(
        `Cannot reach backend API at ${url}. Confirm the server is running and CORS allows this origin.`
      )
      networkErr.code = 'NETWORK_ERROR'
      networkErr.url = url
      throw networkErr
    }
    throw err
  } finally {
    window.clearTimeout(timer)
  }
}

export async function getJson(path, params, options) {
  return requestJson('GET', `${path}${buildQueryString(params)}`, undefined, options)
}

export async function postJson(path, body, options) {
  return requestJson('POST', path, body, options)
}

export async function patchJson(path, body, options) {
  return requestJson('PATCH', path, body, options)
}

/**
 * Normalize a backend priority string strictly for existing UI display bucketing.
 * Does NOT compute clinical priority.
 */
export function normalizeBackendPriority(raw) {
  if (!raw) return 'insufficient'
  const val = String(raw).trim().toLowerCase()
  if (val.includes('high') || val.includes('critical') || val.includes('immediate') || val === 'p1') {
    return 'high'
  }
  if (val.includes('medium') || val.includes('moderate') || val.includes('prompt') || val === 'p2') {
    return 'medium'
  }
  if (val.includes('low') || val.includes('routine') || val.includes('standard') || val === 'p3') {
    return 'low'
  }
  if (val.includes('insufficient') || val.includes('unknown') || val.includes('unassessed') || val.includes('unevaluated')) {
    return 'insufficient'
  }
  return 'insufficient'
}

/**
 * Preserve explicit unevaluated state when no backend priority exists.
 * Never maps null/empty to 'low'.
 */
export function normalizePriorityOrUnevaluated(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return 'unevaluated'
  }
  return normalizeBackendPriority(raw)
}

export function normalizeEvaluationResponse(raw) {
  if (!raw || typeof raw !== 'object') return null

  const priorityIndicator = raw.priority_indicator ?? null
  const triggeredWarnings = Array.isArray(raw.triggered_warnings)
    ? raw.triggered_warnings
    : []
  const missingInformation = Array.isArray(raw.missing_information)
    ? raw.missing_information
    : []

  return {
    raw,
    priorityIndicator,
    suggestedPriority: priorityIndicator,
    priorityBucket: normalizePriorityOrUnevaluated(priorityIndicator),
    triggeredWarnings,
    warnings: triggeredWarnings,
    parameterStatuses:
      raw.parameter_statuses && typeof raw.parameter_statuses === 'object'
        ? { ...raw.parameter_statuses }
        : {},
    explanation: raw.explanation ?? null,
    missingInformation,
    missingFields: missingInformation,
    evaluationTimestamp: raw.evaluation_timestamp ?? null,
    evaluatedAt: raw.evaluation_timestamp ?? null,
    disclaimer: raw.disclaimer ?? null,
  }
}

export function normalizeMonitoringResponse(raw) {
  if (!raw || typeof raw !== 'object') return null

  const latestEvaluation = normalizeEvaluationResponse(raw.latest_evaluation)
  const changeSummary =
    raw.change_summary && typeof raw.change_summary === 'object' ? raw.change_summary : null

  return {
    raw,
    snapshotRecordedAt: raw.snapshot_recorded_at ?? raw.recorded_at ?? null,
    latestEvaluation,
    changeSummary,
    hasPreviousEvaluation: Boolean(changeSummary?.has_previous_evaluation),
    previousPriority: changeSummary?.previous_priority ?? null,
    currentPriority: changeSummary?.current_priority ?? latestEvaluation?.priorityIndicator ?? null,
    priorityChanged: Boolean(changeSummary?.priority_changed),
    newWarnings: Array.isArray(changeSummary?.newly_triggered_warnings)
      ? changeSummary.newly_triggered_warnings
      : [],
    continuingWarnings: Array.isArray(changeSummary?.remaining_active_warnings)
      ? changeSummary.remaining_active_warnings
      : [],
    resolvedWarnings: Array.isArray(changeSummary?.warnings_no_longer_triggered)
      ? changeSummary.warnings_no_longer_triggered
      : [],
    summary: changeSummary?.summary ?? null,
    disclaimer: raw.disclaimer ?? latestEvaluation?.disclaimer ?? null,
  }
}

/**
 * 1. GET /health
 */
export async function checkHealth(options) {
  return getJson(API_ENDPOINTS.health, undefined, options)
}

/**
 * 2. GET /api/patients
 */
export async function listPatients(
  { priority, search, sort_by, order, limit, offset } = {},
  options
) {
  return getJson(
    API_ENDPOINTS.patients,
    { priority, search, sort_by, order, limit, offset },
    options
  )
}

/**
 * 3. POST /api/patients
 */
export async function createPatient(payload, options) {
  return postJson(API_ENDPOINTS.patients, payload, options)
}

/**
 * 4. GET /api/patients/{patient_id}
 */
export async function getPatient(patientId, options) {
  return getJson(API_ENDPOINTS.patientDetail(patientId), undefined, options)
}

/**
 * 5. PATCH /api/patients/{patient_id}
 */
export async function updatePatient(patientId, updates, options) {
  return patchJson(API_ENDPOINTS.patientDetail(patientId), updates, options)
}

/**
 * 6. POST /api/patients/{patient_id}/readings
 */
export async function submitPatientReading(patientId, snapshot, options) {
  return postJson(API_ENDPOINTS.patientReadings(patientId), snapshot, options)
}

/**
 * 7. GET /api/patients/{patient_id}/readings
 */
export async function getPatientReadings(patientId, { limit, offset } = {}, options) {
  return getJson(API_ENDPOINTS.patientReadings(patientId), { limit, offset }, options)
}

/**
 * 8. GET /api/patients/{patient_id}/evaluations
 */
export async function getPatientEvaluations(patientId, { limit, offset } = {}, options) {
  return getJson(API_ENDPOINTS.patientEvaluations(patientId), { limit, offset }, options)
}

/**
 * 9. POST /api/triage/evaluate
 * Expects flat PatientTriageInput fields.
 */
export async function evaluateTriage(payload, options) {
  return postJson(API_ENDPOINTS.triageEvaluate, payload, options)
}

/**
 * 10. POST /api/monitoring/evaluate
 * Expects { patient_context, current_snapshot, previous_evaluation? }.
 */
export async function evaluateMonitoring(payload, options) {
  return postJson(API_ENDPOINTS.monitoringEvaluate, payload, options)
}

/**
 * 11. POST /api/patients/{patient_id}/explain
 */
export async function explainPatientEvaluation(patientId, options) {
  return postJson(API_ENDPOINTS.patientExplain(patientId), undefined, options)
}

/**
 * Backward-compatible helper used by PatientDetails.jsx.
 * Calls POST /api/patients/{patient_id}/explain and gracefully reports
 * unavailable/409 states without throwing unhandled promise rejections.
 */
export async function fetchAiExplanation({ patientId } = {}, options) {
  if (!patientId) {
    return {
      available: false,
      status: 'missing_patient_id',
      message: 'No patient ID supplied for explanation request.',
    }
  }
  try {
    const data = await explainPatientEvaluation(patientId, options)
    return {
      available: true,
      status: data?.explanation?.source || 'available',
      message: data?.explanation?.summary || '',
      data,
    }
  } catch (err) {
    return {
      available: false,
      status: err.code || (err.status ? `http_${err.status}` : 'error'),
      message: err.message,
      error: err,
    }
  }
}
