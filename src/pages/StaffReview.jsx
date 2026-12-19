import React, { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTriage } from '../context/TriageContext'
import { DEMO_STAFF_MEMBERS } from '../data/mockPatients'
import PriorityBadge from '../components/PriorityBadge'
import VitalSigns from '../components/VitalSigns'
import Modal from '../components/Modal'
import { getDisplayPriorityBucket, getMissingVitalNames, getPriorityLabel, hasValue } from '../utils/patientData'
import { formatDateTime } from '../utils/formatters'
import '../styles/patient.css'

const PRIORITY_CHOICES = ['high', 'medium', 'low', 'insufficient']

export default function StaffReview() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { sortedPatients, activeStaff, applyStaffReview } = useTriage()

  const queryPatientId = searchParams.get('patient')
  const [selectedId, setSelectedId] = useState(
    queryPatientId ||
      sortedPatients.find((p) => p.needsReassessment)?.id ||
      sortedPatients[0]?.id ||
      ''
  )
  const [search, setSearch] = useState('')
  const [selectedPriority, setSelectedPriority] = useState('high')
  const [reason, setReason] = useState('')
  const [staffMember, setStaffMember] = useState(activeStaff)
  const [formError, setFormError] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (queryPatientId) setSelectedId(queryPatientId)
  }, [queryPatientId])

  useEffect(() => {
    setStaffMember(activeStaff)
  }, [activeStaff])

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = [...sortedPatients].sort((a, b) => {
      if (Boolean(a.needsReassessment) !== Boolean(b.needsReassessment)) {
        return a.needsReassessment ? -1 : 1
      }
      return 0
    })
    if (!q) return base
    return base.filter(
      (p) =>
        String(p.id || '').toLowerCase().includes(q) ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.complaint || '').toLowerCase().includes(q)
    )
  }, [sortedPatients, search])

  const patient = useMemo(
    () => sortedPatients.find((p) => p.id === selectedId) || sortedPatients[0] || null,
    [sortedPatients, selectedId]
  )

  useEffect(() => {
    if (!patient) return
    setSelectedPriority(getDisplayPriorityBucket(patient))
    setReason('')
    setFormError('')
  }, [patient?.id])

  const handleSelect = (id) => {
    setSelectedId(id)
    setSearchParams({ patient: id })
  }

  const handleValidate = (e) => {
    e.preventDefault()
    if (!patient) return
    if (!reason.trim() || reason.trim().length < 5) {
      setFormError('Enter a brief reason (at least 5 characters) for the audit record.')
      return
    }
    setFormError('')
    setConfirmOpen(true)
  }

  const handleCommit = () => {
    if (!patient) return
    applyStaffReview({
      patientId: patient.id,
      selectedPriority,
      reason: reason.trim(),
      staffMember,
    })
    setConfirmOpen(false)
    setReason('')
  }

  const missingVitals = patient ? getMissingVitalNames(patient.vitals) : []

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Staff Review</h2>
          <p className="page-subtitle">
            Confirm or override suggested priority. Final priority decisions remain under qualified staff control.
          </p>
        </div>
        <Link to="/audit" className="btn btn-secondary">
          Audit History
        </Link>
      </div>

      <div className="workspace-split">
        <aside className="selector-pane" aria-label="Select patient for review">
          <div className="selector-search">
            <input
              type="text"
              className="form-control"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Patient ID or complaint"
              aria-label="Search patients for review"
            />
          </div>
          <div className="selector-list">
            {filteredList.length === 0 ? (
              <div className="empty-state">No matching patients.</div>
            ) : (
              filteredList.map((p) => {
                const selected = p.id === patient?.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelect(p.id)}
                    className={`selector-item${selected ? ' selected' : ''}${
                      !selected && p.needsReassessment ? ' alert' : ''
                    }`}
                  >
                    <div className="selector-item-top">
                      <span className="mono" style={{ fontWeight: 700, color: '#23415B' }}>
                        {p.id}
                      </span>
                      {p.needsReassessment && (
                        <span style={{ color: '#A56A1D', fontWeight: 600 }}>Reassess</span>
                      )}
                    </div>
                    <div className="selector-item-name">{p.name}</div>
                    <div className="selector-item-sub">{p.complaint}</div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        <div className="content-sheet">
          {!patient ? (
            <div className="empty-state">Select a patient record to review.</div>
          ) : (
            <>
              <section className="sheet-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ fontWeight: 700, color: '#23415B' }}>
                        {patient.id}
                      </span>
                      <PriorityBadge level={getDisplayPriorityBucket(patient)} />
                    </div>
                    <h3 className="section-heading" style={{ marginTop: 4 }}>{patient.name}</h3>
                    <p style={{ fontSize: 13, marginTop: 2 }}>{patient.complaint}</p>
                    <p style={{ fontSize: 12, color: '#707B85', marginTop: 2 }}>
                      Age: {hasValue(patient.age) ? patient.age : 'UNKNOWN'} · Sex:{' '}
                      {hasValue(patient.sex) ? patient.sex : 'UNKNOWN'} · Arrived{' '}
                      {formatDateTime(patient.registeredAt)}
                    </p>
                  </div>
                  <Link to={`/patients/${patient.id}`} className="link-btn">
                    View full record
                  </Link>
                </div>

                {missingVitals.length > 0 && (
                  <div className="notice notice-warning" style={{ marginTop: 12 }}>
                    <strong>Missing vital signs:</strong> {missingVitals.join(', ')}. Never assume missing values are normal.
                  </div>
                )}

                {patient.staffOverride && (
                  <div className="notice notice-info" style={{ marginTop: 12 }}>
                    <strong>Previous staff decision:</strong>{' '}
                    {getPriorityLabel(patient.staffOverride.priority)} — “{patient.staffOverride.reason}” (
                    {patient.staffOverride.staffMember}, {formatDateTime(patient.staffOverride.timestamp)})
                  </div>
                )}
              </section>

              <section className="sheet-section">
                <h3 className="section-heading" style={{ marginBottom: 8 }}>
                  Recorded Vital Signs
                </h3>
                <VitalSigns vitals={patient.vitals} />
              </section>

              <form onSubmit={handleValidate} className="sheet-section" noValidate>
                <h3 className="section-heading" style={{ marginBottom: 10 }}>
                  Final Staff Decision
                </h3>

                {formError && (
                  <div className="notice notice-error" style={{ marginBottom: 12 }}>
                    {formError}
                  </div>
                )}

                <fieldset style={{ marginBottom: 14 }}>
                  <legend className="form-label">
                    Staff-Selected Priority <span style={{ color: '#B93838' }}>*</span>
                  </legend>
                  <div className="radio-grid">
                    {PRIORITY_CHOICES.map((lvl) => {
                      const checked = selectedPriority === lvl
                      return (
                        <label
                          key={lvl}
                          className={`radio-option${checked ? ' selected' : ''}`}
                        >
                          <input
                            type="radio"
                            name="staff-priority"
                            value={lvl}
                            checked={checked}
                            onChange={() => setSelectedPriority(lvl)}
                          />
                          <span>{getPriorityLabel(lvl)}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>

                <div className="form-grid-2">
                  <div>
                    <label htmlFor="rev-staff" className="form-label">
                      Staff Member <span style={{ color: '#B93838' }}>*</span>
                    </label>
                    <select
                      id="rev-staff"
                      className="form-control"
                      value={staffMember}
                      onChange={(e) => setStaffMember(e.target.value)}
                    >
                      {DEMO_STAFF_MEMBERS.map((member) => (
                        <option key={member} value={member}>
                          {member}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rev-reason" className="form-label">
                      Reason for Decision / Override <span style={{ color: '#B93838' }}>*</span>
                    </label>
                    <textarea
                      id="rev-reason"
                      rows={2}
                      className="form-control"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Brief rationale logged to Audit History"
                      required
                    />
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary">
                    Confirm Staff Decision
                  </button>
                </div>
              </form>

              <Modal
                isOpen={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                title="Confirm Staff Decision"
                subtitle={`Appends permanently to Audit History for ${patient.id}.`}
                footer={
                  <>
                    <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
                      Cancel
                    </button>
                    <button type="button" className="btn btn-primary" onClick={handleCommit}>
                      Confirm Staff Decision
                    </button>
                  </>
                }
              >
                <dl className="kv-list">
                  <dt>Patient</dt>
                  <dd>{patient.id} — {patient.name}</dd>
                  <dt>Previous Priority</dt>
                  <dd><PriorityBadge level={patient.suggestedPriority} /></dd>
                  <dt>Staff Decision</dt>
                  <dd><PriorityBadge level={selectedPriority} /></dd>
                  <dt>Reason</dt>
                  <dd>{reason}</dd>
                  <dt>Staff Member</dt>
                  <dd>{staffMember}</dd>
                </dl>
              </Modal>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
