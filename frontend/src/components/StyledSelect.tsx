import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface StyledSelectOption {
  value: string
  label: string
  disabled?: boolean
}

interface StyledSelectProps {
  value: string
  options: StyledSelectOption[]
  onChange: (value: string) => void
  ariaLabel: string
  id?: string
  disabled?: boolean
  className?: string
  triggerClassName?: string
  menuClassName?: string
  menuPlacement?: 'start' | 'end' | 'center'
}

export default function StyledSelect({
  value,
  options,
  onChange,
  ariaLabel,
  id,
  disabled = false,
  className = '',
  triggerClassName = '',
  menuClassName = '',
  menuPlacement = 'start',
}: StyledSelectProps) {
  const generatedId = useId()
  const menuId = id ?? `select-${generatedId}`
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(selectedIndex)
  const selected = options.find((option) => option.value === value)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    optionRefs.current[activeIndex]?.focus()
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [activeIndex, open])

  function selectOption(index: number) {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function moveActive(delta: number) {
    setActiveIndex((index) => {
      let next = index
      for (let step = 0; step < options.length; step += 1) {
        next = (next + delta + options.length) % options.length
        if (!options[next]?.disabled) return next
      }
      return index
    })
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(selectedIndex)
      setOpen(true)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      setActiveIndex(selectedIndex)
      setOpen((current) => !current)
    } else if (event.key === 'Escape') setOpen(false)
  }

  function onOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveActive(event.key === 'ArrowDown' ? 1 : -1)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const next = event.key === 'Home' ? 0 : options.length - 1
      setActiveIndex(next)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectOption(index)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
  }

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="listbox"
        disabled={disabled || options.length === 0}
        onClick={() => { setActiveIndex(selectedIndex); setOpen((current) => !current) }}
        onKeyDown={onTriggerKeyDown}
        className={`inline-flex min-w-0 items-center gap-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-fuchsia-300/45 disabled:cursor-not-allowed disabled:opacity-50 ${triggerClassName}`}
      >
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? 'Selecione'}</span>
        <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-current opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div
        id={menuId}
        role="listbox"
        aria-label={ariaLabel}
        className={`absolute top-[calc(100%+8px)] z-[120] max-h-60 min-w-full overflow-y-auto rounded-xl border border-fuchsia-300/20 bg-[#160d22]/[.98] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,.55)] backdrop-blur-xl party-scroll ${menuPlacement === 'end' ? 'right-0' : menuPlacement === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0'} ${menuClassName}`}
      >
        {options.map((option, index) => <button
          key={option.value}
          ref={(node) => { optionRefs.current[index] = node }}
          type="button"
          role="option"
          aria-selected={value === option.value}
          disabled={option.disabled}
          onClick={() => selectOption(index)}
          onKeyDown={(event) => onOptionKeyDown(event, index)}
          onMouseEnter={() => setActiveIndex(index)}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs transition ${value === option.value ? 'bg-fuchsia-400/15 font-semibold text-fuchsia-100' : 'text-white/70 hover:bg-white/[.07] hover:text-white'} ${activeIndex === index ? 'ring-1 ring-inset ring-fuchsia-300/20' : ''} disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <span className="min-w-0 flex-1 truncate">{option.label}</span>
          {value === option.value && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-200" />}
        </button>)}
      </div>}
    </div>
  )
}
