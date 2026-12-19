import { evaluateSuggestedPriority, isRecorded } from '../utils/priorityEngine'

export const DEMO_STAFF_MEMBERS = [
  'Dr. Maya Nair (Emergency Physician - Demo)',
  'Dr. Rohan Kulkarni (Casualty MO - Demo)',
  'RN Priya Menon (Triage Nurse Lead - Demo)',
  'RN Daniel Thomas (Charge Nurse - Demo)',
  'Dr. Ananya Rao (Resident Physician - Demo)',
]

const minutesAgoISO = (mins) => new Date(Date.now() - mins * 60 * 1000).toISOString()

function buildHistorySeries(currentVitals, registeredMinsAgo, drift = 'stable') {
  const history = []
  const points = registeredMinsAgo >= 35 ? 4 : registeredMinsAgo >= 18 ? 3 : 2
  const interval = Math.max(5, Math.floor(registeredMinsAgo / points))

  for (let i = points - 1; i >= 0; i--) {
    const minsAgo = i * interval
    const factor = i / Math.max(1, points - 1)
    let hr = isRecorded(currentVitals.heartRate) ? Number(currentVitals.heartRate) : null
    let spo2 = isRecorded(currentVitals.oxygenSaturation) ? Number(currentVitals.oxygenSaturation) : null
    let temp = isRecorded(currentVitals.temperature) ? Number(currentVitals.temperature) : null
    let bp = currentVitals.bloodPressure || ''

    if (i > 0) {
      if (hr !== null) {
        const delta = drift === 'worsening' ? -Math.round(14 * factor) : drift === 'improving' ? Math.round(10 * factor) : Math.round(Math.sin(i * 2) * 3)
        hr = Math.max(42, Math.min(165, hr + delta))
      }
      if (spo2 !== null) {
        const delta = drift === 'worsening' ? Math.round(4 * factor) : drift === 'improving' ? -Math.round(2 * factor) : Math.round(Math.cos(i) * 1)
        spo2 = Math.max(82, Math.min(100, spo2 + delta))
      }
      if (temp !== null) {
        const delta = drift === 'worsening' ? -Number((0.7 * factor).toFixed(1)) : drift === 'improving' ? Number((0.5 * factor).toFixed(1)) : 0
        temp = Number(Math.max(34.5, Math.min(41.2, temp + delta)).toFixed(1))
      }
      if (bp && bp.includes('/')) {
        const [sys, dia] = bp.split('/').map(Number)
        const sDelta = drift === 'worsening' ? -Math.round(14 * factor) : drift === 'improving' ? Math.round(12 * factor) : (i % 2 === 0 ? 2 : -2)
        const dDelta = drift === 'worsening' ? -Math.round(6 * factor) : drift === 'improving' ? Math.round(6 * factor) : 0
        bp = `${Math.max(70, sys + sDelta)}/${Math.max(45, dia + dDelta)}`
      }
    }

    history.push({
      timestamp: minutesAgoISO(minsAgo),
      label: i === 0 ? 'Latest' : `${minsAgo}m ago`,
      heartRate: hr,
      bloodPressure: bp,
      oxygenSaturation: spo2,
      temperature: temp,
      note: i === points - 1 ? 'Initial casualty desk intake reading' : i === 0 ? 'Most recent recorded observation' : 'Follow-up monitoring check',
    })
  }
  return history
}

