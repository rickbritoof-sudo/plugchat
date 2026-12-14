"use client"

// The field with its provenance. Every input in the dialog wears a badge saying where the
// value came from — typed by the owner, read from a file, shaped by the sector, taken from the
// logo, or answered by the text door. A value without a badge is a default nobody claimed.
//
// The badge is not decoration: it is the only way the owner can tell "I wrote this" from "a
// document said this" before pressing Save.

import type { ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { OpsPill } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import type { Fonte, Origem } from "@/lib/estudio/derivar"

/** The pill itself. `fonte` is passed, not a label: the translation lives in the message file. */
export function SeloOrigem({ origem }: { origem: Origem | undefined }) {
  const { t } = useT()
  if (!origem) return null
  const mapa: Record<Fonte, { texto: string; tone: "neutral" | "blue" | "amber" | "green" }> = {
    manual: { texto: t.estudio.srcManual, tone: "neutral" },
    arquivo: { texto: t.estudio.srcFile, tone: "green" },
    ia: { texto: t.estudio.srcIA, tone: "blue" },
    setor: { texto: t.estudio.srcSector, tone: "amber" },
    logo: { texto: t.estudio.srcLogo, tone: "amber" },
    heuristica: { texto: t.estudio.srcAuto, tone: "neutral" },
  }
  const selo = mapa[origem.fonte]
  if (!selo) return null
  return (
    <OpsPill tone={selo.tone} title={origem.nota ?? undefined}>
      {selo.texto}
    </OpsPill>
  )
}

export function Campo({
  label,
  hint,
  origem,
  children,
}: {
  label: string
  hint?: string
  origem?: Origem
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Label>{label}</Label>
        <SeloOrigem origem={origem} />
      </div>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Hex field with the picker in front: the picker cannot produce a partial value. */
export function Cor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-card p-0.5"
          aria-label={label}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value.slice(0, 7))} className="font-mono" />
      </div>
    </div>
  )
}
