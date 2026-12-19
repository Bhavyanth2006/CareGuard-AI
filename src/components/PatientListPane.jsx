import React from 'react'
import { Search } from 'lucide-react'
import { getEffectivePriority, getPriorityMeta } from '../utils/priorityEngine'

export default function PatientListPane({
  patients,
  selectedId,
  onSelect,
  search,
  onSearchChange,
  showReviewedTag = false,
}) {
  return (
    <aside className="panel flex flex-col overflow-hidden lg:col-span-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-10.5rem)]">
      <div className="border-b border-[#DFE3E8] p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737D89]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search ID, name, complaint"
            aria-label="Search patients"
            className="input-field py-1.5 pl-9 text-sm"
          />
        </div>
      </div>

      <div className="max-h-64 divide-y divide-[#ECEFF2] overflow-y-auto lg:max-h-none lg:flex-1">
        {patients.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[#737D89]">No matching patients.</p>
        ) : (
          patients.map((p) => {
            const isSelected = p.id === selectedId
            const meta = getPriorityMeta(getEffectivePriority(p))
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p.id)}
                className={`block w-full border-l-[3px] px-3.5 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-l-[#18324B] bg-[#EFF4F8]'
                    : p.needsReassessment
                    ? 'border-l-[#C97A16] bg-white hover:bg-[#FFF8EB]/60'
                    : 'border-l-transparent bg-white hover:bg-[#F7F8FA]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} title={meta.label} />
                    <span className="font-mono text-xs font-medium text-[#52606D]">{p.id}</span>
                  </div>
                  {p.needsReassessment ? (
                    <span className="text-[11px] font-medium text-[#9A5B13]">Reassess</span>
                  ) : showReviewedTag && p.staffOverride ? (
                    <span className="text-[11px] text-[#737D89]">Reviewed</span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-sm font-medium text-[#263238]">{p.name}</p>
                <p className="truncate text-xs text-[#737D89]">{p.complaint}</p>
              </button>
            )
          })
        )}
      </div>
    </aside>
  )
}
