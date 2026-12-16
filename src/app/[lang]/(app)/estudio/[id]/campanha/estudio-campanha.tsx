"use client"

// Campanha: one idea answered for the three feed shapes at once.
//
// A campaign is not a format and not a new table. It is three jobs — one per width — each
// with its own copy, its own photo and its own JPEG. The screen says the price before the
// click because a campaign spends three pieces of the monthly ceiling, not one.

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { DownloadIcon, MegaphoneIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useT } from "@/components/i18n"
import { CAMPANHA_PECAS, FORMATOS, type Marca } from "@/lib/brand-contract"
import { fmt } from "@/lib/i18n/locale"
import type { JobCriado, Midia } from "@/server/estudio/jobs"
import { criarCampanhaAction, gerarArteAction } from "../acoes"
import { PecaCanvas, Preview, nomeDoArquivo } from "../estudio-peca"

export function EstudioCampanha({ kit, contaId, restantesIniciais, ideiaInicial }: {
  kit: Marca
  contaId: string
  restantesIniciais: number
  ideiaInicial: string
}) {
  const { t } = useT()
  const [ideia, setIdeia] = useState(ideiaInicial)
  const [jobs, setJobs] = useState<JobCriado[]>([])
  const [artes, setArtes] = useState<Record<string, Midia>>({})
  const [falhas, setFalhas] = useState<string[]>([])
  const [restantes, setRestantes] = useState(restantesIniciais)
  const [pending, start] = useTransition()
  const [desenhando, startArte] = useTransition()
  const [baixando, startBaixar] = useTransition()

  const criar = () =>
    start(async () => {
      if (!contaId) return
      const r = await criarCampanhaAction({ accountId: contaId, brandKitId: kit.id, ideia })
      if (!r.ok) {
        toast.error(r.code === "limit" ? fmt(t.estudio.campLimit, { left: restantes }) : r.error)
        return
      }
      setJobs(r.campanha.jobs)
      setFalhas(r.campanha.falhas)
      setRestantes(r.campanha.restantes)
      toast.success(fmt(t.estudio.campReady, { n: r.campanha.jobs.length }))
    })

  /** The photos are separate per width: a 4:5 frame and a 1.91:1 frame cannot share a shot. */
  const desenharTodas = () =>
    startArte(async () => {
      const respostas = await Promise.allSettled(jobs.map((j) => gerarArteAction({ jobId: j.id })))
      const novas: Record<string, Midia> = {}
      let falhou = 0
      respostas.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value.ok) novas[jobs[i].id] = r.value.media
        else falhou++
      })
      setArtes((a) => ({ ...a, ...novas }))
      if (falhou) toast.error(fmt(t.estudio.campArtFailed, { n: falhou }))
      else toast.success(t.estudio.artReady)
    })

  const baixar = (job: JobCriado) =>
    startBaixar(async () => {
      const foto = artes[job.id]?.[0] ?? null
      if (!job.copy || !foto) return
      try {
        const { compor } = await import("@/lib/estudio/compose")
        const blob = await compor({
          slide: job.copy.slides[0],
          foto,
          marca: kit,
          formato: FORMATOS[job.format] ?? FORMATOS["feed-4x5"],
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = nomeDoArquivo(`${kit.name}-${job.format}`, job.format)
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      } catch {
        toast.error(t.estudio.artError)
      }
    })

  return (
    <div className="grid gap-4">
      <aside className="workspace-surface grid gap-3 p-4">
        <div className="grid gap-1">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.brandTitle}</p>
          <p className="text-base font-bold">{kit.name}</p>
          {kit.tone && <p className="text-sm text-muted-foreground">{kit.tone}</p>}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="campanha-ideia">{t.estudio.campIdea}</Label>
          <Input
            id="campanha-ideia"
            value={ideia}
            maxLength={600}
            placeholder={t.estudio.campIdeaPlaceholder}
            onChange={(e) => setIdeia(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button loading={pending} disabled={pending || !contaId || ideia.trim().length < 3} onClick={criar}>
            <MegaphoneIcon />
            {pending ? t.estudio.campCreating : t.estudio.campCreate}
          </Button>
          {jobs.length > 0 && (
            <Button variant="outline" loading={desenhando} disabled={desenhando} onClick={desenharTodas}>
              <SparklesIcon />
              {t.estudio.campArtAll}
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          {fmt(t.estudio.campCost, { n: CAMPANHA_PECAS, left: restantes })}
        </p>
        <p className="text-xs text-muted-foreground">{t.estudio.campHint}</p>

        {falhas.length > 0 && (
          <ul className="grid gap-1 text-xs text-destructive">
            {falhas.map((f) => <li key={f}>{f}</li>)}
          </ul>
        )}
      </aside>

      {!jobs.length ? (
        <div className="workspace-surface grid justify-items-center gap-2 px-4 py-12 text-center">
          <MegaphoneIcon className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{t.estudio.campEmptyTitle}</p>
          <p className="max-w-[52ch] text-xs text-muted-foreground">{t.estudio.campEmptyText}</p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start gap-4">
          {jobs.map((job) => {
            const formato = FORMATOS[job.format] ?? FORMATOS["feed-4x5"]
            const foto = artes[job.id]?.[0] ?? null
            const slide = job.copy?.slides[0]
            return (
              <article key={job.id} className="workspace-surface grid gap-3 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{job.format}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {formato.width}×{formato.height}
                  </span>
                </div>

                {job.copy && foto ? (
                  <PecaCanvas marca={kit} copy={job.copy} formatoId={job.format} indice={0} foto={foto} />
                ) : (
                  <Preview marca={kit} copy={job.copy} formatoId={job.format} indice={0} />
                )}

                {slide && (
                  <div className="grid gap-1">
                    <p className="text-sm font-bold">{slide.headline}</p>
                    {slide.body && <p className="text-xs text-muted-foreground">{slide.body}</p>}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!foto && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startArte(async () => {
                        const r = await gerarArteAction({ jobId: job.id })
                        if (!r.ok) { toast.error(r.error); return }
                        setArtes((a) => ({ ...a, [job.id]: r.media }))
                      })}
                    >
                      <SparklesIcon />
                      {t.estudio.campArt}
                    </Button>
                  )}
                  {foto && (
                    <Button size="sm" variant="outline" loading={baixando} disabled={baixando} onClick={() => baixar(job)}>
                      <DownloadIcon />
                      {t.estudio.download}
                    </Button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
