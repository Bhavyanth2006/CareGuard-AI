import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  generateDemoPatients,
  generateInitialAuditHistory,
} from '../data/mockPatients'
import {
  createPatient,
  listPatients,
  normalizeBackendPriority,
  normalizeMonitoringResponse,
  normalizePriorityOrUnevaluated,
  submitPatientReading,
} from '../services/api'
import {
  getDisplayPriorityBucket,
  getMissingVitalNames,
  getPriorityLabel,
  getPriorityRank,
  hasValue,
  normalizePatientRecord,
} from '../utils/patientData'
import {
  evaluateCriticalLimits,
} from '../utils/alertRules'
import {
  clearAllSmartTriageStorage,
  loadActiveStaff,
  loadAuditHistory,
  loadPatients,
  saveActiveStaff,
  saveAuditHistory,
  savePatients,
} from '../utils/storage'

const TriageContext = createContext(null)

/**
 * Safely extract common warning/explanation fields from an unconfirmed
 * backend evaluation JSON object without inventing missing values.
 */
function extractBackendEvaluation(raw) {
  if (!raw || typeof raw !== 'object') return null
  const rawPriority =
    raw.suggestedPriority ?? raw.suggested_priority ?? raw.priority ?? raw.triage_level ?? null
  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings
    : Array.isArray(raw.warning_indicators)
    ? raw.warning_indicators
    : []
  const newWarnings = Array.isArray(raw.newWarnings)
    ? raw.newWarnings
    : Array.isArray(raw.newly_triggered_warnings)
    ? raw.newly_triggered_warnings
    : Array.isArray(raw.new_warnings)
    ? raw.new_warnings
    : []
  const continuingWarnings = Array.isArray(raw.continuingWarnings)
    ? raw.continuingWarnings
    : Array.isArray(raw.continuing_warnings)
    ? raw.continuing_warnings
    : []
  const resolvedWarnings = Array.isArray(raw.resolvedWarnings)
    ? raw.resolvedWarnings
    : Array.isArray(raw.resolved_warnings)
    ? raw.resolved_warnings
    : []
  const missingFields = Array.isArray(raw.missingFields)
    ? raw.missingFields
    : Array.isArray(raw.missing_fields)
    ? raw.missing_fields
    : []

  return {
    raw,
    suggestedPriority: rawPriority,
    priorityBucket: normalizeBackendPriority(rawPriority),
    explanation: raw.explanation ?? raw.summary ?? raw.reason ?? null,
    warnings,
    newWarnings,
    continuingWarnings,
    resolvedWarnings,
    missingFields,
    priorityChanged: Boolean(raw.priorityChanged ?? raw.priority_changed ?? false),
    evaluatedAt: raw.timestamp ?? raw.evaluated_at ?? new Date().toISOString(),
  }
}

function mapAcvpuWordToCode(raw) {
  if (!hasValue(raw)) return ''
  const upper = String(raw).trim().toUpperCase()
  const map = {
    ALERT: 'A',
    CONFUSION: 'C',
    VOICE: 'V',
    PAIN: 'P',
    UNRESPONSIVE: 'U',
  }
  return map[upper] || upper
}

function mapVitalsFromBackend(rawVitals) {
  const v = rawVitals && typeof rawVitals === 'object' ? rawVitals : {}
  return {
    respiratoryRate: hasValue(v.respiratory_rate) ? Number(v.respiratory_rate) : '',
    spo2: hasValue(v.spo2) ? Number(v.spo2) : '',
    systolicBp: hasValue(v.systolic_bp) ? Number(v.systolic_bp) : '',
    bloodPressure: '',
    pulse: hasValue(v.pulse) ? Number(v.pulse) : '',
    acvpu: mapAcvpuWordToCode(v.acvpu),
    temperature: hasValue(v.temperature) ? Number(v.temperature) : '',
  }
}