// 40 realistic fictional patients representing ~1 hour of emergency casualty intake
const RAW_PATIENTS = [
  // Immediate demo concern (~7)
  { id: 'PT-1001', name: 'Rajesh Verma', age: 62, gender: 'Male', complaint: 'Chest pain radiating to left arm', vitals: { heartRate: 126, bloodPressure: '168/102', oxygenSaturation: 91, temperature: 36.9 }, history: 'Hypertension, Type 2 diabetes', notes: 'Appears diaphoretic on arrival; awaiting physician review.', minsAgo: 52, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1002', name: 'Meenakshi Iyer', age: 74, gender: 'Female', complaint: 'Severe shortness of breath', vitals: { heartRate: 118, bloodPressure: '142/88', oxygenSaturation: 88, temperature: 37.3 }, history: 'COPD, former smoker', notes: 'Using accessory muscles to breathe.', minsAgo: 47, drift: 'worsening', override: { priority: 'immediate', reason: 'Confirmed immediate bay review due to visibly labored breathing and low SpO2.', staffMember: 'Dr. Maya Nair (Emergency Physician - Demo)', timestampOffset: 38 } },
  { id: 'PT-1003', name: 'Vikram Deshmukh', age: 49, gender: 'Male', complaint: 'Sudden slurred speech and facial droop', vitals: { heartRate: 96, bloodPressure: '192/110', oxygenSaturation: 96, temperature: 36.8 }, history: 'Uncontrolled hypertension', notes: 'Onset reported approx. 25 minutes prior to arrival by family.', minsAgo: 41, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1004', name: 'Farah Siddiqui', age: 29, gender: 'Female', complaint: 'Allergic reaction with swollen throat', vitals: { heartRate: 132, bloodPressure: '82/50', oxygenSaturation: 90, temperature: 36.7 }, history: 'Known peanut allergy', notes: 'Visible hives on forearms; hoarse voice noted.', minsAgo: 35, drift: 'worsening', override: { priority: 'immediate', reason: 'Staff confirmed immediate airway-priority evaluation.', staffMember: 'RN Priya Menon (Triage Nurse Lead - Demo)', timestampOffset: 31 } },
  { id: 'PT-1005', name: 'Suresh Nair', age: 68, gender: 'Male', complaint: 'Brief collapse and unresponsive episode', vitals: { heartRate: 42, bloodPressure: '84/54', oxygenSaturation: 93, temperature: 36.4 }, history: 'Atrial fibrillation, pacemaker evaluation pending', notes: 'Awake now but drowsy; accompanied by spouse.', minsAgo: 29, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1006', name: 'Riya Chatterjee', age: 8, gender: 'Female', complaint: 'High fever and brief seizure at home', vitals: { heartRate: 138, bloodPressure: '96/60', oxygenSaturation: 95, temperature: 39.8 }, history: 'No prior seizure history reported', notes: 'Alert and crying softly; parents present.', minsAgo: 21, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1007', name: 'Arjun Malhotra', age: 34, gender: 'Male', complaint: 'Heavy bleeding from forearm laceration', vitals: { heartRate: 122, bloodPressure: '92/60', oxygenSaturation: 96, temperature: 36.5 }, history: 'Not Recorded', notes: 'Pressure dressing applied at desk by casualty nurse.', minsAgo: 15, drift: 'worsening', override: { priority: 'immediate', reason: 'Active bleeding requiring prompt surgical closure and fluid monitoring.', staffMember: 'Dr. Rohan Kulkarni (Casualty MO - Demo)', timestampOffset: 11 } },

  // Prompt demo concern (~13)
  { id: 'PT-1008', name: 'Lakshmi Krishnan', age: 57, gender: 'Female', complaint: 'Persistent abdominal pain and nausea', vitals: { heartRate: 108, bloodPressure: '148/90', oxygenSaturation: 97, temperature: 38.2 }, history: 'Gallstones noted in 2023', notes: 'Right upper quadrant discomfort reported.', minsAgo: 56, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1009', name: 'Karan Mehta', age: 23, gender: 'Male', complaint: 'Asthma flare with audible wheezing', vitals: { heartRate: 112, bloodPressure: '124/78', oxygenSaturation: 93, temperature: 36.9 }, history: 'Moderate persistent asthma', notes: 'Used home inhaler twice before arrival.', minsAgo: 50, drift: 'worsening', override: { priority: 'immediate', reason: 'Upgraded to immediate review after minimal relief from home inhaler.', staffMember: 'Dr. Maya Nair (Emergency Physician - Demo)', timestampOffset: 42 } },
  { id: 'PT-1010', name: 'Sunita Joshi', age: 66, gender: 'Female', complaint: 'Dizziness and fainting near stairs', vitals: { heartRate: 52, bloodPressure: '92/60', oxygenSaturation: 96, temperature: 36.6 }, history: 'Hypothyroidism, antihypertensive meds', notes: 'No head strike recalled; seated in wheelchair.', minsAgo: 46, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1011', name: 'Nikhil Rao', age: 41, gender: 'Male', complaint: 'Severe migraine with vomiting', vitals: { heartRate: 106, bloodPressure: '162/96', oxygenSaturation: 98, temperature: 36.8 }, history: 'Recurrent migraines', notes: 'Sensitive to bright lights; asking for dim area.', minsAgo: 43, drift: 'stable', override: { priority: 'prompt', reason: 'Reviewed at desk; kept at prompt review for pain management and BP recheck.', staffMember: 'RN Daniel Thomas (Charge Nurse - Demo)', timestampOffset: 34 } },
  { id: 'PT-1012', name: 'Deepika Bansal', age: 31, gender: 'Female', complaint: 'Suspected wrist fracture after fall', vitals: { heartRate: 109, bloodPressure: '132/84', oxygenSaturation: 99, temperature: 36.7 }, history: 'None reported', notes: 'Visible swelling over left wrist; neurovascular intact per quick look.', minsAgo: 39, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1013', name: 'Mohammed Arif', age: 54, gender: 'Male', complaint: 'Palpitations and mild lightheadedness', vitals: { heartRate: 116, bloodPressure: '138/86', oxygenSaturation: 97, temperature: 36.9 }, history: 'Borderline hypertension', notes: 'Reports fluttering sensation since morning.', minsAgo: 36, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1014', name: 'Kavita Sengupta', age: 45, gender: 'Female', complaint: 'High fever and chills for 2 days', vitals: { heartRate: 107, bloodPressure: '116/72', oxygenSaturation: 97, temperature: 38.9 }, history: 'Mild anemia', notes: 'No cough reported; fatigue noted.', minsAgo: 33, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1015', name: 'Pranav Kulkarni', age: 19, gender: 'Male', complaint: 'Thermal burn on right forearm', vitals: { heartRate: 104, bloodPressure: '126/80', oxygenSaturation: 99, temperature: 37.0 }, history: 'None reported', notes: 'Hot kitchen oil splash; cooled with running water.', minsAgo: 30, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1016', name: 'Harpreet Kaur', age: 60, gender: 'Female', complaint: 'Severe lower back pain radiating to leg', vitals: { heartRate: 98, bloodPressure: '164/98', oxygenSaturation: 98, temperature: 36.8 }, history: 'Osteoarthritis', notes: 'Pain worsened when bending earlier today.', minsAgo: 26, drift: 'stable', override: { priority: 'routine', reason: 'Downgraded after nurse check confirmed stable comfort sitting and no neurological cues.', staffMember: 'RN Priya Menon (Triage Nurse Lead - Demo)', timestampOffset: 18 } },
  { id: 'PT-1017', name: 'Siddharth Menon', age: 37, gender: 'Male', complaint: 'Kidney pain with persistent vomiting', vitals: { heartRate: 111, bloodPressure: '146/92', oxygenSaturation: 98, temperature: 37.4 }, history: 'Previous renal stone (2021)', notes: 'Restless and unable to sit still comfortably.', minsAgo: 23, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1018', name: 'Anjali Gupta', age: 27, gender: 'Female', complaint: 'Signs of dehydration after gastroenteritis', vitals: { heartRate: 110, bloodPressure: '96/62', oxygenSaturation: 98, temperature: 38.1 }, history: 'Not Recorded', notes: 'Dry lips; unable to keep oral fluids down.', minsAgo: 19, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1019', name: 'Thomas George', age: 71, gender: 'Male', complaint: 'Mild confusion reported by caregiver', vitals: { heartRate: 92, bloodPressure: '134/80', oxygenSaturation: 94, temperature: 38.3 }, history: 'Early memory impairment, BPH', notes: 'Oriented to name, unsure of today’s date.', minsAgo: 14, drift: 'worsening', staffOverride: null, reviewed: false },
  { id: 'PT-1020', name: 'Neha Sharma', age: 44, gender: 'Female', complaint: 'Deep cut on kitchen thumb', vitals: { heartRate: 98, bloodPressure: '128/82', oxygenSaturation: 99, temperature: 36.7 }, history: 'Tetanus shot date unknown', notes: 'Bleeding controlled with gauze wrap.', minsAgo: 10, drift: 'stable', staffOverride: null, reviewed: false },

  // Routine demo concern (~15)
  { id: 'PT-1021', name: 'Amitabh Roy', age: 32, gender: 'Male', complaint: 'Sprained right ankle during football', vitals: { heartRate: 78, bloodPressure: '122/78', oxygenSaturation: 99, temperature: 36.6 }, history: 'None reported', notes: 'Able to bear minimal weight with limp.', minsAgo: 58, drift: 'stable', override: { priority: 'routine', reason: 'Routine orthopedic review confirmed by triage nurse.', staffMember: 'RN Daniel Thomas (Charge Nurse - Demo)', timestampOffset: 49 } },
  { id: 'PT-1022', name: 'Shruti Patel', age: 25, gender: 'Female', complaint: 'Mild sore throat and runny nose', vitals: { heartRate: 74, bloodPressure: '112/72', oxygenSaturation: 99, temperature: 37.1 }, history: 'Seasonal rhinitis', notes: 'Comfortable at rest; normal speech.', minsAgo: 55, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1023', name: 'Gaurav Joshi', age: 39, gender: 'Male', complaint: 'Earache for 3 days', vitals: { heartRate: 80, bloodPressure: '126/80', oxygenSaturation: 98, temperature: 37.2 }, history: 'None reported', notes: 'No discharge noted externally.', minsAgo: 51, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1024', name: 'Pooja Reddy', age: 28, gender: 'Female', complaint: 'Minor rash on forearm after gardening', vitals: { heartRate: 76, bloodPressure: '116/74', oxygenSaturation: 99, temperature: 36.7 }, history: 'Mild eczema', notes: 'No facial swelling or breathing complaints.', minsAgo: 48, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1025', name: 'Vivek Tiwari', age: 52, gender: 'Male', complaint: 'Routine dressing change for healed wound', vitals: { heartRate: 72, bloodPressure: '128/82', oxygenSaturation: 98, temperature: 36.6 }, history: 'Minor surgery 10 days ago', notes: 'Clean dry site requested check.', minsAgo: 44, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1026', name: 'Divya Nair', age: 35, gender: 'Female', complaint: 'Mild tension headache since morning', vitals: { heartRate: 79, bloodPressure: '118/76', oxygenSaturation: 99, temperature: 36.8 }, history: 'None reported', notes: 'No visual disturbance or vomiting.', minsAgo: 40, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1027', name: 'Ramesh Babu', age: 63, gender: 'Male', complaint: 'Medication refill inquiry and mild cough', vitals: { heartRate: 75, bloodPressure: '136/82', oxygenSaturation: 97, temperature: 36.9 }, history: 'Hypertension', notes: 'Ran out of daily prescription yesterday.', minsAgo: 37, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1028', name: 'Ishita Das', age: 21, gender: 'Female', complaint: 'Minor insect bite on ankle', vitals: { heartRate: 82, bloodPressure: '110/70', oxygenSaturation: 99, temperature: 36.8 }, history: 'None reported', notes: 'Localized itchiness only.', minsAgo: 34, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1029', name: 'Sanjay Kapoor', age: 47, gender: 'Male', complaint: 'Mild shoulder stiffness after lifting boxes', vitals: { heartRate: 77, bloodPressure: '124/79', oxygenSaturation: 98, temperature: 36.6 }, history: 'Not Recorded', notes: 'Discomfort with overhead reach.', minsAgo: 31, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1030', name: 'Maya Krishnan', age: 30, gender: 'Female', complaint: 'Mild eye redness and irritation', vitals: { heartRate: 74, bloodPressure: '114/72', oxygenSaturation: 99, temperature: 36.7 }, history: 'Contact lens wearer', notes: 'No sudden vision loss reported.', minsAgo: 27, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1031', name: 'Tarun Khanna', age: 26, gender: 'Male', complaint: 'Small paper-cut abrasion needing bandage', vitals: { heartRate: 71, bloodPressure: '118/75', oxygenSaturation: 99, temperature: 36.6 }, history: 'None reported', notes: 'Superficial; bleeding stopped.', minsAgo: 24, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1032', name: 'Asha Menon', age: 58, gender: 'Female', complaint: 'Mild knee ache after walking', vitals: { heartRate: 78, bloodPressure: '130/82', oxygenSaturation: 98, temperature: 36.8 }, history: 'Mild arthritis', notes: 'Walking slowly with family assistance.', minsAgo: 20, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1033', name: 'Kunal Verma', age: 33, gender: 'Male', complaint: 'Mild acid reflux after dinner', vitals: { heartRate: 83, bloodPressure: '126/80', oxygenSaturation: 99, temperature: 36.7 }, history: 'Occasional gastritis', notes: 'No chest pressure or arm radiation.', minsAgo: 17, drift: 'stable', override: { priority: 'routine', reason: 'Reviewed ECG-desk screening request; confirmed routine outpatient-style assessment.', staffMember: 'Dr. Ananya Rao (Resident Physician - Demo)', timestampOffset: 10 } },
  { id: 'PT-1034', name: 'Rekha Iyer', age: 42, gender: 'Female', complaint: 'Follow-up wound inspection', vitals: { heartRate: 73, bloodPressure: '120/76', oxygenSaturation: 99, temperature: 36.6 }, history: 'Sutures placed 7 days ago', notes: 'No redness or fever reported.', minsAgo: 12, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1035', name: 'Sameer Ali', age: 29, gender: 'Male', complaint: 'Toothache and mild jaw discomfort', vitals: { heartRate: 84, bloodPressure: '124/78', oxygenSaturation: 99, temperature: 37.0 }, history: 'Dental visit postponed last week', notes: 'No swelling affecting swallowing.', minsAgo: 7, drift: 'stable', staffOverride: null, reviewed: false },

  // Unassessed / Incomplete intake data (~5)
  { id: 'PT-1036', name: 'Unknown Visitor (Desk Walk-in)', age: '', gender: '', complaint: 'Reports feeling unwell — waiting for vitals', vitals: { heartRate: '', bloodPressure: '', oxygenSaturation: '', temperature: '' }, history: '', notes: 'Arrived during peak desk queue; vitals not yet recorded.', minsAgo: 18, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1037', name: 'Bhavna Singh', age: 36, gender: 'Female', complaint: 'Neck stiffness and fatigue', vitals: { heartRate: '', bloodPressure: '', oxygenSaturation: '', temperature: '' }, history: '', notes: 'Waiting for monitoring bay cuff and thermometer.', minsAgo: 13, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1038', name: 'Devendra Chauhan', age: 51, gender: 'Male', complaint: 'Generalized weakness since morning', vitals: { heartRate: 88, bloodPressure: '', oxygenSaturation: '', temperature: '' }, history: 'Diabetes mentioned verbally', notes: 'Only radial pulse recorded so far; full vitals pending.', minsAgo: 9, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1039', name: 'Nandini Rao', age: 24, gender: 'Female', complaint: 'Stomach cramps after travel', vitals: { heartRate: '', bloodPressure: '', oxygenSaturation: '', temperature: '' }, history: '', notes: 'Incomplete registration card submitted at desk.', minsAgo: 5, drift: 'stable', staffOverride: null, reviewed: false },
  { id: 'PT-1040', name: 'Prakash Narayan', age: 65, gender: 'Male', complaint: 'Mild tremor noted by neighbor', vitals: { heartRate: '', bloodPressure: '', oxygenSaturation: '', temperature: '' }, history: '', notes: 'Arrived just now; nurse intake vitals pending.', minsAgo: 2, drift: 'stable', staffOverride: null, reviewed: false },
]

export function generateDemoPatients() {
  return RAW_PATIENTS.map((raw) => {
    const vitals = {
      heartRate: raw.vitals.heartRate,
      bloodPressure: raw.vitals.bloodPressure,
      oxygenSaturation: raw.vitals.oxygenSaturation,
      temperature: raw.vitals.temperature,
    }
    const basePatient = {
      id: raw.id,
      name: raw.name,
      age: raw.age,
      gender: raw.gender,
      complaint: raw.complaint,
      vitals,
      medicalHistory: raw.history,
      observations: raw.notes,
      registeredAt: minutesAgoISO(raw.minsAgo),
      lastUpdated: minutesAgoISO(raw.override ? Math.min(raw.minsAgo, raw.override.timestampOffset) : Math.max(1, raw.minsAgo - 3)),
      readingsHistory: buildHistorySeries(vitals, raw.minsAgo, raw.drift),
      needsReassessment: false,
      reassessmentAlert: null,
    }

    const evaluation = evaluateSuggestedPriority(basePatient)
    const staffOverride = raw.override
      ? {
          priority: raw.override.priority,
          reason: raw.override.reason,
          staffMember: raw.override.staffMember,
          timestamp: minutesAgoISO(raw.override.timestampOffset),
          previousSuggestedPriority: evaluation.level,
        }
      : null

    return {
      ...basePatient,
      originalSuggestedPriority: evaluation.level,
      suggestedPriority: evaluation.level,
      suggestionScore: evaluation.score,
      suggestionExplanation: evaluation.explanation,
      suggestionFactors: evaluation.factors,
      missingFields: evaluation.missingFields,
      missingVitals: evaluation.missingVitals,
      staffOverride,
      staffReviewStatus: staffOverride ? 'Staff Override Applied' : 'Awaiting Staff Review',
    }
  })
}

export function generateInitialAuditHistory(patients) {
  const byId = Object.fromEntries(patients.map((p) => [p.id, p]))
  const seeded = []
  let idx = 1001

  patients.forEach((p) => {
    if (p.staffOverride) {
      seeded.push({
        id: `AUD-${idx++}`,
        timestamp: p.staffOverride.timestamp,
        patientId: p.id,
        patientName: byId[p.id]?.name || p.name,
        previousSuggestedPriority: p.originalSuggestedPriority,
        newStaffPriority: p.staffOverride.priority,
        reason: p.staffOverride.reason,
        staffMember: p.staffOverride.staffMember,
        actionType:
          p.staffOverride.priority === p.originalSuggestedPriority
            ? 'Staff Review Confirmed'
            : 'Staff Override Applied',
      })
    }
  })

  return seeded.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
}

/**
 * Fictional scenario generator for "Simulate Patient Change" hackathon button.
 */
export function buildSimulatedChange(patients) {
  // Prefer patients who haven't been flagged for reassessment yet
  const candidates = patients.filter((p) => !p.needsReassessment)
  const pool = candidates.length > 0 ? candidates : patients

  // Prefer interesting cases: routine/prompt patients deteriorating OR unassessed getting vitals OR overridden patients changing
  const overridden = pool.filter((p) => p.staffOverride)
  const promptOrRoutine = pool.filter((p) => p.suggestedPriority === 'prompt' || p.suggestedPriority === 'routine')
  const unassessed = pool.filter((p) => p.suggestedPriority === 'unassessed')

  const pickRoll = Math.random()
  let target
  if (overridden.length > 0 && pickRoll < 0.35) {
    target = overridden[Math.floor(Math.random() * overridden.length)]
  } else if (unassessed.length > 0 && pickRoll < 0.55) {
    target = unassessed[Math.floor(Math.random() * unassessed.length)]
  } else if (promptOrRoutine.length > 0) {
    target = promptOrRoutine[Math.floor(Math.random() * promptOrRoutine.length)]
  } else {
    target = pool[Math.floor(Math.random() * pool.length)]
  }

  let nextVitals = { ...target.vitals }
  let scenarioLabel = ''

  if (target.suggestedPriority === 'unassessed') {
    // Newly arrived intake vitals reveal a prompt concern!
    nextVitals = {
      heartRate: 112,
      bloodPressure: '164/96',
      oxygenSaturation: 93,
      temperature: 38.4,
    }
    scenarioLabel = 'Delayed intake vitals recorded (Simulated Scenario)'
  } else if (target.suggestedPriority === 'immediate') {
    // Slight worsening or improvement check
    nextVitals = {
      heartRate: Math.max(40, (Number(target.vitals.heartRate) || 110) - 18),
      bloodPressure: target.vitals.bloodPressure || '132/84',
      oxygenSaturation: Math.min(99, (Number(target.vitals.oxygenSaturation) || 90) + 6),
      temperature: Number(target.vitals.temperature) || 37.0,
    }
    scenarioLabel = 'Post-observation vital sign shift (Simulated Scenario)'
  } else if (target.suggestedPriority === 'prompt') {
    // Escalate to immediate demo cue
    nextVitals = {
      heartRate: Math.min(148, (Number(target.vitals.heartRate) || 100) + 22),
      bloodPressure: '184/106',
      oxygenSaturation: 90,
      temperature: Number(Math.max(38.8, (Number(target.vitals.temperature) || 37.5) + 0.9).toFixed(1)),
    }
    scenarioLabel = 'Acute reading escalation (Simulated Scenario)'
  } else {
    // Routine patient develops concerning reading
    nextVitals = {
      heartRate: 116,
      bloodPressure: '166/98',
      oxygenSaturation: 93,
      temperature: 38.6,
    }
    scenarioLabel = 'Unexpected vital sign change while waiting (Simulated Scenario)'
  }

  return {
    patientId: target.id,
    nextVitals,
    scenarioLabel,
  }
}
