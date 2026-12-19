import React, { useMemo } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatDateTime } from '../utils/formatters'

const TREND_PARAMETERS = [
  {
    key: 'spo2',
    title: 'SpO2',
    unit: '%',
    color: '#0284c7',
    references: [
      { value: 95, label: '95% demo ref', color: '#d97706' },
      { value: 92, label: '92% demo ref', color: '#dc2626' },
    ],
    domain: ([dataMin, dataMax]) => [
      Math.max(40, Math.floor(Math.min(dataMin, 90) - 2)),
      Math.min(100, Math.ceil(Math.max(dataMax, 98) + 2)),
    ],
  },
  {
    key: 'respiratory_rate',
    title: 'Respiratory rate',
    unit: 'breaths/min',
    color: '#0f766e',
    references: [
      { value: 12, label: '12 demo ref', color: '#d97706' },
      { value: 20, label: '20 demo ref', color: '#d97706' },
      { value: 25, label: '25 demo ref', color: '#dc2626' },
    ],
    domain: ([dataMin, dataMax]) => [
      Math.max(0, Math.floor(Math.min(dataMin, 10) - 2)),
      Math.ceil(Math.max(dataMax, 26) + 2),
    ],
  },
  {
    key: 'pulse',
    title: 'Pulse',
    unit: 'bpm',
    color: '#7c3aed',
    references: [
      { value: 50, label: '50 demo ref', color: '#d97706' },
      { value: 100, label: '100 demo ref', color: '#d97706' },
      { value: 130, label: '130 demo ref', color: '#dc2626' },
    ],
    domain: ([dataMin, dataMax]) => [
      Math.max(0, Math.floor(Math.min(dataMin, 45) - 5)),
      Math.ceil(Math.max(dataMax, 110) + 10),
    ],
  },
  {
    key: 'systolic_bp',
    title: 'Systolic blood pressure',
    unit: 'mmHg',
    color: '#2563eb',
    references: [
      { value: 90, label: '90 demo ref', color: '#dc2626' },
      { value: 100, label: '100 demo ref', color: '#d97706' },
      { value: 160, label: '160 demo ref', color: '#d97706' },
    ],
    domain: ([dataMin, dataMax]) => [
      Math.max(20, Math.floor(Math.min(dataMin, 85) - 5)),
      Math.ceil(Math.max(dataMax, 165) + 10),
    ],
  },
  {
    key: 'temperature',
    title: 'Temperature',
    unit: '°C',
    color: '#ea580c',
    references: [
      { value: 36.0, label: '36.0 demo ref', color: '#d97706' },
      { value: 38.0, label: '38.0 demo ref', color: '#d97706' },
      { value: 39.5, label: '39.5 demo ref', color: '#dc2626' },
    ],
    domain: ([dataMin, dataMax]) => [
      Math.max(30, Number((Math.min(dataMin, 35.5) - 0.5).toFixed(1))),
      Math.min(44, Number((Math.max(dataMax, 38.5) + 0.5).toFixed(1))),
    ],
  },
]

function toNumericOrNull(val) {
  if (val === null || val === undefined || val === '') return null
  const num = Number(val)
  return Number.isFinite(num) ? num : null
}

function formatAxisTime(iso) {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return String(iso)
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function CustomTooltip({ active, payload, unit }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null
  const row = payload[0]?.payload
  if (!row) return null
  const rawVal = payload[0]?.value
  const hasVal = rawVal !== null && rawVal !== undefined

  return (
    <div
      style={{
        background: 'var(--surface, #ffffff)',
        border: '1px solid var(--border, #d8dee6)',
        borderRadius: '8px',
        padding: '8px 10px',
        fontSize: '12px',
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: '2px' }}>
        {formatDateTime(row.recorded_at)}
      </div>
      <div className="tabular">
        {hasVal ? `${rawVal} ${unit}` : 'Not recorded (missing)'}
      </div>
    </div>
  )
}

export default function VitalTrendChart({ readings = [], patientId }) {
  const chartData = useMemo(() => {
    const sorted = [...readings].sort((a, b) => {
      const ta = new Date(a?.recorded_at || 0).getTime()
      const tb = new Date(b?.recorded_at || 0).getTime()
      return ta - tb
    })
    return sorted.map((r) => ({
      recorded_at: r.recorded_at || '',
      label: formatAxisTime(r.recorded_at),
      spo2: toNumericOrNull(r.spo2),
      respiratory_rate: toNumericOrNull(r.respiratory_rate),
      pulse: toNumericOrNull(r.pulse),
      systolic_bp: toNumericOrNull(r.systolic_bp),
      temperature: toNumericOrNull(r.temperature),
    }))
  }, [readings])

  if (chartData.length === 0) {
    return (
      <div className="empty-state">
        No recorded vital readings available for {patientId || 'this patient'} yet.
      </div>
    )
  }

  return (
    <div>
      <p className="text-small text-muted mb-md">
        Dashed lines show <strong>illustrative demo reference</strong> bounds from the hackathon rule config (not universal clinical thresholds). Missing readings remain empty gaps (<code>connectNulls=false</code>) and are never plotted as zero.
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '16px',
        }}
      >
        {TREND_PARAMETERS.map((param) => {
          const observedValues = chartData
            .map((d) => d[param.key])
            .filter((v) => v !== null && v !== undefined)
          const missingCount = chartData.length - observedValues.length

          return (
            <div
              key={param.key}
              style={{
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: '10px',
                padding: '12px 14px',
                background: 'var(--surface, #ffffff)',
              }}
            >
              <div className="row-between mb-xs">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '14px' }}>
                    {param.title}
                  </div>
                  <div className="text-small text-muted">
                    Unit: {param.unit} · {observedValues.length} recorded
                    {missingCount > 0 ? ` · ${missingCount} missing` : ''}
                  </div>
                </div>
              </div>

              {observedValues.length < 2 ? (
                <div
                  className="text-small text-muted"
                  style={{
                    height: '180px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    gap: '4px',
                    borderRadius: '6px',
                    background: 'var(--bg-subtle, #f8fafc)',
                    padding: '12px',
                  }}
                >
                  <span>
                    At least 2 recorded observations are required to display a trend line.
                  </span>
                  <span className="tabular">
                    {observedValues.length === 1
                      ? `Latest recorded: ${observedValues[0]} ${param.unit}`
                      : 'Not recorded in current history'}
                  </span>
                </div>
              ) : (
                <div style={{ width: '100%', height: '180px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={chartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        tickMargin={6}
                      />
                      <YAxis
                        domain={param.domain}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        width={46}
                      />
                      <Tooltip content={<CustomTooltip unit={param.unit} />} />
                      {param.references.map((ref) => (
                        <ReferenceLine
                          key={`${param.key}-${ref.value}`}
                          y={ref.value}
                          stroke={ref.color}
                          strokeDasharray="4 4"
                          strokeOpacity={0.65}
                        />
                      ))}
                      <Line
                        type="monotone"
                        dataKey={param.key}
                        name={`${param.title} (${param.unit})`}
                        stroke={param.color}
                        strokeWidth={2}
                        connectNulls={false}
                        dot={{ r: 3.5, strokeWidth: 1.5, fill: '#ffffff' }}
                        activeDot={{ r: 5 }}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="text-small text-muted mt-xs" style={{ fontSize: '11px' }}>
                Illustrative demo reference:{' '}
                {param.references.map((r) => `${r.value} ${param.unit}`).join(', ')}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
