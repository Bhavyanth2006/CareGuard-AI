/**
 * SIMULATED DEMONSTRATION PRIORITY ENGINE
 * ---------------------------------------
 * IMPORTANT: This module uses simplified, fictional demonstration rules for
 * hackathon visualization ONLY. It does NOT represent validated clinical
 * triage thresholds, does NOT diagnose medical conditions, and does NOT
 * replace qualified healthcare professionals.
 *
 * Missing vital signs are NEVER assumed to be normal.
 */

export const PRIORITY_META = {
  immediate: {
    key: 'immediate',
    label: 'Immediate Staff Review',
    shortLabel: 'Immediate',
    code: 'DEMO-P1',
    rank: 1,
    badgeBg: 'bg-[#FEF3F2]',
    badgeText: 'text-[#B42318]',
    badgeBorder: 'border-[#F4C7C3]',
    dot: 'bg-[#C62828]',
    accentBar: 'bg-[#C62828]',
    chartColor: '#C62828',
    description: 'High-concern demonstration cues flagged for immediate qualified staff review.',
  },
  prompt: {
    key: 'prompt',
    label: 'Prompt Staff Review',
    shortLabel: 'Prompt',
    code: 'DEMO-P2',
    rank: 2,
    badgeBg: 'bg-[#FFF8EB]',
    badgeText: 'text-[#9A5B13]',
    badgeBorder: 'border-[#F0D5A8]',
    dot: 'bg-[#C97A16]',
    accentBar: 'bg-[#C97A16]',
    chartColor: '#C97A16',
    description: 'Moderate-concern demonstration cues flagged for prompt qualified staff review.',
  },
  routine: {
    key: 'routine',
    label: 'Routine Staff Review',
    shortLabel: 'Routine',
    code: 'DEMO-P3',
    rank: 3,
    badgeBg: 'bg-[#F0F8F4]',
    badgeText: 'text-[#1E6B45]',
    badgeBorder: 'border-[#BBD9C9]',
    dot: 'bg-[#2E7D5B]',
    accentBar: 'bg-[#2E7D5B]',
    chartColor: '#2E7D5B',
    description: 'Lower-concern demonstration cues; routine qualified staff assessment pending.',
  },
  unassessed: {
    key: 'unassessed',
    label: 'Unassessed',
    shortLabel: 'Unassessed',
    code: 'DEMO-UA',
    rank: 4,
    badgeBg: 'bg-[#F3F4F6]',
    badgeText: 'text-[#4B5563]',
    badgeBorder: 'border-[#D1D5DB]',
    dot: 'bg-[#6B7280]',
    accentBar: 'bg-[#9CA3AF]',
    chartColor: '#6B7280',
    description: 'Insufficient recorded data for demonstration rule evaluation. Staff intake required.',
  },
}

export const PRIORITY_ORDER = ['immediate', 'prompt', 'routine', 'unassessed']

export function getPriorityMeta(level) {
  return PRIORITY_META[level] || PRIORITY_META.unassessed
}

export function isRecorded(val) {
  if (val === null || val === undefined) return false
  if (typeof val === 'number') return !Number.isNaN(val)
  return String(val).trim() !== ''
}

export function formatValue(val, unit = '') {
  if (!isRecorded(val)) return 'Not Recorded'
  return unit ? `${val} ${unit}` : String(val)
}

export function parseBloodPressure(bp) {
  if (!isRecorded(bp)) return null
  const match = String(bp).trim().match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/)
  if (!match) return null
  const systolic = Number(match[1])
  const diastolic = Number(match[2])
  if (systolic < 30 || systolic > 300 || diastolic < 20 || diastolic > 200) return null
  return { systolic, diastolic }
}

