import { useEffect, useRef, useState } from 'react'

interface GlassSelectProps {
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export function GlassSelect({ options, value, onChange, placeholder }: GlassSelectProps) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const selectedLabel = options.find((o) => o.value === value)?.label ?? placeholder ?? value

  const filtered = filter
    ? options.filter((o) => o.label.toLowerCase().includes(filter.toLowerCase()))
    : options

  return (
    <div ref={containerRef} className="glass-select">
      <button
        type="button"
        className="glass-select-trigger glass-surface"
        onClick={() => {
          setOpen(!open)
          setFilter('')
        }}
      >
        <span className="glass-select-value">{selectedLabel}</span>
        <svg
          aria-hidden="true"
          className={`glass-select-chevron ${open ? 'open' : ''}`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div className="glass-select-dropdown glass-surface">
          <div className="glass-select-search">
            <input
              ref={inputRef}
              type="text"
              placeholder="Search..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <div className="glass-select-options">
            {filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`glass-select-option ${opt.value === value ? 'selected' : ''}`}
                onClick={() => {
                  onChange(opt.value)
                  setOpen(false)
                }}
              >
                {opt.label}
              </button>
            ))}
            {filtered.length === 0 && <div className="glass-select-empty">No results</div>}
          </div>
        </div>
      )}
    </div>
  )
}