function mapStoredEvalToUi(evalDoc) {
  if (!evalDoc || typeof evalDoc !== 'object') return null
  const rawPriority = evalDoc.suggested_priority ?? null
  const changes =
    evalDoc.monitoring_changes && typeof evalDoc.monitoring_changes === 'object'
      ? evalDoc.monitoring_changes
      : null
  const reasons = Array.isArray(evalDoc.evaluation_reasons) ? evalDoc.evaluation_reasons : []
  const warnings = Array.isArray(evalDoc.warning_indicators) ? evalDoc.warning_indicators : []
  return {
    raw: evalDoc,
    suggestedPriority: rawPriority,
    priorityBucket: normalizePriorityOrUnevaluated(rawPriority),
    explanation: reasons[0] || changes?.summary || null,
    warnings,
    newWarnings: Array.isArray(changes?.newly_triggered_warnings)
      ? changes.newly_triggered_warnings
      : [],
    continuingWarnings: Array.isArray(changes?.remaining_active_warnings)
      ? changes.remaining_active_warnings
      : [],
    resolvedWarnings: Array.isArray(changes?.warnings_no_longer_triggered)
      ? changes.warnings_no_longer_triggered
      : [],
    missingFields: [],
    priorityChanged: Boolean(changes?.priority_changed),
    changeSummary: changes,
    evaluatedAt: evalDoc.evaluated_at || null,
  }
}

function mapBackendPatientToUi(doc, existingLocal = null) {
  const latestEvalDoc = doc.latest_evaluation || null
  const mappedEval = mapStoredEvalToUi(latestEvalDoc)
  const rawVitalsSource =
    latestEvalDoc?.vital_snapshot && Object.keys(latestEvalDoc.vital_snapshot).length > 0
      ? latestEvalDoc.vital_snapshot
      : doc.initial_vitals
  const vitals = mapVitalsFromBackend(rawVitalsSource)
  const missingVitals = getMissingVitalNames(vitals)
  const hasEval = Boolean(mappedEval && mappedEval.suggestedPriority !== null)
  const syntheticName = doc.source_metadata?.full_name_synthetic

  return normalizePatientRecord({
    id: doc.patient_id,
    name: syntheticName || doc.patient_id,
    age: hasValue(doc.age) ? Number(doc.age) : '',
    sex: hasValue(doc.sex) ? doc.sex : '',
    complaint: hasValue(doc.chief_complaint) ? doc.chief_complaint : '',
    medicalHistory: hasValue(doc.medical_history) ? doc.medical_history : '',
    observations: '',
    vitals,
    registeredAt: doc.arrival_time || doc.created_at || new Date().toISOString(),
    lastUpdated:
      latestEvalDoc?.evaluated_at || doc.updated_at || doc.arrival_time || new Date().toISOString(),
    readingsHistory: existingLocal?.readingsHistory || [],
    monitoringHistory: existingLocal?.monitoringHistory || [],
    backendEvaluation: mappedEval,
    backendSuggestedPriority: hasEval ? mappedEval.suggestedPriority : null,
    evaluationSource: hasEval ? 'backend' : 'unevaluated',
    backendError: null,
    suggestedPriority: hasEval ? normalizeBackendPriority(mappedEval.suggestedPriority) : null,
    suggestionExplanation: hasEval
      ? mappedEval.explanation || 'Evaluated by CareGuard backend.'
      : 'Not yet evaluated by the backend. Submit vital readings to generate an evaluation.',
    suggestionFactors: [],
    missingVitals,
    missingFields: missingVitals,
    needsReassessment: Boolean(
      existingLocal?.needsReassessment || mappedEval?.priorityChanged
    ),
    reassessmentAlert: null,
    staffOverride: existingLocal?.staffOverride || null,
    staffReviewStatus: existingLocal?.staffReviewStatus || 'Awaiting Staff Review',
    lastAcknowledgedAlertSig: existingLocal?.lastAcknowledgedAlertSig || null,
    sourceMetadata: doc.source_metadata || {},
  })
}

