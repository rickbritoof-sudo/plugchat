"use client"

// A pager for a piece with more than one slide, or for anything else that shows one page at a
// time. The page count is a prop because the piece decides it: three slides for a carousel, one
// for a flyer. The component never stores geometry — it only says which page is on screen and
// lets the keyboard walk through them.

import { useId, useState, type KeyboardEvent, type ReactNode } from "react"

export type CarrosselProps = {
  /** How many pages exist. One page renders the slide without dots. */
  pageCount?: number
  /** Controlled page. Omit to let the component keep the page itself. */
  index?: number
  defaultIndex?: number
  onIndexChange?: (index: number) => void
  /** Accessible name of the carousel region. */
  label: string
  /** "Slide 2 of 4" in the page's language. Used on the dots and on the live region. */
  pageLabel: (n: number, total: number) => string
  className?: string
  children: ReactNode
}

function clamp(n: number, max: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.min(Math.max(Math.trunc(n), 0), Math.max(0, max))
}

export function Carrossel({
  pageCount = 3,
  index,
  defaultIndex = 0,
  onIndexChange,
  label,
  pageLabel,
  className,
  children,
}: CarrosselProps) {
  const total = Math.max(1, Math.trunc(pageCount))
  const [proprio, setProprio] = useState(() => clamp(defaultIndex, total - 1))
  const controlado = index !== undefined
  const atual = clamp(controlado ? (index as number) : proprio, total - 1)
  const idStatus = useId()

  function irPara(destino: number) {
    const proximo = clamp(destino, total - 1)
    if (proximo === atual) return
    if (!controlado) setProprio(proximo)
    onIndexChange?.(proximo)
  }

  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
    if (total < 2) return
    const mapa: Record<string, number> = {
      ArrowRight: atual + 1,
      ArrowLeft: atual - 1,
      PageDown: atual + 1,
      PageUp: atual - 1,
      Home: 0,
      End: total - 1,
    }
    const destino = mapa[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    irPara(destino)
  }

  return (
    <div
      role="group"
      aria-roledescription="carrossel"
      aria-label={label}
      tabIndex={total > 1 ? 0 : undefined}
      onKeyDown={aoTeclar}
      className={className}
    >
      <div role="group" aria-roledescription="slide" aria-label={pageLabel(atual + 1, total)}>
        {children}
      </div>

      <p id={idStatus} aria-live="polite" className="sr-only">
        {pageLabel(atual + 1, total)}
      </p>

      {total > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {Array.from({ length: total }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => irPara(i)}
              aria-current={i === atual ? "true" : undefined}
              aria-controls={idStatus}
              aria-label={pageLabel(i + 1, total)}
              className="size-6 rounded-full text-xs font-medium text-muted-foreground data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"
              data-on={i === atual}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
