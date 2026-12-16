"use client"

/* eslint-disable @next/next/no-img-element -- private image route, no optimizer involved */

// Creation screen: pick a canvas preset, write the brief (or let "Surpreenda-me" write three),
// attach photos, answer the short-brief questions, then watch the job pass the four stages and
// read the result in a slider. One piece off the ceiling per job - the screen says how many
// are left before the click and never spends a second piece on a retry.

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  AlertTriangleIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ImagePlusIcon, LayersIcon,
  Loader2Icon, RefreshCwIcon, SparklesIcon, XIcon,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { OpsEmpty, OpsPanel, OpsPill } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import { cn } from "@/lib/utils"
import { FORMATOS, type Marca } from "@/lib/brand-contract"
import type { Messages } from "@/lib/i18n"
import { fmt } from "@/lib/i18n/locale"
import {
  BRIEFING_CURTO, LIMITE_ANEXO_BYTES, MAX_ANEXOS, PRESETS_CRIACAO, estagiosDoJob, limitesDeSlides,
  montarBriefing, type CriacaoInicial, type EtapaCriacao, type ModoCriacao, type PresetId, type QualidadeCriacao,
} from "@/lib/estudio/criacao"
import type { JobDocView, SlideDoc } from "@/server/estudio/editor"
import { avancarPostAction, criarPostAction, lerPostAction, perguntasAction, sugerirIdeiasAction } from "./acoes"
import { SlidePreview } from "./slide-preview"

export type ContaCriar = { id: string; username: string; platform: string }
export type EstiloCriar = { id: string; name: string; is_default: boolean }

type Anexo = { url: string; name: string }
type Pergunta = { id: string; pergunta: string; dica?: string }
type Briefing = { pergunta: string; resposta: string }[]

const FORMATOS_ACEITOS = new Set(["image/png", "image/jpeg", "image/webp"])

function estadoDoJob(job: JobDocView | null, criando: boolean): EtapaCriacao[] {
  if (!job) {
    return [
      { id: "roteiro", estado: criando ? "ativo" : "pendente" },
      { id: "slides", estado: "pendente" },
      { id: "revisao", estado: "pendente" },
      { id: "pronto", estado: "pendente" },
    ]
  }
  return estagiosDoJob(job)
}

function tituloDaEtapa(id: string, t: Messages): string {
  if (id === "roteiro") return t.estudio.criarStageRoteiro
  if (id === "slides") return t.estudio.criarStageSlides
  if (id === "revisao") return t.estudio.criarStageRevisao
  return t.estudio.criarStagePronto
}

function Etapas({ job, criando }: { job: JobDocView | null; criando: boolean }) {
  const { t } = useT()
  const etapas = estadoDoJob(job, criando)
  return (
    <ol className="grid gap-2 sm:grid-cols-4">
      {etapas.map((e) => (
        <li
          key={e.id}
          className={cn(
            "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm",
            e.estado === "pronto" && "border-success/25 bg-success-subtle text-success",
            e.estado === "ativo" && "border-brand/25 bg-brand-subtle text-on-brand-subtle",
            e.estado === "falhou" && "border-destructive/25 bg-danger-subtle text-destructive",
            e.estado === "pendente" && "border-border bg-card text-muted-foreground",
          )}
        >
          {e.estado === "pronto" && <CheckIcon className="size-4 shrink-0" />}
          {e.estado === "ativo" && <Loader2Icon className="size-4 shrink-0 animate-spin" />}
          {e.estado === "falhou" && <AlertTriangleIcon className="size-4 shrink-0" />}
          {e.estado === "pendente" && <span className="size-4 shrink-0 rounded-full border border-current opacity-50" />}
          <span className="min-w-0 truncate font-medium">{tituloDaEtapa(e.id, t)}</span>
        </li>
      ))}
    </ol>
  )
}