const IMMEDIATE_KEYWORDS = [
  'chest pain',
  'shortness of breath',
  'difficulty breathing',
  'breathless',
  'unconscious',
  'unresponsive',
  'severe bleeding',
  'heavy bleeding',
  'stroke',
  'slurred speech',
  'facial droop',
  'seizure',
  'anaphylaxis',
  'swollen throat',
  'cardiac',
  'heart attack',
  'collapse',
  'crushing chest',
  'major trauma',
  'head injury',
]

const PROMPT_KEYWORDS = [
  'abdominal pain',
  'fracture',
  'broken',
  'suspected break',
  'high fever',
  'persistent vomiting',
  'asthma',
  'wheezing',
  'dizziness',
  'fainting',
  'deep cut',
  'laceration',
  'burn',
  'migraine',
  'confusion',
  'dehydration',
  'kidney pain',
  'allergic reaction',
  'back pain',
  'palpitations',
]

export function evaluateMissingFields(patient) {
  const missing = []
  const vitals = patient.vitals || {}
  if (!isRecorded(vitals.heartRate)) missing.push('Heart Rate')
  if (!isRecorded(vitals.bloodPressure)) missing.push('Blood Pressure')
  if (!isRecorded(vitals.oxygenSaturation)) missing.push('Oxygen Saturation')
  if (!isRecorded(vitals.temperature)) missing.push('Body Temperature')
  if (!isRecorded(patient.age)) missing.push('Age')
  if (!isRecorded(patient.medicalHistory)) missing.push('Medical History')
  return missing
}

export function evaluateMissingVitals(vitals = {}) {
  const missing = []
  if (!isRecorded(vitals.heartRate)) missing.push('Heart Rate')
  if (!isRecorded(vitals.bloodPressure)) missing.push('Blood Pressure')
  if (!isRecorded(vitals.oxygenSaturation)) missing.push('Oxygen Saturation')
  if (!isRecorded(vitals.temperature)) missing.push('Body Temperature')
  return missing
}

/**
 * Evaluate a patient using transparent, fictional hackathon demonstration rules.
 */
