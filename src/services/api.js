/**
 * Centralized API service for CareGuard AI.
 *
 * IMPORTANT INTEGRATION NOTICE:
 * No backend source code, OpenAPI specification, or JSON schema is present in
 * this frontend repository. Do NOT assume the payload/response keys below are
 * final. Once the backend developer provides the exact FastAPI/REST contract,
 * align buildTriagePayload / buildMonitoringPayload / normalizeEvaluationResponse
 * in this single file — UI components should remain untouched.
 *
 * React NEVER independently calculates clinical priority or fabricates
 * evaluation results when the backend is unavailable.
 */

const RAW_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
export const API_BASE_URL = String(RAW_BASE_URL).replace(/\/+$/, '')

export const API_ENDPOINTS = {
  triageEvaluate: '/api/triage/evaluate',
  monitoringEvaluate: '/api/monitoring/evaluate',
  // Pending backend endpoint — Gemini summaries must be served by the backend,
  // never called directly from the frontend with API keys.
  aiExplanation: null,
}

const DEFAULT_TIMEOUT_MS = 10000

export function getApiConfig() {
  return {
    baseUrl: API_BASE_URL,
    triageUrl: `${API_BASE_URL}${API_ENDPOINTS.triageEvaluate}`,
    monitoringUrl: `${API_BASE_URL}${API_ENDPOINTS.monitoringEvaluate}`,
    aiExplanationAvailable: Boolean(API_ENDPOINTS.aiExplanation),
  }
}

async function postJson(path, body, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const url = `${API_BASE_URL}${path}`
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    let data = null
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      data = await response.json()
    } else {
      const text = await response.text()
      data = text ? { message: text } : null
    }

    if (!response.ok) {
      const detail =
        data?.detail || data?.message || data?.error || `HTTP ${response.status} ${response.statusText}`
      const err = new Error(`Backend request failed (${response.status}): ${detail}`)
      err.status = response.status
      err.url = url
      err.data = data
      throw err
    }

    if (data === null || typeof data !== 'object') {
      const err = new Error('Backend returned an empty or unexpected response format.')
      err.url = url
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

/**
 * Normalize a backend priority string strictly for display bucketing.
 * Does NOT compute clinical priority — only maps returned backend labels.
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
  if (val.includes('insufficient') || val.includes('unknown') || val.includes('unassessed')) {
    return 'insufficient'
  }
  return 'insufficient'
}

/**
 * TODO: Pending backend schema confirmation for POST /api/triage/evaluate.
 * Sends patient intake and vital signs using explicit fields from the brief.
 * Update key names here ONLY when the backend schema is shared.
 */
export async function evaluateTriage(payload) {
  return postJson(API_ENDPOINTS.triageEvaluate, payload)
}

/**
 * TODO: Pending backend schema confirmation for POST /api/monitoring/evaluate.
 * Sends updated vital signs and previous evaluation context for reassessment.
 * Update key names here ONLY when the backend schema is shared.
 */
export async function evaluateMonitoring(payload) {
  return postJson(API_ENDPOINTS.monitoringEvaluate, payload)
}

/**
 * Pending integration point for Gemini-generated clinical summary via backend.
 * Frontend must NEVER call Gemini directly or contain API credentials.
 */
export async function fetchAiExplanation() {
  return {
    available: false,
    status: 'pending_backend_api',
    message:
      'Backend AI summary endpoint is not yet configured. Connect a backend Gemini endpoint in src/services/api.js to enable this section.',
  }
}
