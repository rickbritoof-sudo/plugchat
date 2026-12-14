"use client"

// Adapt: the same text and the same photo on another canvas.
//
// Nothing is generated here. The list shows pieces that already have text and a photo, and
// the card copies both into a new job. That is why the screen never says "this costs a
// piece": no door is called, so the monthly ceiling is not debited.

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"
import { ArrowRightIcon, ImageIcon, RepeatIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useT } from "@/components/i18n"
import { FORMATOS, componivel, type Marca } from "@/lib/brand-contract"
import { accountLabel } from "@/lib/account-label"
import { fmt } from "@/lib/i18n/locale"
import type { JobResumo } from "@/server/estudio/jobs"
import { adaptarAction } from "../acoes"
import { nomeDoFormato } from "../estudio-peca"

/** Feed, print — every canvas a piece can be drawn on, in catalogue order. */
const DESTINOS = Object.values(FORMATOS).filter(componivel)

export function EstudioAdaptar({ kit, jobs }: { kit: Marca; jobs: JobResumo[] }) {
  const { t } = useT()
  const router = useRouter()
  const [alvos, setAlvos] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  const [abrindo, setAbrindo] = useState<string | null>(null)

  const adaptar = (job: JobResumo) => {
    const alvo = alvos[job.id] ?? DESTINOS.find((f) => f.id !== job.format)?.id
    if (!alvo) return
    setAbrindo(job.id)
    start(async () => {
      const r = await adaptarAction({ jobId: job.id, brandKitId: kit.id, format: alvo })
      if (!r.ok) {
        toast.error(r.error)
        setAbrindo(null)
        return
      }
      toast.success(fmt(t.estudio.adaptDone, { formato: nomeDoFormato(alvo, t) }))
      router.push(`/estudio/${kit.id}?job=${r.job.id}`)
    })
  }

  return (
    <div className="grid gap-4">
      <aside className="workspace-surface grid gap-2 p-4">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.brandTitle}</p>
        <p className="text-base font-bold">{kit.name}</p>
        {kit.tone && <p className="text-sm text-muted-foreground">{kit.tone}</p>}
        <p className="text-xs text-muted-foreground">{t.estudio.adaptCost}</p>
      </aside>

      {!jobs.length ? (
        <div className="workspace-surface grid justify-items-center gap-2 px-4 py-12 text-center">
          <RepeatIcon className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{t.estudio.adaptEmptyTitle}</p>
          <p className="max-w-[52ch] text-xs text-muted-foreground">{t.estudio.adaptEmptyText}</p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] items-start gap-4">
          {jobs.map((job) => {
            const destinos = DESTINOS.filter((f) => f.id !== job.format)
            const alvo = alvos[job.id] ?? destinos[0]?.id ?? ""
            const headline = job.copy?.slides[0]?.headline || job.copy?.headline || job.idea
            return (
              <article key={job.id} className="workspace-surface grid gap-3 p-3">
                <div className="relative overflow-hidden rounded-lg bg-muted" style={{ aspectRatio: "4 / 5" }}>
                  {job.media[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a stored piece photo, not an optimizable page asset
                    <img src={job.media[0]} alt="" className="size-full object-cover" />
                  ) : (
                    <ImageIcon className="absolute inset-0 m-auto size-6 text-muted-foreground" aria-hidden />
                  )}
                  <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-semibold">
                    {nomeDoFormato(job.format, t)}
                  </span>
                </div>

                <div className="grid gap-1">
                  <p className="line-clamp-2 text-sm font-bold">{headline}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {job.copy?.caption ? job.copy.caption.slice(0, 90) : job.idea}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/estudio/${kit.id}?job=${job.id}`}
                    className="text-xs underline underline-offset-2 hover:text-foreground"
                  >
                    {t.estudio.adaptOpen}
                  </Link>
                </div>

                <div className="grid gap-1.5 border-t border-border pt-2">
                  <label htmlFor={`alvo-${job.id}`} className="text-xs font-medium text-muted-foreground">
                    {t.estudio.adaptTarget}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      id={`alvo-${job.id}`}
                      className="min-h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-xs"
                      value={alvo}
                      onChange={(e) => setAlvos((a) => ({ ...a, [job.id]: e.target.value }))}
                    >
                      {destinos.map((f) => (
                        <option key={f.id} value={f.id}>{nomeDoFormato(f.id, t)}</option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      loading={pending && abrindo === job.id}
                      disabled={pending || !alvo}
                      onClick={() => adaptar(job)}
                    >
                      <ArrowRightIcon />
                      {t.estudio.adaptButton}
                    </Button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <p className="text-xs text-muted-foreground">{accountLabel(kit.instagram_handle ?? "", "instagram")}</p>
    </div>
  )
}