export function evaluateSuggestedPriority(patient) {
  const vitals = patient.vitals || {}
  const complaint = String(patient.complaint || '').toLowerCase()
  const factors = []
  let maxLevelRank = 3 // Start at routine only if data exists; lowered by cues
  let score = 15

  const missingVitals = evaluateMissingVitals(vitals)
  const missingFields = evaluateMissingFields(patient)
  const recordedVitalsCount = 4 - missingVitals.length

  const bump = (level, factorLabel, detail, points) => {
    const meta = getPriorityMeta(level)
    if (meta.rank < maxLevelRank) {
      maxLevelRank = meta.rank
    }
    score = Math.min(100, score + points)
    factors.push({ label: factorLabel, detail, impact: level })
  }

  // Complaint demonstration keyword cues
  const matchedImmediate = IMMEDIATE_KEYWORDS.find((kw) => complaint.includes(kw))
  const matchedPrompt = PROMPT_KEYWORDS.find((kw) => complaint.includes(kw))

  if (matchedImmediate) {
    bump(
      'immediate',
      'Complaint Cue (Demo)',
      `Reported "${patient.complaint}" matches simulated high-concern cue ("${matchedImmediate}").`,
      45
    )
  } else if (matchedPrompt) {
    bump(
      'prompt',
      'Complaint Cue (Demo)',
      `Reported "${patient.complaint}" matches simulated moderate-concern cue ("${matchedPrompt}").`,
      25
    )
  }

  // Demo vital sign cues — only evaluated if actually recorded!
  if (isRecorded(vitals.oxygenSaturation)) {
    const spo2 = Number(vitals.oxygenSaturation)
    if (!Number.isNaN(spo2)) {
      if (spo2 < 92) {
        bump('immediate', 'Oxygen Saturation (Demo)', `SpO2 ${spo2}% falls inside demo immediate-review range (<92%).`, 40)
      } else if (spo2 <= 94) {
        bump('prompt', 'Oxygen Saturation (Demo)', `SpO2 ${spo2}% falls inside demo prompt-review range (92–94%).`, 22)
      } else {
        factors.push({ label: 'Oxygen Saturation (Demo)', detail: `SpO2 ${spo2}% recorded.`, impact: 'routine' })
      }
    }
  }

  if (isRecorded(vitals.heartRate)) {
    const hr = Number(vitals.heartRate)
    if (!Number.isNaN(hr)) {
      if (hr >= 120 || hr <= 45) {
        bump('immediate', 'Heart Rate (Demo)', `HR ${hr} bpm falls inside demo immediate-review range (≤45 or ≥120 bpm).`, 35)
      } else if (hr >= 105 || hr <= 54) {
        bump('prompt', 'Heart Rate (Demo)', `HR ${hr} bpm falls inside demo prompt-review range (46–54 or 105–119 bpm).`, 20)
      } else {
        factors.push({ label: 'Heart Rate (Demo)', detail: `HR ${hr} bpm recorded.`, impact: 'routine' })
      }
    }
  }

  const parsedBp = parseBloodPressure(vitals.bloodPressure)
  if (parsedBp) {
    const { systolic, diastolic } = parsedBp
    if (systolic >= 180 || systolic <= 85) {
      bump('immediate', 'Blood Pressure (Demo)', `BP ${systolic}/${diastolic} mmHg falls inside demo immediate-review range (systolic ≤85 or ≥180).`, 35)
    } else if (systolic >= 160 || systolic <= 94 || diastolic >= 105) {
      bump('prompt', 'Blood Pressure (Demo)', `BP ${systolic}/${diastolic} mmHg falls inside demo prompt-review range.`, 18)
    } else {
      factors.push({ label: 'Blood Pressure (Demo)', detail: `BP ${systolic}/${diastolic} mmHg recorded.`, impact: 'routine' })
    }
  }

  if (isRecorded(vitals.temperature)) {
    const temp = Number(vitals.temperature)
    if (!Number.isNaN(temp)) {
      if (temp >= 39.5 || temp <= 35.0) {
        bump('immediate', 'Body Temperature (Demo)', `Temp ${temp.toFixed(1)}°C falls inside demo immediate-review range (≤35.0°C or ≥39.5°C).`, 30)
      } else if (temp >= 38.0 || temp <= 35.6) {
        bump('prompt', 'Body Temperature (Demo)', `Temp ${temp.toFixed(1)}°C falls inside demo prompt-review range.`, 16)
      } else {
        factors.push({ label: 'Body Temperature (Demo)', detail: `Temp ${temp.toFixed(1)}°C recorded.`, impact: 'routine' })
      }
    }
  }

  // If no vitals are recorded and no high/moderate complaint cues exist, do NOT assume normal!
  if (recordedVitalsCount === 0 && !matchedImmediate && !matchedPrompt) {
    return {
      level: 'unassessed',
      score: 10,
      explanation:
        'Unassessed — no vital signs are recorded. Missing values are never treated as normal; qualified staff intake assessment is required.',
      factors: [
        {
          label: 'Incomplete Intake Data',
          detail: 'All four vital signs are missing. System cannot safely evaluate demo rules.',
          impact: 'unassessed',
        },
      ],
      missingVitals,
      missingFields,
      hasMissingVitals: true,
    }
  }

  // If only 1 vital is recorded and everything looks quiet, still mark unassessed if incomplete
  if (recordedVitalsCount === 1 && maxLevelRank === 3 && !matchedImmediate && !matchedPrompt) {
    return {
      level: 'unassessed',
      score: 18,
      explanation:
        'Unassessed — only 1 vital sign is recorded. Incomplete readings cannot be assumed normal; please record remaining observations for staff review.',
      factors: [
        ...factors,
        {
          label: 'Incomplete Vital Set',
          detail: `${missingVitals.length} vital sign(s) not recorded: ${missingVitals.join(', ')}.`,
          impact: 'unassessed',
        },
      ],
      missingVitals,
      missingFields,
      hasMissingVitals: true,
    }
  }

  const level =
    maxLevelRank === 1 ? 'immediate' : maxLevelRank === 2 ? 'prompt' : 'routine'

  const triggerCount = factors.filter((f) => f.impact === 'immediate' || f.impact === 'prompt').length
  let explanation = ''

  if (level === 'immediate') {
    const topReasons = factors
      .filter((f) => f.impact === 'immediate')
      .map((f) => f.label.replace(' (Demo)', ''))
      .join(', ')
    explanation = `Suggested Immediate Staff Review based on simulated demo cues (${topReasons}).`
  } else if (level === 'prompt') {
    const topReasons = factors
      .filter((f) => f.impact === 'prompt')
      .map((f) => f.label.replace(' (Demo)', ''))
      .join(', ')
    explanation = `Suggested Prompt Staff Review based on simulated demo cues (${topReasons}).`
  } else {
    explanation = `Suggested Routine Staff Review — ${recordedVitalsCount} of 4 recorded demo readings showed no elevated demo cues (${triggerCount} alerts).`
  }

  if (missingVitals.length > 0) {
    explanation += ` Note: ${missingVitals.join(', ')} Not Recorded — do not assume missing values are normal.`
  }

  return {
    level,
    score: Math.min(100, Math.max(5, score)),
    explanation,
    factors,
    missingVitals,
    missingFields,
    hasMissingVitals: missingVitals.length > 0,
  }
}

