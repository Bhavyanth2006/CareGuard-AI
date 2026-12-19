import React from 'react'

export default function StatsCard({
  title,
  value,
  tone = 'default',
  onClick,
  active = false,
}) {
  const valueColors = {
    default: 'text-[#18324B]',
    critical: 'text-[#B42318]',
    warning: 'text-[#9A5B13]',
    normal: 'text-[#1E6B45]',
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative w-full px-5 py-4 text-left transition-colors focus:outline-none focus:bg-[#EFF4F8] ${
        active ? 'bg-[#EFF4F8]' : 'bg-white hover:bg-[#F7F8FA]'
      }`}
    >
      {active && (
        <span
          className="absolute inset-x-0 bottom-0 h-[2px] bg-[#18324B]"
          aria-hidden="true"
        />
      )}
      <p className="text-xs text-[#52606D]">{title}</p>
      <p
        className={`mt-1 text-2xl font-semibold leading-tight tabular-nums ${
          valueColors[tone] || valueColors.default
        }`}
      >
        {value}
      </p>
    </button>
  )
}
