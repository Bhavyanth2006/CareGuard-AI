const STORAGE_KEYS = {
  PATIENTS: 'smarttriage_patients_v1',
  AUDIT: 'smarttriage_audit_history_v1',
  SURGE_MODE: 'smarttriage_surge_mode_v1',
  ACTIVE_STAFF: 'smarttriage_active_staff_v1',
}

export function loadFromStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch (err) {
    console.warn(`Failed to read localStorage key "${key}":`, err)
    return fallback
  }
}

export function saveToStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (err) {
    console.warn(`Failed to save localStorage key "${key}":`, err)
    return false
  }
}

export function loadPatients() {
  return loadFromStorage(STORAGE_KEYS.PATIENTS, null)
}

export function savePatients(patients) {
  return saveToStorage(STORAGE_KEYS.PATIENTS, patients)
}

export function loadAuditHistory() {
  return loadFromStorage(STORAGE_KEYS.AUDIT, null)
}

export function saveAuditHistory(records) {
  return saveToStorage(STORAGE_KEYS.AUDIT, records)
}

export function loadSurgeMode() {
  return loadFromStorage(STORAGE_KEYS.SURGE_MODE, true)
}

export function saveSurgeMode(enabled) {
  return saveToStorage(STORAGE_KEYS.SURGE_MODE, enabled)
}

export function loadActiveStaff() {
  return loadFromStorage(STORAGE_KEYS.ACTIVE_STAFF, 'Dr. Maya Nair (Emergency Physician - Demo)')
}

export function saveActiveStaff(staffName) {
  return saveToStorage(STORAGE_KEYS.ACTIVE_STAFF, staffName)
}

export function clearAllSmartTriageStorage() {
  try {
    Object.values(STORAGE_KEYS).forEach((key) => window.localStorage.removeItem(key))
  } catch (err) {
    console.warn('Failed to clear SmartTriage storage:', err)
  }
}
