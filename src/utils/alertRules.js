/**
 * DEMO THRESHOLDS — NOT VALIDATED CLINICAL VALUES.
 * Edit these constants to adjust when urgent alert popups are triggered
 * during demonstration and monitoring checks.
 */

export const CRITICAL_VITAL_LIMITS = {
  spo2: {
    label: 'SpO2',
    unit: '%',
    min: 90, // below 90
  },
  pulse: {
    label: 'Heart rate',
    unit: 'bpm',
    min: 40, // below 40
    max: 130, // above 130
  },
  systolicBp: {
    label: 'Systolic BP',
    unit: 'mmHg',
    min: 90, // below 90
    max: 180, // above 180
  },
  temperature: {
    label: 'Temperature',
    unit: '°C',
    min: 35.0, // below 35
    max: 39.5, // above 39.5
  },
}

function isNum(v) {
  return v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v))
}

/**
 * Compare previous and next vitals against CRITICAL_VITAL_LIMITS.
 * Returns a list of human-readable change items for the alert popup.
 */
export function evaluateCriticalLimits(previousVitals = {}, nextVitals = {}) {
  const breaches = []

  Object.entries(CRITICAL_VITAL_LIMITS).forEach(([key, rule]) => {
    const nextVal = nextVitals[key]
    if (!isNum(nextVal)) return

    const numNext = Number(nextVal)
    const prevVal = previousVitals[key]
    const prevStr = isNum(prevVal) ? `${prevVal}${rule.unit === '%' ? '%' : ` ${rule.unit}`}` : 'Not recorded'
    const nextStr = `${numNext}${rule.unit === '%' ? '%' : ` ${rule.unit}`}`

    let reason = null
    if (rule.min !== undefined && numNext < rule.min) {
      reason = `below ${rule.min}${rule.unit === '%' ? '%' : ` ${rule.unit}`}`
    } else if (rule.max !== undefined && numNext > rule.max) {
      reason = `above ${rule.max}${rule.unit === '%' ? '%' : ` ${rule.unit}`}`
    }

    if (reason) {
      breaches.push({
        key,
        label: rule.label,
        previous: prevStr,
        latest: nextStr,
        reason,
        text: `${rule.label}: ${prevStr} -> ${nextStr} (${reason})`,
      })
    }
  })

  return breaches
}
