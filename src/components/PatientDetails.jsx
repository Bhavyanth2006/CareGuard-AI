import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { PriorityBadge, ReviewStatusBadge } from './PriorityBadge'
import {
  formatValue,
  getEffectivePriority,
  isRecorded,
} from '../utils/priorityEngine'
import { formatDateTime, formatRelativeTime } from '../utils/formatters'

export default function PatientDetails({ patient, isOpen, onClose }) {
  const navigate = useNavigate()

  useEffect(() => {
    if (!isOpen) return
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, onClose])

  if (!isOpen || !patient) return null

  const effectivePriority = getEffectivePriority(patient)
  const hasOverride = Boolean(patient.staffOverride)
  const vitals = patient.vitals || {}
  const missingVitals = patient.missingVitals || []

  const readings = [
    { label: 'Heart Rate', value: formatValue(vitals.heartRate, 'bpm'), recorded: isRecorded(vitals.heartRate) },
    { label: 'Blood Pressure', value: formatValue(vitals.bloodPressure, 'mmHg'), recorded: isRecorded(vitals.bloodPressure) },
    { label: 'Oxygen Saturation', value: formatValue(vitals.oxygenSaturation, '%'), recorded: isRecorded(vitals.oxygenSaturation) },
    { label: 'Temperature', value: formatValue(vitals.temperature, '°C'), recorded: isRecorded(vitals.temperature) },
  ]

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Patient details">
      <div
        className="fixed inset-0 bg-[#18324B]/30"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#DFE3E8] bg-white shadow-lg">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#DFE3E8] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-medium text-[#426B8A]">
                {patient.id}
              </span>
              <span className="text-[#CBD2D9]">·</span>
              <ReviewStatusBadge
                status={patient.staffReviewStatus}
                needsReassessment={patient.needsReassessment}
              />
            </div>
            <h2 className="mt-1 text-lg font-semibold text-[#263238] leading-snug">
              {patient.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#737D89]">
              Age: {isRecorded(patient.age) ? `${patient.age} years` : 'Not Recorded'} ·{' '}
              {isRecorded(patient.gender) ? patient.gender : 'Gender Not Recorded'} ·{' '}
              Updated {formatRelativeTime(patient.lastUpdated)}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#737D89] hover:bg-[#F1F3F6] hover:text-[#263238] focus:outline-none focus:ring-2 focus:ring-[#426B8A]"
            aria-label="Close patient details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 divide-y divide-[#ECEFF2] overflow-y-auto px-6">
          {patient.needsReassessment && patient.reassessmentAlert && (
            <div className="py-4">
              <div className="rounded-md border border-[#F0D5A8] bg-[#FFF8EB] px-3.5 py-2.5 text-xs text-[#6B3E0B]">
                <p className="font-semibold">Reassessment required</p>
                <p className="mt-0.5 leading-relaxed">{patient.reassessmentAlert.summary}</p>
              </div>
            </div>
          )}

          {/* Priority */}
          <div className="space-y-2.5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#737D89]">
                  {hasOverride ? 'Active staff decision' : 'Suggested urgency (simulated)'}
                </p>
                <div className="mt-1">
                  <PriorityBadge level={effectivePriority} />
                </div>
              </div>
              {hasOverride && patient.staffOverride.priority !== patient.suggestedPriority && (
                <div className="text-right">
                  <p className="text-xs text-[#737D89]">Suggested</p>
                  <div className="mt-1">
                    <PriorityBadge level={patient.suggestedPriority} compact />
                  </div>
                </div>
              )}
            </div>

            <p className="text-xs leading-relaxed text-[#52606D]">
              {patient.suggestionExplanation}
            </p>

            {patient.suggestionFactors && patient.suggestionFactors.length > 0 && (
              <details className="text-xs text-[#52606D]">
                <summary className="cursor-pointer font-medium text-[#426B8A] hover:text-[#18324B]">
                  View rule breakdown
                </summary>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {patient.suggestionFactors.map((factor, idx) => (
                    <li key={idx} className="leading-relaxed">
                      <span className="font-medium text-[#263238]">{factor.label}:</span>{' '}
                      {factor.detail}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {hasOverride && (
              <div className="border-l-2 border-[#426B8A] pl-3 text-xs">
                <p className="text-[#263238]">“{patient.staffOverride.reason}”</p>
                <p className="mt-0.5 text-[#737D89]">
                  {patient.staffOverride.staffMember} · {formatDateTime(patient.staffOverride.timestamp)}
                </p>
              </div>
            )}
          </div>

          {/* Complaint & Notes */}
          <div className="space-y-3 py-4">
            <div>
              <p className="text-xs text-[#737D89]">Main complaint</p>
              <p className="mt-0.5 text-sm font-medium text-[#263238]">{patient.complaint}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-[#737D89]">Medical history</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#263238]">
                  {isRecorded(patient.medicalHistory) ? patient.medicalHistory : 'Not Recorded'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#737D89]">Observations</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#263238]">
                  {isRecorded(patient.observations) ? patient.observations : 'Not Recorded'}
                </p>
              </div>
            </div>
          </div>

          {/* Latest Readings */}
          <div className="py-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-[#52606D]">Latest readings</p>
              {missingVitals.length > 0 && (
                <span className="text-xs text-[#9A5B13]">
                  {missingVitals.length} Not Recorded
                </span>
              )}
            </div>
            <dl className="divide-y divide-[#ECEFF2] border-y border-[#ECEFF2]">
              {readings.map(({ label, value, recorded }) => (
                <div key={label} className="flex items-center justify-between py-2 text-sm">
                  <dt className="text-xs text-[#52606D]">{label}</dt>
                  <dd
                    className={`tabular-nums ${
                      recorded ? 'font-medium text-[#263238]' : 'text-xs text-[#9A5B13]'
                    }`}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2.5 border-t border-[#DFE3E8] bg-[#F7F8FA] px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose?.()
              navigate(`/monitoring?patient=${patient.id}`)
            }}
            className="btn-secondary flex-1"
          >
            Update Readings
          </button>
          <button
            type="button"
            onClick={() => {
              onClose?.()
              navigate(`/review?patient=${patient.id}`)
            }}
            className="btn-primary flex-1"
          >
            Staff Review
          </button>
        </div>
      </aside>
    </div>
  )
}
