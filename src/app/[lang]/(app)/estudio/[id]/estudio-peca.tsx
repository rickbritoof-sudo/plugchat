"use client"

/* eslint-disable @next/next/no-img-element -- a Blob drawn by the canvas has no route for the image optimizer; the URL dies with the component */

import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { ArrowRightIcon, DownloadIcon, ImagePlusIcon, SparklesIcon, Wand2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { FORMATOS, publicavel, type Copy, type Marca } from "@/lib/brand-contract"
import { compor, contraste } from "@/lib/estudio/compose"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { fmt } from "@/lib/i18n/locale"
import { criarPecaAction, descartarUploadAction, gerarArteAction, iniciarUploadAction, reivindicarUploadAction, salvarImagemAction, salvarRascunhoAction } from "./acoes"

export type Conta = { id: string; username: string; platform: string }

const pretas = new Set(["instagram", "instagram_fb"])

/** A file name a printer accepts: no accents, no spaces, no path characters. */
export function nomeDoArquivo(marca: string, formato: string): string {
  const limpo = marca
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${limpo || "peca"}-${formato}.jpg`
}

export function Preview({ marca, copy, formatoId, indice }: { marca: Marca; copy: Copy | null; formatoId: string; indice: number }) {
  const f = FORMATOS[formatoId] ?? FORMATOS["feed-4x5"]
  const slide = copy?.slides[Math.min(indice, Math.max(0, (copy?.slides.length ?? 1) - 1))]
  const texto = contraste(marca.colors.primary)
  const titulo = slide?.headline || copy?.headline || marca.name
  return (
    <div
      className="relative grid w-full max-w-[420px] place-items-center overflow-hidden rounded-xl ring-1 ring-border"
      style={{ aspectRatio: `${f.width} / ${f.height}`, backgroundColor: marca.colors.primary, color: texto }}
    >
      <div className="grid content-center gap-3 px-[8%] py-[10%] text-center">
        <p className="text-[clamp(1rem,4.2cqw,2rem)] leading-[1.1] font-extrabold tracking-tight" style={{ textWrap: "balance" }}>
          {titulo}
        </p>
        {slide?.body && <p className="text-[clamp(0.7rem,2cqw,0.95rem)] leading-snug opacity-80">{slide.body}</p>}
      </div>
      <div className="absolute inset-x-[8%] bottom-[10%] flex items-end justify-between gap-2">
        {slide?.cta
          ? <span className="text-[clamp(0.55rem,1.5cqw,0.72rem)] font-bold tracking-wide uppercase" style={{ color: marca.colors.accent }}>{slide.cta}</span>
          : <span />}
        <span className="size-6 rounded-full ring-1 ring-current/25" style={{ borderColor: marca.colors.secondary }} aria-hidden />
      </div>
    </div>
  )
}

/**
 * The JPEG the publisher accepts, drawn by the same code the tests measure. The CSS preview
 * is only a placeholder until a photo exists: once it does, this replaces it, because a
 * preview that looks different from the file is a lie the owner finds out at publish time.
 */
export function PecaCanvas({ marca, copy, formatoId, indice, foto }: {
  marca: Marca; copy: Copy; formatoId: string; indice: number; foto: string
}) {
  const { t } = useT()
  const [url, setUrl] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const anterior = useRef<string | null>(null)

  const formato = FORMATOS[formatoId] ?? FORMATOS["feed-4x5"]
  const slide = copy.slides[Math.min(indice, copy.slides.length - 1)]

  useEffect(() => {
    let vivo = true
    // A short debounce: editing the headline should not kick off one decode per keystroke.
    const relogio = setTimeout(() => {
      compor({ slide, foto, marca, formato })
        .then((blob) => {
          if (!vivo) return
          const novo = URL.createObjectURL(blob)
          if (anterior.current) URL.revokeObjectURL(anterior.current)
          anterior.current = novo
          setUrl(novo)
          setErro(null)
        })
        .catch((e: unknown) => {
          if (vivo) setErro(String((e as Error).message ?? e))
        })
    }, 120)
    return () => { vivo = false; clearTimeout(relogio) }
  }, [slide, foto, marca, formato])

  // Object URLs hold the bitmap until revoked; the last one dies with the component.
  useEffect(() => () => { if (anterior.current) URL.revokeObjectURL(anterior.current) }, [])

  return (
    <div className="grid w-full max-w-[420px] gap-2">
      <div
        className="relative overflow-hidden rounded-xl bg-muted ring-1 ring-border"
        style={{ aspectRatio: `${formato.width} / ${formato.height}` }}
      >
        {url ? (
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center px-4 text-center text-xs text-muted-foreground">
            {erro ?? t.estudio.composing}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {erro ? t.estudio.artError : url ? t.estudio.artReady : t.estudio.composing}
      </p>
    </div>
  )
}

export function EstudioPeca({ kit, contas, restantesIniciais, canUpload, inicial }: {
  kit: Marca
  contas: Conta[]
  restantesIniciais: number
  canUpload: boolean
  /** Format, slides and idea chosen in the catalogue. */
  inicial?: { formato: string; slides: number; ideia: string }
}) {
  const { t } = useT()
  const [formatoId, setFormatoId] = useState(inicial?.formato ?? "feed-4x5")
  const [ideia, setIdeia] = useState(inicial?.ideia ?? "")
  const [slides, setSlides] = useState(inicial?.slides ?? 1)
  const [contaId, setContaId] = useState(contas.find((c) => !pretas.has(c.platform))?.id ?? contas[0]?.id ?? "")
  const [copy, setCopy] = useState<Copy | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [media, setMedia] = useState<string[]>([])
  const [restantes, setRestantes] = useState(restantesIniciais)
  const [indice, setIndice] = useState(0)
  const [pending, start] = useTransition()
  const [salvando, startSalvar] = useTransition()
  const [desenhando, startArte] = useTransition()
  const [baixando, startBaixar] = useTransition()

  const formato = FORMATOS[formatoId] ?? FORMATOS["feed-4x5"]
  const conta = contas.find((c) => c.id === contaId)
  // A print piece never goes to the publisher: the end of the flow is a file on disk.
  const impresso = !publicavel(formato)
  const aceitaTexto = conta ? !pretas.has(conta.platform) && !impresso : false
  const publicaImagem = !impresso && conta ? pretas.has(conta.platform) && canUpload : false
  const faltaArte = (publicaImagem || impresso) && media.length === 0

  const gerar = () =>
    start(async () => {
      const r = await criarPecaAction({ accountId: contaId, brandKitId: kit.id, format: formatoId, idea: ideia, slideCount: slides })
      if (!r.ok) {
        toast.error(r.code === "limit" ? t.estudio.limitReached : r.error)
        return
      }
      setCopy(r.job.copy)
      setJobId(r.job.id)
      setMedia([])
      setRestantes(r.job.restantes)
      setIndice(0)
      toast.success(t.estudio.copyReady)
    })

  /**
   * A new text is a new piece: the old photo does not fit the new headline, and the job
   * starts with `media` empty, so this resets before asking again.
   */
  const desenhar = () =>
    startArte(async () => {
      if (!jobId) return
      const r = await gerarArteAction({ jobId })
      if (!r.ok) {
        toast.error(r.code === "art_running" ? t.estudio.artRunning : r.error)
        return
      }
      setMedia(r.media)
      toast.success(t.estudio.artReady)
    })

  const salvar = () =>
    startSalvar(async () => {
      if (!copy || !jobId) return
      const texto = { caption: copy.caption, hashtags: copy.hashtags.join(" ") }

      // Instagram: the same photo under every slide, one JPEG per slide, all uploaded and
      // claimed before the draft. The claim checks storage, so a lost PUT response is not a
      // failure yet.
      if (publicaImagem) {
        const { comporTodas } = await import("@/lib/estudio/compose")
        let arquivos: File[]
        try {
          arquivos = await comporTodas(copy.slides, { foto: media[0], marca: kit, formato })
        } catch {
          toast.error(t.estudio.artError)
          return
        }
        const { uploadPresigned } = await import("@vercel/blob/client")
        const enviados: string[] = []
        const urls: string[] = []
        const desfazer = async () => {
          for (const id of enviados) await descartarUploadAction(contaId, id)
        }
        for (const arquivo of arquivos) {
          const iniciado = await iniciarUploadAction(contaId, arquivo.name, arquivo.size)
          if (!iniciado.ok) {
            await desfazer()
            toast.error(iniciado.code === "unavailable" ? t.estudio.imageOnly : iniciado.code)
            return
          }
          enviados.push(iniciado.id)
          try {
            await uploadPresigned(iniciado.pathname, arquivo, {
              access: "private",
              handleUploadUrl: "/api/post-uploads",
              clientPayload: `${contaId}:${iniciado.id}`,
              contentType: iniciado.contentType,
              abortSignal: AbortSignal.timeout(120_000),
            })
          } catch {
            /* the claim below is the judge: the bytes may have landed without the response */
          }
          const reivindicado = await reivindicarUploadAction(contaId, iniciado.id)
          if (!reivindicado.ok) {
            await desfazer()
            toast.error(t.estudio.uploadFailed)
            return
          }
          urls.push(reivindicado.url)
        }
        const r = await salvarImagemAction({ accountId: contaId, jobId, ...texto, mediaUrls: urls })
        if (!r.ok) {
          await desfazer()
          toast.error(r.error)
          return
        }
        toast.success(t.estudio.draftReady)
        return
      }

      const r = await salvarRascunhoAction({ accountId: contaId, jobId, ...texto })
      if (!r.ok) {
        toast.error(r.code === "needs_image" ? t.estudio.needsImage : r.error)
        return
      }
      toast.success(t.estudio.draftReady)
    })

  const setSlide = (i: number, campo: "headline" | "body" | "cta", valor: string) =>
    setCopy((c) => {
      if (!c) return c
      const lista = [...c.slides]
      lista[i] = { ...lista[i], [campo]: valor }
      return { ...c, slides: lista }
    })

  /**
   * The print path: the same canvas draws the sheet, and the browser saves it. No draft, no
   * upload, no account — a poster is not a post, and pretending it were would put a 3508 px
   * file through `inspectUpload` just to be refused.
   */
  const baixar = () =>
    startBaixar(async () => {
      if (!copy || !media.length) return
      const slide = copy.slides[Math.min(indice, copy.slides.length - 1)]
      const { compor } = await import("@/lib/estudio/compose")
      let blob: Blob
      try {
        blob = await compor({ slide, foto: media[0], marca: kit, formato })
      } catch {
        toast.error(t.estudio.artError)
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = nomeDoArquivo(kit.name, formato.id)
      a.click()
      // Safari reads the URL when it handles the click, so it cannot be revoked at once.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    })

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2 xl:grid-cols-[14rem_minmax(0,1fr)_minmax(18rem,22rem)]">
      {/* Brand: what the model already knows. Read-only here; the dialog edits it. */}
      <aside className="grid min-w-0 content-start gap-3 wrap-anywhere lg:col-span-2 lg:grid-cols-2 xl:col-span-1 xl:grid-cols-1">
        <div className="workspace-surface grid gap-2 p-4">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.brandTitle}</p>
          <p className="text-base font-bold">{kit.name}</p>
          {kit.sector && <p className="text-xs text-muted-foreground">{kit.sector}</p>}
          {kit.description && <p className="text-sm text-muted-foreground">{kit.description}</p>}
          <div className="flex items-center gap-1.5 pt-1" aria-hidden>
            {[kit.colors.primary, kit.colors.secondary, kit.colors.accent].map((cor, i) => (
              <span key={i} className="size-4 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: cor }} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{fmt(t.estudio.formalityValue, { n: kit.formality })}</p>
          {kit.tone && <p className="text-sm">{kit.tone}</p>}
        </div>

        <div className="workspace-surface grid gap-2 p-4">
          <Label htmlFor="studio-account">{t.estudio.tabAccounts}</Label>
          <select
            id="studio-account"
            className="min-h-11 w-full min-w-0 truncate rounded-md border border-input bg-card px-2 text-sm font-medium"
            value={contaId}
            disabled={!contas.length}
            onChange={(event) => setContaId(event.target.value)}
          >
            {!contas.length && <option value="">{t.estudio.noAccountsLinked}</option>}
            {contas.map((c) => (
              <option key={c.id} value={c.id}>{accountLabel(c.username, c.platform)} · {accountChannel(c.platform)}</option>
            ))}
          </select>
          {!aceitaTexto && !publicaImagem && <p className="text-xs text-muted-foreground">{t.estudio.imageOnly}</p>}
        </div>

        <p className="px-1 text-xs text-muted-foreground">{fmt(t.estudio.remaining, { n: restantes })}</p>
      </aside>

      {/* The piece: the JPEG once it exists, the CSS stand-in until then. */}
      <section className="grid min-w-0 content-start justify-items-center gap-3">
        {copy && media.length ? (
          <PecaCanvas marca={kit} copy={copy} formatoId={formatoId} indice={indice} foto={media[0]} />
        ) : (
          <Preview marca={kit} copy={copy} formatoId={formatoId} indice={indice} />
        )}

        {copy && !media.length && (
          <div className="grid w-full max-w-[420px] gap-1.5">
            <Button size="sm" loading={desenhando} disabled={desenhando || !jobId} onClick={desenhar}>
              <ImagePlusIcon />
              {desenhando ? t.estudio.generatingArt : t.estudio.generateArt}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{t.estudio.artHint}</p>
          </div>
        )}

        <div className="flex w-full max-w-[420px] flex-wrap items-center justify-center gap-1 rounded-full bg-muted p-1">
          {Object.values(FORMATOS)
            // Only the formats of the same kind reach this screen: a feed piece never sees a
            // print or a photo; an impresso piece never sees a feed.
            .filter((f) => (impresso ? f.destino === "impresso" : f.destino === "feed"))
            .map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => { setFormatoId(f.id); if (f.ratio === "1.91:1") setSlides(1) }}
                className="min-h-10 rounded-full px-3 py-1 text-xs font-medium text-muted-foreground data-[on=true]:bg-background data-[on=true]:text-foreground data-[on=true]:shadow-sm"
                data-on={f.id === formatoId}
                aria-pressed={f.id === formatoId}
              >
                {f.id === "print-a3"
                  ? t.estudio.formatoCartaz
                  : f.id === "print-a5"
                    ? t.estudio.formatoFlyer
                    : f.id === "print-a4p"
                      ? t.estudio.formatoEncarte
                      : f.ratio}
              </button>
            ))}
        </div>

        {copy && copy.slides.length > 1 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {copy.slides.map((_, i) => (
              <button key={i} type="button" onClick={() => setIndice(i)}
                className="size-6 rounded-full data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"
                data-on={i === indice} aria-label={`${i + 1}`}>
                {i + 1}
              </button>
            ))}
          </div>
        )}

        <p className="max-w-[420px] text-center text-xs text-muted-foreground">{t.estudio.previewHint}</p>
      </section>

      {/* Copy: the door's answer, editable, then the draft. */}
      <section className="workspace-surface grid content-start gap-4 p-4">
        <div className="grid gap-1.5">
          <Label htmlFor="ideia">{t.estudio.idea}</Label>
          <Textarea id="ideia" value={ideia} maxLength={600} placeholder={t.estudio.ideaPlaceholder}
            onChange={(e) => setIdeia(e.target.value)} className="min-h-20" />
          <p id="studio-slides" className="mt-2 text-sm font-medium">{t.estudio.slideCount}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-labelledby="studio-slides" className="flex items-center gap-1">
              {[1, 2, 3].map((n) => (
                <Button key={n} type="button" size="sm" variant={slides === n ? "default" : "outline"}
                  onClick={() => setSlides(n)} aria-pressed={slides === n}
                  disabled={formato.ratio === "1.91:1" && n > 1}>
                  {n}
                </Button>
              ))}
            </div>
            <Button size="sm" loading={pending} disabled={pending || ideia.trim().length < 3 || !contaId} onClick={gerar}>
              <Wand2Icon />
              {pending ? t.estudio.generating : copy ? t.estudio.regenerate : t.estudio.generate}
            </Button>
          </div>
        </div>

        {!copy ? (
          <div className="workspace-surface grid justify-items-center gap-2 px-4 py-8 text-center">
            <SparklesIcon className="size-7 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">{t.estudio.noCopyYet}</p>
            <p className="max-w-[30ch] text-xs text-muted-foreground">{t.estudio.noCopyHint}</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {copy.slides.map((s, i) => (
              <div key={i} className="workspace-surface grid gap-2 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {fmt(t.estudio.slideOf, { n: i + 1, total: copy.slides.length })}
                  </p>
                  <button type="button" onClick={() => setIndice(i)} className="text-xs underline underline-offset-2">
                    {t.estudio.show}
                  </button>
                </div>
                <Input value={s.headline} maxLength={80} onChange={(e) => setSlide(i, "headline", e.target.value)} />
                <Textarea value={s.body} maxLength={300} onChange={(e) => setSlide(i, "body", e.target.value)} className="min-h-14" />
                <Input value={s.cta ?? ""} maxLength={40} placeholder={t.estudio.cta}
                  onChange={(e) => setSlide(i, "cta", e.target.value)} />
              </div>
            ))}

            <div className="grid gap-1.5">
              <Label htmlFor="legenda">{t.estudio.caption}</Label>
              <Textarea id="legenda" value={copy.caption} maxLength={2200}
                onChange={(e) => setCopy({ ...copy, caption: e.target.value })} className="min-h-28" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tags">{t.estudio.hashtags}</Label>
              <Input id="tags" value={copy.hashtags.join(" ")} maxLength={400}
                onChange={(e) => setCopy({ ...copy, hashtags: e.target.value.split(/\s+/).filter(Boolean).slice(0, 30) })} />
            </div>

            {impresso ? (
              <>
                <Button loading={baixando} disabled={baixando || !copy || faltaArte} onClick={baixar}>
                  <DownloadIcon />
                  {baixando ? t.estudio.downloading : t.estudio.download}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {faltaArte ? t.estudio.artRequired : t.estudio.downloadHint}
                </p>
              </>
            ) : (
              <>
                <Button loading={salvando} disabled={salvando || (!aceitaTexto && !publicaImagem) || faltaArte} onClick={salvar}>
                  <ArrowRightIcon />
                  {salvando ? t.estudio.saving : t.estudio.saveDraft}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {aceitaTexto
                    ? t.estudio.draftHint
                    : publicaImagem
                      ? faltaArte ? t.estudio.artRequired : t.estudio.draftHint
                      : t.estudio.imageOnly}
                </p>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

/** The empty state of a piece that has no photo yet: the studio still works, the art comes next. */
export function SemArte() {
  const { t } = useT()
  return (
    <div className="grid justify-items-center gap-2 py-6 text-center">
      <ImagePlusIcon className="size-6 text-muted-foreground" aria-hidden />
      <p className="text-xs text-muted-foreground">{t.estudio.previewHint}</p>
    </div>
  )
}