function PainelResultado({ job, onNovo }: { job: JobDocView; onNovo: () => void }) {
  const { t } = useT()
  const [indice, setIndice] = useState(0)
  const slides = job.doc.slides ?? []
  const total = slides.length
  const pos = total ? Math.min(indice, total - 1) : 0
  const atual: SlideDoc | undefined = slides[pos]
  const formato = FORMATOS[job.format]
  const proporcao = formato ? `${formato.width} / ${formato.height}` : "4 / 5"

  const avisos: string[] = []
  for (const w of [...job.warnings, ...job.doc.warnings]) if (w && !avisos.includes(w)) avisos.push(w)
  for (const s of slides) {
    if (s.erro) avisos.push(fmt(t.estudio.slideOf, { n: s.number, total }) + " — " + s.erro)
    for (const a of s.avisos ?? []) if (a && !avisos.includes(a)) avisos.push(a)
  }

  const ir = (d: number) => setIndice((i) => (total ? (Math.min(i, total - 1) + d + total) % total : 0))

  return (
    <div className="grid gap-4">
      <OpsPanel
        title={t.estudio.criarResultTitle}
        meta={fmt(t.estudio.remaining, { n: job.restantes })}
        tone="green"
      >
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <OpsPill tone="green">{formato?.ratio ?? job.format}</OpsPill>
            <OpsPill>{fmt(t.estudio.remaining, { n: job.restantes })}</OpsPill>
            {total > 1 && <OpsPill>{fmt(t.estudio.slideOf, { n: pos + 1, total })}</OpsPill>}
          </div>

          <div className="relative">
            {atual?.slide ? (
              <SlidePreview slide={atual.slide} title={fmt(t.estudio.slideOf, { n: pos + 1, total })} />
            ) : atual?.imagem ? (
              <div
                className="overflow-hidden rounded-xl border border-border bg-subtle"
                style={{ aspectRatio: proporcao }}
              >
                <img src={atual.imagem} alt={fmt(t.estudio.slideOf, { n: pos + 1, total })} className="h-full w-full object-contain" />
              </div>
            ) : (
              <OpsEmpty>
                {atual?.erro ?? t.estudio.criarFailedText}
              </OpsEmpty>
            )}

            {total > 1 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={t.estudio.criarPrev}
                  title={t.estudio.criarPrev}
                  className="absolute top-1/2 left-2 -translate-y-1/2 bg-card/90"
                  onClick={() => ir(-1)}
                >
                  <ChevronLeftIcon />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={t.estudio.criarNext}
                  title={t.estudio.criarNext}
                  className="absolute top-1/2 right-2 -translate-y-1/2 bg-card/90"
                  onClick={() => ir(1)}
                >
                  <ChevronRightIcon />
                </Button>
              </>
            )}
          </div>

          {total > 1 && (
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t.estudio.criarSlides}>
              {slides.map((s, i) => (
                <button
                  key={s.number}
                  type="button"
                  role="tab"
                  aria-selected={i === pos}
                  onClick={() => setIndice(i)}
                  className={cn(
                    "inline-flex min-w-8 items-center justify-center rounded-md border px-2 py-1 text-xs font-medium tabular-nums transition-colors",
                    i === pos
                      ? "border-brand/40 bg-brand-subtle text-on-brand-subtle"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s.number}
                </button>
              ))}
            </div>
          )}

          {(job.caption || job.hashtags.length > 0) && (
            <div className="grid gap-1.5 border-t border-border pt-3">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.caption}</p>
              {job.caption && <p className="text-sm whitespace-pre-wrap">{job.caption}</p>}
              {job.hashtags.length > 0 && (
                <p className="text-sm text-muted-foreground">{job.hashtags.join(" ")}</p>
              )}
            </div>
          )}

          {avisos.length > 0 && (
            <div className="grid gap-1.5 rounded-lg border border-warning/25 bg-warning-subtle px-3 py-2.5 text-sm text-warning">
              <p className="font-medium">{t.estudio.criarWarnings}</p>
              <ul className="list-disc pl-4">
                {avisos.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          )}
        </div>
      </OpsPanel>

      <div className="flex flex-wrap items-center gap-2">
        {job.mode === "editavel" && slides.some((s) => Boolean(s.slide)) && (
          <Link href={`/estudio/${job.brand_kit_id}/editar/${job.id}`} className={buttonVariants({})}>
            <LayersIcon />
            {t.estudio.criarOpenEditor}
          </Link>
        )}
        <Button type="button" variant={job.mode === "editavel" && slides.some((s) => Boolean(s.slide)) ? "outline" : "default"} onClick={onNovo}>
          <RefreshCwIcon />
          {t.estudio.criarNew}
        </Button>
        <Link href={`/estudio/${job.brand_kit_id}`} className={buttonVariants({ variant: "outline" })}>
          {t.estudio.criarBackToBrand}
        </Link>
      </div>
    </div>
  )
}

