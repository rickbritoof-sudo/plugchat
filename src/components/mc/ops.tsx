import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

const TONE = {
  neutral: "border-border bg-transparent text-muted-foreground",
  blue: "border-brand/25 bg-brand-subtle text-on-brand-subtle",
  amber: "border-warning/25 bg-warning-subtle text-warning",
  green: "border-success/25 bg-success-subtle text-success",
  red: "border-destructive/25 bg-danger-subtle text-destructive",
} as const

export type OpsTone = keyof typeof TONE

/**
 * Hairline card: white surface, one 1px rule, no shadow. The rule is the only
 * separation, so the panel never competes with the page background.
 */
export function OpsPanel({
  title,
  meta,
  tone,
  id,
  action,
  children,
  className,
}: {
  title: string
  /** Small right-aligned counter or state, one line. */
  meta?: ReactNode
  /** Tints only the header band; the body stays white. */
  tone?: OpsTone
  /** Anchor for aria-labelledby, also the scroll target. */
  id?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <section id={id} aria-labelledby={headingId} className={cn("workspace-surface overflow-hidden", className)}>
      <header
        className={cn(
          "flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border px-4 py-3 sm:px-5",
          tone === "amber" && "border-warning/20 bg-warning-subtle",
          tone === "red" && "border-destructive/20 bg-danger-subtle",
          tone === "green" && "border-success/20 bg-success-subtle",
        )}
      >
        <h2 id={headingId} className="min-w-0 text-base leading-tight font-semibold wrap-anywhere text-foreground">
          {title}
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
          {meta && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}
          {action}
        </div>
      </header>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  )
}

/** Titled block without a card: section heading over a hairline. For grids of cards
    and canvas surfaces, where a second border would box the content twice. */
export function OpsSection({
  id,
  title,
  meta,
  level = 2,
  action,
  children,
  className,
}: {
  id?: string
  title: string
  meta?: ReactNode
  level?: 2 | 3
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  const headingId = id ? `${id}-title` : undefined
  const Heading = level === 2 ? "h2" : "h3"
  return (
    <section id={id} aria-labelledby={headingId} className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-border pb-2">
        <Heading id={headingId} className="text-base leading-snug font-semibold wrap-anywhere">
          {title}
        </Heading>
        <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
          {meta && <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>}
          {action}
        </div>
      </div>
      {children}
    </section>
  )
}

/** Header stat: a number with a quiet label, separated by a hairline. */
export function OpsStat({ label, value, tone }: { label: string; value: ReactNode; tone?: OpsTone }) {
  return (
    <div className="grid min-w-0 flex-1 basis-36 content-between gap-1 px-3.5 py-3">
      <span className="text-xs leading-snug font-medium wrap-anywhere text-muted-foreground">{label}</span>
      <span
        className={cn(
          "font-heading text-xl leading-tight font-semibold tabular-nums wrap-anywhere",
          tone === "red" && "text-destructive",
          tone === "amber" && "text-warning",
          tone === "green" && "text-success",
          tone === "blue" && "text-on-brand-subtle",
        )}
      >
        {value}
      </span>
    </div>
  )
}

/** Stat strip: hairline dividers instead of separate cards. Stacks below `sm`. */
export function OpsStats({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:flex sm:flex-wrap sm:divide-x sm:divide-y-0",
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Tinted state pill. Same shape everywhere; only the tone changes. */
export function OpsPill({
  tone = "neutral",
  title,
  children,
  className,
}: {
  tone?: OpsTone
  title?: string
  children: ReactNode
  className?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-normal font-medium whitespace-normal wrap-anywhere",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** A row inside a panel: hairline bottom rule, last row clean. */
export function OpsRow({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cn("border-b border-border py-2.5 text-sm last:border-0 last:pb-0 first:pt-0", className)}>{children}</li>
}

/** Quiet empty state that keeps the panel's height stable. */
export function OpsEmpty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-subtle/60 px-3 py-2.5 text-sm text-muted-foreground">{children}</p>
}
