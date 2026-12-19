import React, { useEffect, useState } from 'react'
import { Menu, Plus } from 'lucide-react'
import { DEMO_STAFF_MEMBERS } from '../data/mockPatients'

function formatShortStaff(full) {
  const idx = full.indexOf('(')
  return idx > 0 ? full.slice(0, idx).trim() : full
}

export default function Navbar({
  onMenuClick,
  activeStaff,
  onChangeStaff,
}) {
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  const dateLabel = now.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  const timeLabel = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <header className="sticky top-0 z-30 h-14 w-full border-b border-[#12263A] bg-[#18324B] text-white">
      <div className="flex h-full items-center justify-between gap-4 px-4 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onMenuClick}
            className="rounded p-1.5 text-slate-200 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/40 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-white text-[#18324B]">
              <Plus className="h-4 w-4 stroke-[3]" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">
              CareGuard AI
            </span>
          </div>

          <span className="hidden h-4 w-px bg-white/25 sm:inline-block" aria-hidden="true" />

          <h1 className="hidden truncate text-sm text-slate-100 sm:block">
            Emergency Department
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <div className="hidden items-center gap-2 text-xs text-slate-200 tabular-nums md:flex">
            <span>{dateLabel}</span>
            <span className="text-white/30">·</span>
            <span className="font-medium text-white">{timeLabel}</span>
          </div>

          <span className="hidden h-4 w-px bg-white/25 md:inline-block" aria-hidden="true" />

          <div>
            <label htmlFor="active-staff-select" className="sr-only">
              Staff profile
            </label>
            <select
              id="active-staff-select"
              value={activeStaff}
              onChange={(e) => onChangeStaff(e.target.value)}
              title="Active staff profile (demo)"
              className="max-w-[130px] cursor-pointer rounded border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-white/40 sm:max-w-[190px]"
            >
              {DEMO_STAFF_MEMBERS.map((member) => (
                <option key={member} value={member} className="bg-white text-[#263238]">
                  {formatShortStaff(member)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </header>
  )
}
