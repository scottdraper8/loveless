import { type ComponentType, useRef } from 'react'
import { SLIDE_TRANSITION, useSlidingIndicator } from '~/lib/useSlidingIndicator'

export interface NeuToggleOption<T extends string> {
  value: T
  label: string
  icon?: ComponentType<{ className?: string }>
}

interface NeuToggleProps<T extends string> {
  options: NeuToggleOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
}

export function NeuToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: NeuToggleProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const ind = useSlidingIndicator(containerRef, [value])

  return (
    <div
      ref={containerRef}
      className="neu-toggle neu-well"
      role="radiogroup"
      aria-label={ariaLabel}
    >
      <div
        className="neu-toggle-indicator"
        style={{
          left: ind.left,
          top: ind.top,
          width: ind.width,
          height: ind.height,
          transition: ind.ready ? SLIDE_TRANSITION : 'none',
        }}
      />
      {options.map((opt) => {
        const isActive = value === opt.value
        if (opt.icon) {
          const Icon = opt.icon
          return (
            <button
              key={opt.value}
              type="button"
              data-active={isActive || undefined}
              aria-pressed={isActive}
              aria-label={opt.label}
              onClick={() => onChange(opt.value)}
              className={`neu-toggle-btn neu-toggle-icon ${isActive ? 'active' : ''}`}
            >
              <Icon className={`neu-toggle-svg ${isActive ? 'on-accent' : ''}`} />
            </button>
          )
        }
        return (
          <button
            key={opt.value}
            type="button"
            data-active={isActive || undefined}
            onClick={() => onChange(opt.value)}
            className={`neu-toggle-btn neu-toggle-label ${isActive ? 'active' : ''}`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