export function EstudioCriar({ kit, contas, estilos, restantesIniciais, inicial }: {
  kit: Marca
  contas: ContaCriar[]
  estilos: EstiloCriar[]
  restantesIniciais: number
  inicial: CriacaoInicial
}) {
  const { t } = useT()
  const [preset, setPreset] = useState<PresetId>(inicial.preset)
  const [slides, setSlides] = useState(inicial.slides)
  const [ideia, setIdeia] = useState(inicial.ideia)
  const [contaId, setContaId] = useState(contas[0]?.id ?? "")
  const [modo, setModo] = useState<ModoCriacao>(inicial.modo)
  const [qualidade, setQualidade] = useState<QualidadeCriacao>(inicial.qualidade)
  const [estiloId, setEstiloId] = useState(inicial.estiloId)
  const [anexos, setAnexos] = useState<Anexo[]>([])
  const [enviandoAnexo, setEnviandoAnexo] = useState(0)
  const inputArquivo = useRef<HTMLInputElement>(null)

  const [restantes, setRestantes] = useState(restantesIniciais)
  const [sugestoes, setSugestoes] = useState<string[] | null>(null)
  const [sugerindo, startSugerir] = useTransition()

  const [etapa, setEtapa] = useState<"form" | "perguntas">("form")
  const [perguntas, setPerguntas] = useState<Pergunta[]>([])
  const [respostas, setRespostas] = useState<Record<string, string>>({})
  const [perguntando, setPerguntando] = useState(false)

  const [job, setJob] = useState<JobDocView | null>(null)
  const [criando, setCriando] = useState(false)
  const runRef = useRef(0)

  const formato = PRESETS_CRIACAO.find((p) => p.id === preset)?.formato ?? "feed-4x5"
  const limites = limitesDeSlides(formato)
  const ficha = FORMATOS[formato]

  const jobId = job?.id ?? null
  useEffect(() => {
    if (!criando || !jobId) return
    const id = runRef.current
    const timer = setInterval(() => {
      void lerPostAction({ jobId }).then((r) => {
        if (id !== runRef.current) return
        if (r.ok) {
          setJob(r.job)
          setRestantes(r.job.restantes)
        }
      })
    }, 2500)
    return () => clearInterval(timer)
  }, [criando, jobId])

  const escolherPreset = (id: PresetId) => {
    const p = PRESETS_CRIACAO.find((x) => x.id === id)
    if (!p) return
    setPreset(p.id)
    const l = limitesDeSlides(p.formato)
    setSlides(l.permite ? Math.min(l.max, Math.max(1, p.slides)) : 1)
  }

  const sugerir = () =>
    startSugerir(async () => {
      const r = await sugerirIdeiasAction({ brandKitId: kit.id, format: formato })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setSugestoes(r.ideias)
    })

  const anexar = async (arquivos: FileList | null) => {
    if (!arquivos || !arquivos.length) return
    const lista = Array.from(arquivos)
    for (const arquivo of lista) {
      if (!FORMATOS_ACEITOS.has(arquivo.type)) {
        toast.error(t.estudio.criarAttachType)
        continue
      }
      if (arquivo.size > LIMITE_ANEXO_BYTES) {
        toast.error(fmt(t.estudio.criarTooLarge, { name: arquivo.name }))
        continue
      }
      if (anexos.length + 1 > MAX_ANEXOS) {
        toast.error(fmt(t.estudio.criarMaxAttachments, { n: MAX_ANEXOS }))
        break
      }
      setEnviandoAnexo((n) => n + 1)
      try {
        const form = new FormData()
        form.append("imagem", arquivo)
        form.append("kit", kit.id)
        const res = await fetch("/api/estudio/doc-imagem", { method: "POST", body: form })
        const data = (await res.json().catch(() => ({}))) as { imagem?: { url?: string }; error?: string }
        if (!res.ok || !data.imagem?.url) {
          toast.error(fmt(t.estudio.criarUploadFailed, { name: arquivo.name }))
        } else {
          const url = data.imagem.url
          const nome = arquivo.name || "imagem"
          setAnexos((a) => (a.length >= MAX_ANEXOS || a.some((x) => x.url === url) ? a : [...a, { url, name: nome }]))
        }
      } catch {
        toast.error(fmt(t.estudio.criarUploadFailed, { name: arquivo.name }))
      } finally {
        setEnviandoAnexo((n) => Math.max(0, n - 1))
      }
    }
  }

  const iniciar = async (briefing: Briefing) => {
    if (!contaId) {
      toast.error(t.estudio.criarNoAccount)
      return
    }
    const id = ++runRef.current
    setCriando(true)
    setEtapa("form")
    setJob(null)
    try {
      const criado = await criarPostAction({
        accountId: contaId,
        brandKitId: kit.id,
        format: formato,
        idea: ideia.trim(),
        slideCount: slides,
        mode: modo,
        quality: qualidade,
        briefing,
        anexos: anexos.map((a) => a.url),
        estiloId: estiloId || null,
      })
      if (id !== runRef.current) return
      if (!criado.ok) {
        toast.error(criado.code === "limit" ? fmt(t.estudio.criarLimit, { n: restantes }) : criado.error)
        return
      }
      setJob(criado.job)
      setRestantes(criado.job.restantes)
      if (criado.job.status === "ready") {
        toast.success(t.estudio.criarReady)
        return
      }
      if (criado.job.status === "failed") return
      const avancou = await avancarPostAction({ jobId: criado.job.id })
      if (id !== runRef.current) return
      if (avancou.ok) {
        setJob(avancou.job)
        setRestantes(avancou.job.restantes)
        if (avancou.job.status === "ready") toast.success(t.estudio.criarReady)
        return
      }
      toast.error(avancou.error)
      const lido = await lerPostAction({ jobId: criado.job.id })
      if (lido.ok && id === runRef.current) {
        setJob(lido.job)
        setRestantes(lido.job.restantes)
      }
    } catch {
      if (id === runRef.current) toast.error(t.estudio.errGeneric)
    } finally {
      if (id === runRef.current) setCriando(false)
    }
  }

  const enviarFormulario = () => {
    if (criando || perguntando) return
    const texto = ideia.trim()
    if (texto.length < 3) {
      toast.error(t.estudio.criarNeedIdea)
      return
    }
    if (restantes <= 0) {
      toast.error(t.estudio.limitReached)
      return
    }
    if (texto.length < BRIEFING_CURTO) {
      setPerguntando(true)
      void perguntasAction({ brandKitId: kit.id, format: formato, idea: texto })
        .then((r) => {
          setPerguntando(false)
          if (r.ok && r.perguntas.length > 0) {
            setPerguntas(r.perguntas)
            setRespostas({})
            setEtapa("perguntas")
            return
          }
          void iniciar([])
        })
        .catch(() => {
          setPerguntando(false)
          void iniciar([])
        })
      return
    }
    void iniciar([])
  }

  const confirmarPerguntas = () => {
    if (criando) return
    void iniciar(montarBriefing(perguntas, respostas))
  }

  const tentarDeNovo = async () => {
    if (!job) return
    const id = ++runRef.current
    setCriando(true)
    try {
      const r = await avancarPostAction({ jobId: job.id })
      if (id !== runRef.current) return
      if (r.ok) {
        setJob(r.job)
        setRestantes(r.job.restantes)
        if (r.job.status === "ready") toast.success(t.estudio.criarReady)
        return
      }
      toast.error(r.error)
      const lido = await lerPostAction({ jobId: job.id })
      if (lido.ok && id === runRef.current) {
        setJob(lido.job)
        setRestantes(lido.job.restantes)
      }
    } catch {
      if (id === runRef.current) toast.error(t.estudio.errGeneric)
    } finally {
      if (id === runRef.current) setCriando(false)
    }
  }

  const cancelar = () => {
    runRef.current++
    if (job) setRestantes(job.restantes)
    setCriando(false)
    setJob(null)
  }

  const voltarAoFormulario = () => {
    runRef.current++
    setCriando(false)
    setJob(null)
    setEtapa("form")
  }

  const novo = () => {
    runRef.current++
    setJob(null)
    setCriando(false)
    setIdeia("")
    setSugestoes(null)
    setAnexos([])
    setEtapa("form")
  }

  // ---- result and failure --------------------------------------------------------------
  if (job && job.status === "ready") {
    return (
      <div className="grid max-w-3xl gap-4">
        <PainelResultado job={job} onNovo={novo} />
      </div>
    )
  }

  // A stage failure stops in `failed`; a partial slide failure stops in `copy`. Both keep the
  // row and the ceiling debit, so the panel resumes the same job instead of opening a new one.
  if (job && (job.status === "failed" || (!criando && job.status !== "ready" && job.status !== "art"))) {
    const falhas = [...job.doc.falhas, ...(job.error ? [job.error] : [])]
    return (
      <div className="grid max-w-3xl gap-4">
        <OpsPanel title={t.estudio.criarFailedTitle} tone="red" meta={fmt(t.estudio.remaining, { n: restantes })}>
          <div className="grid gap-3">
            <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-danger-subtle px-3 py-2.5 text-sm text-destructive">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
              <div className="grid gap-1">
                <p className="font-medium">{t.estudio.criarFailedText}</p>
                {falhas.map((f, i) => <p key={i} className="opacity-90">{f}</p>)}
              </div>
            </div>
            <Etapas job={job} criando={criando} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" loading={criando} disabled={criando} onClick={() => void tentarDeNovo()}>
                <RefreshCwIcon />
                {criando ? t.estudio.criarSubmitting : t.estudio.criarRetry}
              </Button>
              <Button type="button" variant="outline" onClick={voltarAoFormulario}>
                {t.estudio.criarEditOrder}
              </Button>
            </div>
          </div>
        </OpsPanel>
      </div>
    )
  }

  if (criando || job) {
    const formatoJob = job ? FORMATOS[job.format] : undefined
    return (
      <div className="grid max-w-3xl gap-4">
        <OpsPanel
          title={t.estudio.criarProgressTitle}
          meta={fmt(t.estudio.remaining, { n: restantes })}
          tone="blue"
        >
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <OpsPill tone="blue">{formatoJob?.ratio ?? ficha?.ratio ?? formato}</OpsPill>
              {job && <OpsPill>{job.mode === "zero" ? t.estudio.criarModeZero : t.estudio.criarModeEditavel}</OpsPill>}
              {job && job.slide_count > 1 && <OpsPill>{job.slide_count}</OpsPill>}
            </div>
            <Etapas job={job} criando={criando} />
            <p className="text-sm text-muted-foreground">
              {job?.mode === "zero" ? t.estudio.criarProgressZero : t.estudio.criarProgressHint}
            </p>
            <div>
              <Button type="button" variant="outline" onClick={cancelar}>
                {t.estudio.criarCancel}
              </Button>
            </div>
          </div>
        </OpsPanel>
      </div>
    )
  }

  // ---- questions step ------------------------------------------------------------------
  if (etapa === "perguntas") {
    return (
      <div className="grid max-w-3xl gap-4">
        <OpsPanel title={t.estudio.criarQuestionsTitle} meta={ficha?.ratio} tone="blue">
          <div className="grid gap-4">
            <p className="text-sm text-muted-foreground">{t.estudio.criarQuestionsHint}</p>
            <ul className="grid gap-3">
              {perguntas.map((p) => (
                <li key={p.id} className="grid gap-1.5">
                  <Label htmlFor={`pergunta-${p.id}`}>{p.pergunta}</Label>
                  <Textarea
                    id={`pergunta-${p.id}`}
                    value={respostas[p.id] ?? ""}
                    maxLength={400}
                    rows={2}
                    placeholder={p.dica ?? t.estudio.criarAnswerPlaceholder}
                    onChange={(e) => setRespostas((r) => ({ ...r, [p.id]: e.target.value }))}
                  />
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={confirmarPerguntas} disabled={criando}>
                <SparklesIcon />
                {t.estudio.criarQuestionsSubmit}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEtapa("form")}>
                {t.estudio.criarBack}
              </Button>
            </div>
          </div>
        </OpsPanel>
      </div>
    )
  }

  // ---- form ----------------------------------------------------------------------------
  const semConta = !contaId
  const semSaldo = restantes <= 0
  const ocupado = criando || perguntando || enviandoAnexo > 0

  return (
    <div className="grid max-w-3xl gap-4">
      <OpsPanel
        title={t.estudio.criarFormat}
        meta={ficha ? `${ficha.width} × ${ficha.height} · ${ficha.ratio}` : undefined}
      >
        <div role="radiogroup" aria-label={t.estudio.criarFormat} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PRESETS_CRIACAO.map((p) => {
            const f = FORMATOS[p.formato]
            const ativo = p.id === preset
            const rotulo =
              p.id === "post" ? t.estudio.criarPresetPost
                : p.id === "carrossel" ? t.estudio.criarPresetCarrossel
                  : p.id === "story" ? t.estudio.criarPresetStory
                    : p.id === "stories" ? t.estudio.criarPresetStories
                      : p.id === "quadrado" ? t.estudio.criarPresetQuadrado
                        : t.estudio.criarPresetLandscape
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => escolherPreset(p.id)}
                className={cn(
                  "grid gap-1 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  ativo
                    ? "border-brand/40 bg-brand-subtle/60 text-foreground"
                    : "border-border bg-card hover:border-brand/25 hover:bg-subtle/60",
                )}
              >
                <span className="text-sm font-semibold">{rotulo}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {f?.ratio ?? ""} · {p.slides > 1 ? `×${p.slides}` : "1"}
                </span>
              </button>
            )
          })}
        </div>

        {limites.permite && (
          <div className="mt-4 grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="criar-slides">{t.estudio.criarSlides}</Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {fmt(t.estudio.criarSlidesHint, { max: limites.max })}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                id="criar-slides"
                type="range"
                min={1}
                max={limites.max}
                step={1}
                value={slides}
                onChange={(e) => setSlides(Math.min(limites.max, Math.max(1, Number(e.target.value) || 1)))}
                className="h-2 w-full max-w-xs accent-[var(--brand)]"
              />
              <span className="inline-flex min-w-8 justify-center rounded-md border border-border bg-subtle px-2 py-1 text-sm font-semibold tabular-nums">
                {slides}
              </span>
            </div>
          </div>
        )}
      </OpsPanel>

      <OpsPanel title={t.estudio.criarPrompt}>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="criar-ideia" className="sr-only">{t.estudio.criarPrompt}</Label>
            <Textarea
              id="criar-ideia"
              value={ideia}
              maxLength={600}
              rows={3}
              placeholder={t.estudio.criarPromptPlaceholder}
              onChange={(e) => setIdeia(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" loading={sugerindo} disabled={sugerindo} onClick={sugerir}>
                <SparklesIcon />
                {sugerindo ? t.estudio.criarSurprising : t.estudio.criarSurprise}
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">{ideia.trim().length}/600</span>
            </div>
          </div>

          {sugestoes && sugestoes.length > 0 && (
            <ul className="grid gap-2">
              {sugestoes.map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => setIdeia(s)}
                    className={cn(
                      "w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                      ideia.trim() === s
                        ? "border-brand/40 bg-brand-subtle/60"
                        : "border-border bg-card hover:border-brand/25 hover:bg-subtle/60",
                    )}
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </OpsPanel>

      <OpsPanel title={t.estudio.criarMode}>
        <div className="grid gap-4">
          <div role="radiogroup" aria-label={t.estudio.criarMode} className="grid gap-2 sm:grid-cols-2">
            {(["zero", "editavel"] as const).map((m) => {
              const ativo = modo === m
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => setModo(m)}
                  className={cn(
                    "grid gap-1 rounded-xl border p-3 text-left transition-colors",
                    ativo
                      ? "border-brand/40 bg-brand-subtle/60"
                      : "border-border bg-card hover:border-brand/25 hover:bg-subtle/60",
                  )}
                >
                  <span className="text-sm font-semibold">
                    {m === "zero" ? t.estudio.criarModeZero : t.estudio.criarModeEditavel}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {m === "zero" ? t.estudio.criarModeZeroHint : t.estudio.criarModeEditavelHint}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="grid gap-2">
            <Label>{t.estudio.criarQuality}</Label>
            <div role="radiogroup" aria-label={t.estudio.criarQuality} className="grid gap-2 sm:grid-cols-2">
              {(["fast", "pro"] as const).map((q) => {
                const ativo = qualidade === q
                return (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    onClick={() => setQualidade(q)}
                    className={cn(
                      "grid gap-1 rounded-xl border p-3 text-left transition-colors",
                      ativo
                        ? "border-brand/40 bg-brand-subtle/60"
                        : "border-border bg-card hover:border-brand/25 hover:bg-subtle/60",
                    )}
                  >
                    <span className="text-sm font-semibold">
                      {q === "fast" ? t.estudio.criarQualityFast : t.estudio.criarQualityPro}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {q === "fast" ? t.estudio.criarQualityFastHint : t.estudio.criarQualityProHint}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="criar-estilo">{t.estudio.criarStyle}</Label>
              <select
                id="criar-estilo"
                value={estiloId}
                onChange={(e) => setEstiloId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20"
              >
                <option value="">{t.estudio.criarStyleBrand}</option>
                {estilos.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="criar-conta">{t.estudio.criarAccount}</Label>
              <select
                id="criar-conta"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
                disabled={contas.length === 0}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:opacity-50"
              >
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>@{c.username}</option>
                ))}
              </select>
            </div>
          </div>

          {semConta && <OpsEmpty>{t.estudio.criarNoAccount}</OpsEmpty>}
        </div>
      </OpsPanel>

      <OpsPanel title={t.estudio.criarAttachments} meta={`${anexos.length}/${MAX_ANEXOS}`}>
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t.estudio.criarAttachmentsHint}</p>
          <input
            ref={inputArquivo}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              const arquivos = e.target.files
              void anexar(arquivos)
              e.target.value = ""
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={enviandoAnexo > 0}
              disabled={enviandoAnexo > 0 || anexos.length >= MAX_ANEXOS}
              onClick={() => inputArquivo.current?.click()}
            >
              <ImagePlusIcon />
              {t.estudio.criarAttach}
            </Button>
            <span className="text-xs text-muted-foreground">{t.estudio.criarAttachmentsLimit}</span>
          </div>
          {anexos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {anexos.map((a) => (
                <li key={a.url} className="group relative overflow-hidden rounded-lg border border-border bg-subtle">
                  <img src={a.url} alt={a.name} className="aspect-square w-full object-cover" />
                  <button
                    type="button"
                    aria-label={`${t.estudio.criarRemove} ${a.name}`}
                    title={t.estudio.criarRemove}
                    onClick={() => setAnexos((lista) => lista.filter((x) => x.url !== a.url))}
                    className="absolute top-1 right-1 inline-flex size-6 items-center justify-center rounded-full border border-border bg-card/95 text-foreground shadow-xs transition-colors hover:bg-danger-subtle hover:text-destructive"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </OpsPanel>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-0.5">
          <span className="text-sm text-muted-foreground">{fmt(t.estudio.remaining, { n: restantes })}</span>
          <span className="text-xs text-muted-foreground">{fmt(t.estudio.criarCost, { n: 1 })}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/estudio/${kit.id}`} className={buttonVariants({ variant: "ghost" })}>
            {t.estudio.cancel}
          </Link>
          <Button type="button" loading={criando || perguntando} disabled={ocupado || semConta || semSaldo} onClick={enviarFormulario}>
            <SparklesIcon />
            {criando || perguntando ? t.estudio.criarSubmitting : t.estudio.criarSubmit}
          </Button>
        </div>
      </div>
      {semSaldo && !semConta && (
        <p className="rounded-lg border border-warning/25 bg-warning-subtle px-3 py-2 text-sm text-warning">
          {t.estudio.limitReached}
        </p>
      )}
    </div>
  )
}
