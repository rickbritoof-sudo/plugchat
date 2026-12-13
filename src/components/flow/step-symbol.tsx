import type { ReactNode } from "react"

const tones = {
  trigger: "bg-brand-subtle text-on-brand-subtle",
  condition: "bg-warning-subtle text-warning",
  action: "bg-success-subtle text-success",
}

/** Keep step types recognizable between the overview and the editor. */
export function StepSymbol({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return <span className={`grid size-7 shrink-0 place-items-center rounded-lg [&_svg]:size-4 ${tones[tone]}`}>{children}</span>
}