export function getEffectivePriority(patient) {
  return patient.staffOverride?.priority || patient.suggestedPriority || 'unassessed'
}

export function sortPatientsByPriority(patients) {
  return [...patients].sort((a, b) => {
    const rankA = getPriorityMeta(getEffectivePriority(a)).rank
    const rankB = getPriorityMeta(getEffectivePriority(b)).rank
    if (rankA !== rankB) return rankA - rankB

    // Bring patients needing reassessment to the top within the same tier
    if (Boolean(a.needsReassessment) !== Boolean(b.needsReassessment)) {
      return a.needsReassessment ? -1 : 1
    }

    const scoreA = a.suggestionScore ?? 0
    const scoreB = b.suggestionScore ?? 0
    if (scoreA !== scoreB) return scoreB - scoreA

    // Longest waiting first (earliest registeredAt)
    return new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime()
  })
}

export function formatReadingDiff(previousVitals = {}, nextVitals = {}) {
  const diffs = []
  const fields = [
    { key: 'heartRate', label: 'Heart Rate', unit: 'bpm' },
    { key: 'bloodPressure', label: 'Blood Pressure', unit: 'mmHg' },
    { key: 'oxygenSaturation', label: 'Oxygen Saturation', unit: '%' },
    { key: 'temperature', label: 'Body Temperature', unit: '°C' },
  ]

  for (const field of fields) {
    const prev = previousVitals[field.key]
    const next = nextVitals[field.key]
    const prevStr = isRecorded(prev) ? String(prev) : 'Not Recorded'
    const nextStr = isRecorded(next) ? String(next) : 'Not Recorded'
    if (prevStr !== nextStr) {
      let delta = null
      if (field.key !== 'bloodPressure' && isRecorded(prev) && isRecorded(next)) {
        const diff = Number(next) - Number(prev)
        if (!Number.isNaN(diff) && diff !== 0) {
          delta = `${diff > 0 ? '+' : ''}${Number.isInteger(diff) ? diff : diff.toFixed(1)} ${field.unit}`
        }
      }
      diffs.push({
        key: field.key,
        label: field.label,
        previous: prevStr === 'Not Recorded' ? prevStr : `${prevStr} ${field.unit}`,
        latest: nextStr === 'Not Recorded' ? nextStr : `${nextStr} ${field.unit}`,
        delta,
      })
    }
  }
  return diffs
}