export function TriageProvider({ children }) {
  const [patients, setPatients] = useState([])
  const [patientsLoading, setPatientsLoading] = useState(true)
  const [backendError, setBackendError] = useState(null)
  const [backendConnected, setBackendConnected] = useState(false)

  const [auditHistory, setAuditHistory] = useState(() => {
    const saved = loadAuditHistory()
    if (Array.isArray(saved)) return saved
    return []
  })

  const [activeStaff, setActiveStaff] = useState(() => loadActiveStaff())
  const [toasts, setToasts] = useState([])
  const [alerts, setAlerts] = useState([])
  const [alertModalOpen, setAlertModalOpen] = useState(false)
  const [muted, setMuted] = useState(false)
  const [nowTick, setNowTick] = useState(() => Date.now())

  const refreshPatients = useCallback(async () => {
    setPatientsLoading(true)
    setBackendError(null)
    try {
      const response = await listPatients({ limit: 200, offset: 0 })
      const items = Array.isArray(response?.items) ? response.items : []
      setPatients((prev) => {
        const localById = new Map(prev.map((p) => [p.id, p]))
        const savedLocal = loadPatients()
        if (Array.isArray(savedLocal)) {
          savedLocal.forEach((p) => {
            if (!localById.has(p.id)) localById.set(p.id, p)
          })
        }
        return items.map((doc) => mapBackendPatientToUi(doc, localById.get(doc.patient_id) || null))
      })
      setBackendConnected(true)
    } catch (err) {
      setBackendConnected(false)
      setBackendError(err.message)
    } finally {
      setPatientsLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshPatients()
  }, [refreshPatients])

  useEffect(() => {
    const hasSnoozed = alerts.some((a) => a.snoozedUntil && a.snoozedUntil > Date.now())
    if (!hasSnoozed) return
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [alerts])

  const playAlertBeep = useCallback(() => {
    if (muted) return
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const playTone = (freq, startOffset, duration) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.08, ctx.currentTime + startOffset)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + startOffset)
        osc.stop(ctx.currentTime + startOffset + duration)
      }
      playTone(660, 0, 0.14)
      playTone(880, 0.16, 0.18)
    } catch {
      // Ignore audio errors if browser blocks autoplay
    }
  }, [muted])

  const enqueueAlert = useCallback(
    (newAlert) => {
      setAlerts((prev) => {
        // Avoid duplicating an unacknowledged alert for the same patient with same signature;
        // if patient got worse again (different signature), replace/update and re-open.
        const existing = prev.find((a) => a.patientId === newAlert.patientId && !a.acknowledged)
        if (existing && existing.signature === newAlert.signature) {
          return prev
        }
        const filtered = prev.filter((a) => a.patientId !== newAlert.patientId)
        const next = [...filtered, newAlert].sort((a, b) => {
          const rankDiff = getPriorityRank(a.newPriority) - getPriorityRank(b.newPriority)
          if (rankDiff !== 0) return rankDiff
          const breachDiff = (b.changes?.length || 0) - (a.changes?.length || 0)
          if (breachDiff !== 0) return breachDiff
          return new Date(b.readingTime).getTime() - new Date(a.readingTime).getTime()
        })
        return next
      })
      setAlertModalOpen(true)
      playAlertBeep()
    },
    [playAlertBeep]
  )

  useEffect(() => {
    savePatients(patients)
  }, [patients])

  useEffect(() => {
    saveAuditHistory(auditHistory)
  }, [auditHistory])

  useEffect(() => {
    saveActiveStaff(activeStaff)
  }, [activeStaff])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, ...toast }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, toast.duration || 5000)
  }, [])

  const generateNextPatientId = useCallback(() => {
    const maxNum = patients.reduce((max, p) => {
      const m = String(p.id || '').match(/(\d+)$/)
      return m ? Math.max(max, Number(m[1])) : max
    }, 1000)
    return `PT-${maxNum + 1}`
  }, [patients])

  /**
   * Register a patient directly via POST /api/patients.
   * Uses the backend-returned patient_id and response as the single source of truth.
   */
  const registerPatient = useCallback(
    async (payload) => {
      const vitalsEntered = {
        respiratory_rate: hasValue(payload.respiratoryRate) ? Number(payload.respiratoryRate) : null,
        spo2: hasValue(payload.spo2) ? Number(payload.spo2) : null,
        systolic_bp: hasValue(payload.systolicBp) ? Number(payload.systolicBp) : null,
        pulse: hasValue(payload.pulse) ? Number(payload.pulse) : null,
        acvpu: hasValue(payload.acvpu) ? String(payload.acvpu).trim().toUpperCase() : null,
        temperature: hasValue(payload.temperature) ? Number(payload.temperature) : null,
      }
      const hasAnyVital = Object.values(vitalsEntered).some((v) => v !== null)

      const apiPayload = {
        age: hasValue(payload.age) ? Number(payload.age) : null,
        sex: hasValue(payload.sex) ? payload.sex : null,
        chief_complaint: payload.complaint.trim(),
        medical_history: hasValue(payload.medicalHistory) ? payload.medicalHistory.trim() : null,
        initial_vitals: hasAnyVital ? vitalsEntered : null,
      }

      try {
        const createdDoc = await createPatient(apiPayload)
        const created = mapBackendPatientToUi(createdDoc, null)
        setPatients((prev) => [created, ...prev.filter((p) => p.id !== created.id)])
        setBackendConnected(true)
        setBackendError(null)

        pushToast({
          type: 'success',
          title: `Patient ${created.id} registered`,
          message: created.suggestedPriority
            ? `Backend returned: ${getPriorityLabel(created.suggestedPriority)}.`
            : 'Saved as unevaluated (no vital readings supplied).',
        })

        return { patient: created, backendError: null }
      } catch (err) {
        pushToast({
          type: 'error',
          title: 'Registration failed',
          message: err.message,
          duration: 6000,
        })
        return {
          patient: {
            id: 'not-created',
            suggestedPriority: 'insufficient',
          },
          backendError: err.message,
        }
      }
    },
    [pushToast]
  )

  /**
   * Submit a new vital-sign snapshot to POST /api/patients/{patient_id}/readings.
   * Never silently carries forward previous vital readings for omitted fields.
   */
  const submitMonitoringReading = useCallback(
    async (patientId, newVitalsRaw, note = '') => {
      const target = patients.find((p) => p.id === patientId)
      if (!target) {
        throw new Error(`Patient ${patientId} not found.`)
      }

      const snapshotPayload = {}
      if (hasValue(newVitalsRaw.respiratoryRate)) {
        snapshotPayload.respiratory_rate = Number(newVitalsRaw.respiratoryRate)
      }
      if (hasValue(newVitalsRaw.spo2)) {
        snapshotPayload.spo2 = Number(newVitalsRaw.spo2)
      }
      if (hasValue(newVitalsRaw.systolicBp)) {
        snapshotPayload.systolic_bp = Number(newVitalsRaw.systolicBp)
      }
      if (hasValue(newVitalsRaw.pulse)) {
        snapshotPayload.pulse = Number(newVitalsRaw.pulse)
      }
      if (hasValue(newVitalsRaw.acvpu)) {
        snapshotPayload.acvpu = String(newVitalsRaw.acvpu).trim().toUpperCase()
      }
      if (hasValue(newVitalsRaw.temperature)) {
        snapshotPayload.temperature = Number(newVitalsRaw.temperature)
      }

      const rawResponse = await submitPatientReading(patientId, snapshotPayload)
      const normalized = normalizeMonitoringResponse(rawResponse)
      const latestEval = normalized.latestEvaluation
      const now = normalized.snapshotRecordedAt || latestEval?.evaluatedAt || new Date().toISOString()

      // Strictly reflect ONLY the readings submitted in this snapshot (missing stays '').
      const snapshotVitalsUi = {
        respiratoryRate: snapshotPayload.respiratory_rate ?? '',
        spo2: snapshotPayload.spo2 ?? '',
        systolicBp: snapshotPayload.systolic_bp ?? '',
        bloodPressure: '',
        pulse: snapshotPayload.pulse ?? '',
        acvpu: snapshotPayload.acvpu ?? '',
        temperature: snapshotPayload.temperature ?? '',
      }

      const displayBucket = normalizeBackendPriority(latestEval?.priorityIndicator)

      const evaluation = {
        raw: rawResponse,
        suggestedPriority: latestEval?.priorityIndicator ?? null,
        priorityBucket: displayBucket,
        explanation: latestEval?.explanation || normalized.summary || null,
        warnings: latestEval?.triggeredWarnings || [],
        newWarnings: normalized.newWarnings,
        continuingWarnings: normalized.continuingWarnings,
        resolvedWarnings: normalized.resolvedWarnings,
        missingFields: latestEval?.missingInformation || [],
        priorityChanged: normalized.priorityChanged,
        changeSummary: normalized.changeSummary,
        summary: normalized.summary,
        evaluatedAt: latestEval?.evaluatedAt || now,
        disclaimer: normalized.disclaimer,
      }

      const historyEntry = {
        id: `MON-${Date.now().toString().slice(-6)}`,
        timestamp: now,
        previousVitals: { ...target.vitals },
        latestVitals: snapshotVitalsUi,
        previousEvaluation: target.backendEvaluation || {
          priorityBucket: normalizePriorityOrUnevaluated(target.backendSuggestedPriority),
          suggestedPriority: target.backendSuggestedPriority ?? null,
          warnings: [],
        },
        currentEvaluation: evaluation,
        note: note.trim() || 'Backend monitoring reading submitted',
        source: 'backend',
      }

      setPatients((prev) =>
        prev.map((patient) => {
          if (patient.id !== patientId) return patient

          const hasOverride = Boolean(patient.staffOverride)
          const prevBucket = getDisplayPriorityBucket(patient)
          const escalatedToHigh = prevBucket !== 'high' && displayBucket === 'high'
          const breaches = evaluateCriticalLimits(patient.vitals, snapshotVitalsUi)
          const signature = `${displayBucket}|${breaches.map((b) => `${b.key}:${b.latest}`).join(',')}`

          if ((escalatedToHigh || breaches.length > 0) && patient.lastAcknowledgedAlertSig !== signature) {
            enqueueAlert({
              id: `ALT-${Date.now().toString().slice(-6)}-${patient.id}`,
              patientId: patient.id,
              patientName: patient.name,
              age: patient.age,
              complaint: patient.complaint,
              changes: breaches.map((b) => b.text),
              previousPriority: prevBucket,
              newPriority: displayBucket,
              staffOverridePriority: patient.staffOverride?.priority || null,
              readingTime: now,
              signature,
              acknowledged: false,
              snoozedUntil: null,
            })
          }

          // Preserve staffOverride; do NOT silently carry forward previous vital values.
          return normalizePatientRecord({
            ...patient,
            vitals: snapshotVitalsUi,
            lastUpdated: now,
            backendEvaluation: evaluation,
            backendSuggestedPriority: latestEval?.priorityIndicator ?? null,
            evaluationSource: 'backend',
            backendError: null,
            suggestedPriority: displayBucket,
            suggestionExplanation: evaluation.explanation || patient.suggestionExplanation,
            missingVitals: getMissingVitalNames(snapshotVitalsUi),
            needsReassessment:
              evaluation.priorityChanged ||
              evaluation.newWarnings.length > 0 ||
              hasOverride,
            monitoringHistory: [historyEntry, ...(patient.monitoringHistory || [])],
            readingsHistory: [
              ...(patient.readingsHistory || []),
              {
                timestamp: now,
                ...snapshotVitalsUi,
                note: note.trim() || 'Backend monitoring reading submitted',
              },
            ].slice(-20),
          })
        })
      )

      pushToast({
        type: evaluation.newWarnings.length > 0 ? 'warning' : 'success',
        title: `Monitoring updated: ${patientId}`,
        message: `Backend returned ${getPriorityLabel(displayBucket)}.`,
      })

      return { evaluation, historyEntry }
    },
    [patients, pushToast, enqueueAlert]
  )

  const applyStaffReview = useCallback(
    ({ patientId, selectedPriority, reason, staffMember }) => {
      const now = new Date().toISOString()
      const reviewer = (staffMember || activeStaff || 'Staff Member').trim()
      const trimmedReason = reason.trim()
      let updatedRecord = null
      let auditEntry = null

      setPatients((prev) =>
        prev.map((patient) => {
          if (patient.id !== patientId) return patient
          const prevBucket = normalizeBackendPriority(patient.suggestedPriority)
          const nextBucket = normalizeBackendPriority(selectedPriority)
          const isOverride = nextBucket !== prevBucket

          auditEntry = {
            id: `AUD-${Date.now().toString().slice(-6)}`,
            timestamp: now,
            patientId: patient.id,
            patientName: patient.name,
            previousSuggestedPriority: prevBucket,
            newStaffPriority: nextBucket,
            reason: trimmedReason,
            staffMember: reviewer,
            actionType: isOverride
              ? 'Staff Override Applied'
              : patient.needsReassessment
              ? 'Reassessment Reviewed'
              : 'Staff Review Confirmed',
          }

          updatedRecord = {
            ...patient,
            lastUpdated: now,
            staffOverride: {
              priority: nextBucket,
              reason: trimmedReason,
              staffMember: reviewer,
              timestamp: now,
              previousSuggestedPriority: prevBucket,
            },
            staffReviewStatus: isOverride ? 'Staff Override Applied' : 'Staff Reviewed',
            needsReassessment: false,
          }
          return updatedRecord
        })
      )

      if (auditEntry) {
        setAuditHistory((prev) => [auditEntry, ...prev])
      }

      if (updatedRecord) {
        pushToast({
          type: 'success',
          title: `Staff decision saved (${patientId})`,
          message: `Recorded ${getPriorityLabel(updatedRecord.staffOverride.priority)} in Audit History.`,
        })
      }

      return updatedRecord
    },
    [activeStaff, pushToast]
  )

  const acknowledgeAlert = useCallback(
    (alertId) => {
      const target = alerts.find((a) => a.id === alertId)
      if (!target) return
      const now = new Date().toISOString()
      const reviewer = (activeStaff || 'Staff Member').trim()

      setAlerts((prev) => prev.filter((a) => a.id !== alertId))
      setPatients((prev) =>
        prev.map((p) =>
          p.id === target.patientId
            ? { ...p, lastAcknowledgedAlertSig: target.signature }
            : p
        )
      )

      const auditEntry = {
        id: `AUD-${Date.now().toString().slice(-6)}`,
        timestamp: now,
        patientId: target.patientId,
        patientName: target.patientName,
        previousSuggestedPriority: target.previousPriority,
        newStaffPriority: target.staffOverridePriority || target.newPriority,
        reason: `Urgent reading alert acknowledged (${target.changes?.join('; ') || 'Priority escalated to High'})`,
        staffMember: reviewer,
        actionType: 'Alert Acknowledged',
      }
      setAuditHistory((prev) => [auditEntry, ...prev])
      pushToast({
        type: 'info',
        title: `Alert acknowledged (${target.patientId})`,
        message: `Recorded by ${reviewer} in Audit history.`,
      })
    },
    [alerts, activeStaff, pushToast]
  )

  const snoozeAlert = useCallback((alertId) => {
    const until = Date.now() + 5 * 60 * 1000
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, snoozedUntil: until } : a))
    )
    pushToast({
      type: 'info',
      title: 'Alert snoozed for 5 minutes',
      message: 'The alert remains in the header queue until acknowledged.',
    })
  }, [pushToast])

  const simulateEmergency = useCallback(() => {
    const candidates = patients.filter(
      (p) => getDisplayPriorityBucket(p) !== 'high' && !alerts.some((a) => a.patientId === p.id)
    )
    const pool = candidates.length > 0 ? candidates : patients
    if (pool.length === 0) return

    const target = pool[Math.floor(Math.random() * pool.length)]
    const now = new Date().toISOString()
    const prevVitals = { ...target.vitals }
    const nextVitals = {
      ...target.vitals,
      spo2: 87,
      pulse: 136,
      systolicBp: 86,
      temperature: hasValue(target.vitals.temperature) ? target.vitals.temperature : 37.1,
    }

    const breaches = evaluateCriticalLimits(prevVitals, nextVitals)
    const prevBucket = getDisplayPriorityBucket(target)
    const signature = `high|${breaches.map((b) => `${b.key}:${b.latest}`).join(',')}`

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== target.id) return p
        return normalizePatientRecord({
          ...p,
          vitals: nextVitals,
          lastUpdated: now,
          suggestedPriority: 'high',
          suggestionExplanation: 'Simulated critical reading change — readings need staff review.',
          needsReassessment: true,
          readingsHistory: [
            ...(p.readingsHistory || []),
            { timestamp: now, ...nextVitals, note: 'Simulated emergency reading' },
          ].slice(-20),
        })
      })
    )

    enqueueAlert({
      id: `ALT-${Date.now().toString().slice(-6)}-${target.id}`,
      patientId: target.id,
      patientName: target.name,
      age: target.age,
      complaint: target.complaint,
      changes: breaches.map((b) => b.text),
      previousPriority: prevBucket,
      newPriority: 'high',
      staffOverridePriority: target.staffOverride?.priority || null,
      readingTime: now,
      signature,
      acknowledged: false,
      snoozedUntil: null,
    })
  }, [patients, alerts, enqueueAlert])

  const activeAlerts = useMemo(
    () => alerts.filter((a) => !a.acknowledged && (!a.snoozedUntil || a.snoozedUntil <= nowTick)),
    [alerts, nowTick]
  )

  const unacknowledgedAlertsCount = alerts.filter((a) => !a.acknowledged).length

  const resetAllData = useCallback(() => {
    clearAllSmartTriageStorage()
    const fresh = generateDemoPatients().map((p) =>
      normalizePatientRecord({
        ...p,
        evaluationSource: 'local_fixture',
      })
    )
    const freshAudit = generateInitialAuditHistory(fresh)
    setPatients(fresh)
    setAuditHistory(freshAudit)
    setAlerts([])
    setAlertModalOpen(false)
    pushToast({
      type: 'info',
      title: 'Local data reset',
      message: 'LocalStorage cleared and initial fixture dataset restored.',
    })
  }, [pushToast])

  const sortedPatients = useMemo(() => {
    return [...patients].sort((a, b) => {
      const rankA = getPriorityRank(getDisplayPriorityBucket(a))
      const rankB = getPriorityRank(getDisplayPriorityBucket(b))
      if (rankA !== rankB) return rankA - rankB
      if (Boolean(a.needsReassessment) !== Boolean(b.needsReassessment)) {
        return a.needsReassessment ? -1 : 1
      }
      return new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime()
    })
  }, [patients])

  const stats = useMemo(() => {
    const total = patients.length
    let high = 0
    let medium = 0
    let low = 0
    let insufficient = 0
    let reassessmentCount = 0

    patients.forEach((p) => {
      const bucket = getDisplayPriorityBucket(p)
      if (bucket === 'high') high++
      else if (bucket === 'medium') medium++
      else if (bucket === 'low') low++
      else insufficient++

      if (p.needsReassessment) reassessmentCount++
    })

    return { total, high, medium, low, insufficient, reassessmentCount }
  }, [patients])

  const recentMonitoringActivity = useMemo(() => {
    const entries = []
    patients.forEach((p) => {
      if (Array.isArray(p.monitoringHistory)) {
        p.monitoringHistory.forEach((m) => {
          entries.push({ ...m, patientId: p.id, patientName: p.name })
        })
      }
    })
    return entries.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )
  }, [patients])

  const value = {
    patients,
    patientsLoading,
    backendError,
    backendConnected,
    refreshPatients,
    sortedPatients,
    auditHistory,
    recentMonitoringActivity,
    stats,
    activeStaff,
    setActiveStaff,
    toasts,
    pushToast,
    dismissToast,
    generateNextPatientId,
    registerPatient,
    submitMonitoringReading,
    applyStaffReview,
    resetAllData,
    alerts,
    activeAlerts,
    unacknowledgedAlertsCount,
    alertModalOpen,
    setAlertModalOpen,
    acknowledgeAlert,
    snoozeAlert,
    simulateEmergency,
    muted,
    toggleMute: () => setMuted((v) => !v),
  }

  return <TriageContext.Provider value={value}>{children}</TriageContext.Provider>
}

export function useTriage() {
  const ctx = useContext(TriageContext)
  if (!ctx) throw new Error('useTriage must be used within a TriageProvider')
  return ctx
}
