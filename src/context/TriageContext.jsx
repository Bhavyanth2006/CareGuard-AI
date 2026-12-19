import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  generateDemoPatients,
  generateInitialAuditHistory,
} from '../data/mockPatients'
import {
  evaluateMonitoring,
  evaluateTriage,
  normalizeBackendPriority,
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

export function TriageProvider({ children }) {
  const [patients, setPatients] = useState(() => {
    const saved = loadPatients()
    if (Array.isArray(saved) && saved.length > 0) {
      return saved.map(normalizePatientRecord)
    }
    const initial = generateDemoPatients().map((p) =>
      normalizePatientRecord({
        ...p,
        evaluationSource: 'local_fixture',
      })
    )
    savePatients(initial)
    return initial
  })

  const [auditHistory, setAuditHistory] = useState(() => {
    const saved = loadAuditHistory()
    if (Array.isArray(saved)) return saved
    const initialPatients = loadPatients() || generateDemoPatients()
    const seeded = generateInitialAuditHistory(initialPatients)
    saveAuditHistory(seeded)
    return seeded
  })

  const [activeStaff, setActiveStaff] = useState(() => loadActiveStaff())
  const [toasts, setToasts] = useState([])
  const [alerts, setAlerts] = useState([])
  const [alertModalOpen, setAlertModalOpen] = useState(false)
  const [muted, setMuted] = useState(false)
  const [nowTick, setNowTick] = useState(() => Date.now())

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
   * Register a patient record. Attempts backend triage evaluation via
   * POST /api/triage/evaluate. If the backend is unavailable, saves the
   * intake record honestly as "Insufficient Data / Backend Pending" — NEVER
   * calculates a clinical priority in React.
   */
  const registerPatient = useCallback(
    async (payload) => {
      const now = new Date().toISOString()
      const newId = payload.id || generateNextPatientId()

      const vitals = {
        respiratoryRate: hasValue(payload.respiratoryRate) ? Number(payload.respiratoryRate) : '',
        spo2: hasValue(payload.spo2) ? Number(payload.spo2) : '',
        systolicBp: hasValue(payload.systolicBp) ? Number(payload.systolicBp) : '',
        bloodPressure: hasValue(payload.bloodPressure) ? String(payload.bloodPressure).trim() : '',
        pulse: hasValue(payload.pulse) ? Number(payload.pulse) : '',
        acvpu: hasValue(payload.acvpu) ? String(payload.acvpu).toUpperCase() : '',
        temperature: hasValue(payload.temperature) ? Number(payload.temperature) : '',
      }

      const apiPayload = {
        patient_id: newId,
        age: hasValue(payload.age) ? Number(payload.age) : null,
        sex: hasValue(payload.sex) ? payload.sex : null,
        chief_complaint: payload.complaint.trim(),
        medical_history: hasValue(payload.medicalHistory) ? payload.medicalHistory.trim() : null,
        vitals: {
          respiratory_rate: vitals.respiratoryRate === '' ? null : vitals.respiratoryRate,
          spo2: vitals.spo2 === '' ? null : vitals.spo2,
          systolic_bp: vitals.systolicBp === '' ? null : vitals.systolicBp,
          pulse: vitals.pulse === '' ? null : vitals.pulse,
          acvpu: vitals.acvpu === '' ? null : vitals.acvpu,
          temperature: vitals.temperature === '' ? null : vitals.temperature,
        },
      }

      let backendEvaluation = null
      let apiError = null

      try {
        const raw = await evaluateTriage(apiPayload)
        backendEvaluation = extractBackendEvaluation(raw)
      } catch (err) {
        apiError = err.message
      }

      const missingVitals = getMissingVitalNames(vitals)

      const created = normalizePatientRecord({
        id: newId,
        name: payload.name.trim() || newId,
        age: hasValue(payload.age) ? Number(payload.age) : '',
        sex: hasValue(payload.sex) ? payload.sex : '',
        complaint: payload.complaint.trim(),
        medicalHistory: hasValue(payload.medicalHistory) ? payload.medicalHistory.trim() : '',
        observations: hasValue(payload.observations) ? payload.observations.trim() : '',
        vitals,
        registeredAt: now,
        lastUpdated: now,
        readingsHistory: [
          {
            timestamp: now,
            ...vitals,
            note: 'Initial registration reading',
          },
        ],
        monitoringHistory: [],
        backendEvaluation,
        evaluationSource: backendEvaluation ? 'backend' : 'pending_backend',
        backendError: apiError,
        suggestedPriority: backendEvaluation ? backendEvaluation.priorityBucket : 'insufficient',
        suggestionExplanation: backendEvaluation?.explanation || (
          apiError
            ? 'Pending backend evaluation — backend API could not be reached. Priority has not been calculated locally.'
            : 'Awaiting backend evaluation.'
        ),
        suggestionFactors: [],
        missingVitals,
        missingFields: missingVitals,
        needsReassessment: Boolean(apiError),
        reassessmentAlert: null,
        staffOverride: null,
        staffReviewStatus: 'Awaiting Staff Review',
      })

      setPatients((prev) => [created, ...prev])

      if (apiError) {
        pushToast({
          type: 'warning',
          title: `Patient ${newId} saved without evaluation`,
          message: 'Backend triage API is unreachable. Marked as Pending / Insufficient Data.',
          duration: 6000,
        })
      } else {
        pushToast({
          type: 'success',
          title: `Patient ${newId} evaluated`,
          message: `Backend returned: ${getPriorityLabel(created.suggestedPriority)}.`,
        })
      }

      return { patient: created, backendError: apiError }
    },
    [generateNextPatientId, pushToast]
  )

  /**
   * Submit updated monitoring readings to POST /api/monitoring/evaluate.
   * Uses the backend response strictly as source of truth.
   * Throws an error honestly when the backend is unavailable — never fakes
   * warnings or clinical priorities.
   */
  const submitMonitoringReading = useCallback(
    async (patientId, newVitalsRaw, note = '') => {
      const target = patients.find((p) => p.id === patientId)
      if (!target) {
        throw new Error(`Patient ${patientId} not found.`)
      }

      const nextVitals = {
        respiratoryRate: hasValue(newVitalsRaw.respiratoryRate) ? Number(newVitalsRaw.respiratoryRate) : null,
        spo2: hasValue(newVitalsRaw.spo2) ? Number(newVitalsRaw.spo2) : null,
        systolicBp: hasValue(newVitalsRaw.systolicBp) ? Number(newVitalsRaw.systolicBp) : null,
        pulse: hasValue(newVitalsRaw.pulse) ? Number(newVitalsRaw.pulse) : null,
        acvpu: hasValue(newVitalsRaw.acvpu) ? String(newVitalsRaw.acvpu).toUpperCase() : null,
        temperature: hasValue(newVitalsRaw.temperature) ? Number(newVitalsRaw.temperature) : null,
      }

      const apiPayload = {
        patient_id: target.id,
        previous_vitals: {
          respiratory_rate: hasValue(target.vitals.respiratoryRate) ? Number(target.vitals.respiratoryRate) : null,
          spo2: hasValue(target.vitals.spo2) ? Number(target.vitals.spo2) : null,
          systolic_bp: hasValue(target.vitals.systolicBp) ? Number(target.vitals.systolicBp) : null,
          pulse: hasValue(target.vitals.pulse) ? Number(target.vitals.pulse) : null,
          acvpu: hasValue(target.vitals.acvpu) ? target.vitals.acvpu : null,
          temperature: hasValue(target.vitals.temperature) ? Number(target.vitals.temperature) : null,
        },
        current_vitals: {
          respiratory_rate: nextVitals.respiratoryRate,
          spo2: nextVitals.spo2,
          systolic_bp: nextVitals.systolicBp,
          pulse: nextVitals.pulse,
          acvpu: nextVitals.acvpu,
          temperature: nextVitals.temperature,
        },
        previous_evaluation: target.backendEvaluation?.raw || null,
        note: note.trim() || null,
      }

      // Throws on network error, timeout, or non-2xx HTTP status — honest failure!
      const rawResponse = await evaluateMonitoring(apiPayload)
      const evaluation = extractBackendEvaluation(rawResponse)
      const now = evaluation?.evaluatedAt || new Date().toISOString()

      const historyEntry = {
        id: `MON-${Date.now().toString().slice(-6)}`,
        timestamp: now,
        previousVitals: { ...target.vitals },
        latestVitals: {
          respiratoryRate: nextVitals.respiratoryRate ?? '',
          spo2: nextVitals.spo2 ?? '',
          systolicBp: nextVitals.systolicBp ?? '',
          pulse: nextVitals.pulse ?? '',
          acvpu: nextVitals.acvpu ?? '',
          temperature: nextVitals.temperature ?? '',
        },
        previousEvaluation: target.backendEvaluation || {
          priorityBucket: getDisplayPriorityBucket(target),
          suggestedPriority: target.suggestedPriority || null,
          warnings: [],
        },
        currentEvaluation: evaluation,
        note: note.trim() || 'Monitoring reading submitted',
        source: 'backend',
      }

      setPatients((prev) =>
        prev.map((patient) => {
          if (patient.id !== patientId) return patient

          const mergedVitals = {
            ...patient.vitals,
            respiratoryRate: nextVitals.respiratoryRate ?? patient.vitals.respiratoryRate,
            spo2: nextVitals.spo2 ?? patient.vitals.spo2,
            systolicBp: nextVitals.systolicBp ?? patient.vitals.systolicBp,
            pulse: nextVitals.pulse ?? patient.vitals.pulse,
            acvpu: nextVitals.acvpu ?? patient.vitals.acvpu,
            temperature: nextVitals.temperature ?? patient.vitals.temperature,
          }

          const hasOverride = Boolean(patient.staffOverride)
          const prevBucket = getDisplayPriorityBucket(patient)
          const escalatedToHigh = prevBucket !== 'high' && evaluation.priorityBucket === 'high'
          const breaches = evaluateCriticalLimits(patient.vitals, mergedVitals)
          const signature = `${evaluation.priorityBucket}|${breaches.map((b) => `${b.key}:${b.latest}`).join(',')}`

          if ((escalatedToHigh || breaches.length > 0) && patient.lastAcknowledgedAlertSig !== signature) {
            enqueueAlert({
              id: `ALT-${Date.now().toString().slice(-6)}-${patient.id}`,
              patientId: patient.id,
              patientName: patient.name,
              age: patient.age,
              complaint: patient.complaint,
              changes: breaches.map((b) => b.text),
              previousPriority: prevBucket,
              newPriority: evaluation.priorityBucket,
              staffOverridePriority: patient.staffOverride?.priority || null,
              readingTime: now,
              signature,
              acknowledged: false,
              snoozedUntil: null,
            })
          }

          // Never silently overwrite a confirmed staff decision!
          return normalizePatientRecord({
            ...patient,
            vitals: mergedVitals,
            lastUpdated: now,
            backendEvaluation: evaluation,
            evaluationSource: 'backend',
            backendError: null,
            suggestedPriority: evaluation.priorityBucket,
            suggestionExplanation: evaluation.explanation || patient.suggestionExplanation,
            missingVitals: getMissingVitalNames(mergedVitals),
            needsReassessment:
              evaluation.priorityChanged ||
              evaluation.newWarnings.length > 0 ||
              hasOverride,
            monitoringHistory: [historyEntry, ...(patient.monitoringHistory || [])],
            readingsHistory: [
              ...(patient.readingsHistory || []),
              {
                timestamp: now,
                ...mergedVitals,
                note: note.trim() || 'Backend monitoring evaluation',
              },
            ].slice(-20),
          })
        })
      )

      pushToast({
        type: evaluation.newWarnings.length > 0 ? 'warning' : 'success',
        title: `Monitoring updated: ${patientId}`,
        message: `Backend returned ${getPriorityLabel(evaluation.priorityBucket)}.`,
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
