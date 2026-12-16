"use client"

/* eslint-disable @next/next/no-img-element -- a Blob drawn by the canvas has no route for the image optimizer; the URL dies with the component */

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import { AlertTriangleIcon, ArrowRightIcon, DownloadIcon, ImagePlusIcon, MoveIcon, RepeatIcon, SparklesIcon, UploadIcon, Wand2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Carrossel } from "@/components/estudio/carrossel"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import type { Messages } from "@/lib/i18n"
import { FORMATOS, componivel, publicavel, type Copy, type Formato, type Marca } from "@/lib/brand-contract"
import { compor, contraste, desenharEm, type Planta, type Retangulo } from "@/lib/estudio/compose"
import type { Ajustes, Desvio } from "@/lib/estudio/ajustes"
import { ajustesPintados } from "@/lib/estudio/ajustes"
import { accountChannel, accountLabel } from "@/lib/account-label"
import { comprimirFotoSlide, fotoCabe } from "@/lib/estudio/foto-slide"
import { fmt } from "@/lib/i18n/locale"
import { criarPecaAction, adaptarAction, descartarUploadAction, gerarArteAction, iniciarUploadAction, reivindicarUploadAction, salvarAjustesAction, salvarFotoSlideAction, salvarImagemAction, salvarRascunhoAction } from "./acoes"

/** One slot per slide: URL or null while pending. `media[indice] ?? media[0]` picks the photo. */
export type MidiaSlide = (string | null)[]

export type Conta = { id: string; username: string; platform: string }

const pretas = new Set(["instagram", "instagram_fb"])

/** How many slides the composer offers. The server accepts up to ten, but a feed carousel past three stops reading. */
const MAX_SLIDES = 3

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

/** The label on the format pills and on the adapt selector: a ratio, or the print sheet's name. */
export function nomeDoFormato(id: string, t: Messages): string {
  if (id === "print-a3") return t.estudio.formatoCartaz
  if (id === "print-a5") return t.estudio.formatoFlyer
  if (id === "print-a4p") return t.estudio.formatoEncarte
  return FORMATOS[id]?.ratio ?? id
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

export type Camada = "texto" | "cta" | "foto"

/**
 * One drag, in canvas pixels. The element follows the pointer with a CSS transform while the
 * finger is down — repainting a 3508 px canvas on every move would make the handle stutter —
 * and the final delta is applied once, on release.
 */
function arrastar(
  evento: React.PointerEvent<HTMLElement>,
  formato: Formato,
  base: Retangulo,
  modo: "mover" | "redimensionar",
  aoSoltar: (delta: { dx: number; dy: number; w: number; h: number }) => void,
) {
  evento.preventDefault()
  evento.stopPropagation()
  const alvo = evento.currentTarget as HTMLElement
  // A resize starts on the corner square but has to move the box, not the square.
  const visual = (alvo.closest("[data-alca]") as HTMLElement | null) ?? alvo
  const pai = alvo.closest("[data-peca]") as HTMLElement | null
  if (!pai) return
  const area = pai.getBoundingClientRect()
  if (!area.width || !area.height) return
  const escalaX = formato.width / area.width
  const escalaY = formato.height / area.height
  const x0 = evento.clientX
  const y0 = evento.clientY
  const largura0 = visual.offsetWidth
  const altura0 = visual.offsetHeight
  // React owns width/height when the box comes from the plan. Wiping them on drop leaves a
  // box with no size that React never rewrites, because its own style value did not change.
  const larguraCss = visual.style.width
  const alturaCss = visual.style.height
  let ultimo = { x: x0, y: y0 }
  alvo.setPointerCapture(evento.pointerId)
  visual.style.cursor = "grabbing"

  const mover = (ev: PointerEvent) => {
    ultimo = { x: ev.clientX, y: ev.clientY }
    const px = ev.clientX - x0
    const py = ev.clientY - y0
    visual.style.transform = `translate(${px}px, ${py}px)`
    if (modo === "redimensionar") {
      visual.style.width = `${Math.max(24, largura0 + px)}px`
      visual.style.height = `${Math.max(20, altura0 + py)}px`
    }
  }

  const soltar = (ev: PointerEvent) => {
    alvo.removeEventListener("pointermove", mover)
    alvo.removeEventListener("pointerup", soltar)
    alvo.removeEventListener("pointercancel", soltar)
    visual.style.transform = ""
    visual.style.width = larguraCss
    visual.style.height = alturaCss
    visual.style.cursor = ""
    // A cancelled pointer reports no usable coordinates; the last move is the honest end.
    const fim = ev.type === "pointercancel" ? ultimo : { x: ev.clientX, y: ev.clientY }
    const dx = Math.round((fim.x - x0) * escalaX)
    const dy = Math.round((fim.y - y0) * escalaY)
    if (!dx && !dy && modo === "mover") return
    aoSoltar({
      dx,
      dy,
      w: Math.round(base.w + dx),
      h: Math.round(base.h + dy),
    })
  }

  alvo.addEventListener("pointermove", mover)
  alvo.addEventListener("pointerup", soltar)
  alvo.addEventListener("pointercancel", soltar)
}

/** A dashed box over the chosen layer. Percentages, so it lines up at any preview width. */
function Alca({ r, formato, mover, redimensionar }: {
  r: Retangulo
  formato: Formato
  mover: (e: React.PointerEvent<HTMLElement>) => void
  redimensionar?: (e: React.PointerEvent<HTMLElement>) => void
}) {
  return (
    <div
      role="presentation"
      data-alca
      onPointerDown={mover}
      /* Two tones, because the box sits over an arbitrary photo: a single accent colour
         vanishes on a dark crop and the owner sees no handle to grab. */
      className="absolute cursor-grab rounded-md border-2 border-dashed border-white bg-white/5 shadow-[0_0_0_2px_rgb(0_0_0_/_0.45)] hover:bg-white/10 active:cursor-grabbing"
      style={{
        left: `${(r.x / formato.width) * 100}%`,
        top: `${(r.y / formato.height) * 100}%`,
        width: `${(r.w / formato.width) * 100}%`,
        height: `${(r.h / formato.height) * 100}%`,
        touchAction: "none",
      }}
    >
      {redimensionar && (
        <span
          onPointerDown={redimensionar}
          className="absolute -right-2 -bottom-2 size-4 cursor-nwse-resize rounded-sm border-2 border-background bg-primary shadow-[0_0_0_1px_rgb(0_0_0_/_0.45)]"
          style={{ touchAction: "none" }}
          aria-hidden
        />
      )}
    </div>
  )
}

/**
 * The JPEG the publisher accepts, drawn by the same code the tests measure. The CSS preview
 * is only a placeholder until a photo exists: once it does, this replaces it, because a
 * preview that looks different from the file is a lie the owner finds out at publish time.
 *
 * With `camada`, the same drawing goes to a <canvas> and the chosen layer gets a drag box.
 * The plan that positions the boxes is returned by `desenharEm` — one source of truth.
 */
export function PecaCanvas({ marca, copy, formatoId, indice, foto, ajustes = {}, camada = null, onAjustes, onPintou }: {
  marca: Marca
  copy: Copy
  formatoId: string
  indice: number
  foto: string
  ajustes?: Ajustes
  camada?: Camada | null
  onAjustes?: (a: Ajustes) => void
  /** The offset that reached the canvas. The screen writes it back so the saved nudge is true. */
  onPintou?: (d: Desvio) => void
}) {
  const { t } = useT()
  const [url, setUrl] = useState<string | null>(null)
  const [planta, setPlanta] = useState<Planta | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const anterior = useRef<string | null>(null)
  // A fresh callback every render would re-run the paint effect on each parent render (the
  // plan comes back as new state), so the effect reads it through a ref and keeps the deps
  // to the things that actually change the pixels.
  const pintouRef = useRef(onPintou)
  useEffect(() => { pintouRef.current = onPintou })

  const formato = FORMATOS[formatoId] ?? FORMATOS["feed-4x5"]
  const slide = copy.slides[Math.min(indice, copy.slides.length - 1)]
  const editando = camada !== null

  useEffect(() => {
    if (editando) return
    let vivo = true
    // A short debounce: editing the headline should not kick off one decode per keystroke.
    const relogio = setTimeout(() => {
      compor({ slide, foto, marca, formato, ajustes })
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
  }, [editando, slide, foto, marca, formato, ajustes])

  // Edit mode paints into a canvas the owner can see. The plan comes back with the pixels so
  // the handles sit exactly where the text landed, not where a CSS guess puts them.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!editando || !canvas) return
    let vivo = true
    const relogio = setTimeout(() => {
      desenharEm(canvas, { slide, foto, marca, formato, ajustes })
        .then((p) => {
          if (!vivo) return
          setPlanta(p)
          setErro(null)
          pintouRef.current?.(p.desvio)
        })
        .catch((e: unknown) => {
          if (vivo) setErro(String((e as Error).message ?? e))
        })
    }, 80)
    return () => { vivo = false; clearTimeout(relogio) }
  }, [editando, slide, foto, marca, formato, ajustes])

  // Object URLs hold the bitmap until revoked; the last one dies with the component.
  useEffect(() => () => { if (anterior.current) URL.revokeObjectURL(anterior.current) }, [])

  const moverTexto = (e: React.PointerEvent<HTMLElement>) => {
    if (!planta) return
    arrastar(e, formato, planta.caixa, "mover", ({ dx, dy }) =>
      onAjustes?.({
        ...ajustes,
        texto: {
          ...ajustes.texto,
          dx: planta.desvio.texto.dx + dx,
          dy: planta.desvio.texto.dy + dy,
        },
      }),
    )
  }

  const redimensionarTexto = (e: React.PointerEvent<HTMLElement>) => {
    if (!planta) return
    arrastar(e, formato, planta.caixa, "redimensionar", ({ w, h }) =>
      onAjustes?.({
        ...ajustes,
        texto: { dx: planta.desvio.texto.dx, dy: planta.desvio.texto.dy, w, h },
      }),
    )
  }

  const moverCta = (e: React.PointerEvent<HTMLElement>) => {
    if (!planta?.cta) return
    arrastar(e, formato, { x: planta.cta.x, y: planta.cta.y, w: 1, h: 1 }, "mover", ({ dx, dy }) =>
      onAjustes?.({
        ...ajustes,
        cta: { dx: planta.desvio.cta.dx + dx, dy: planta.desvio.cta.dy + dy },
      }),
    )
  }

  const moverFoto = (e: React.PointerEvent<HTMLElement>) => {
    if (!planta) return
    arrastar(e, formato, planta.janela, "mover", ({ dx, dy }) =>
      onAjustes?.({
        ...ajustes,
        foto: { dx: planta.desvio.foto.dx + dx, dy: planta.desvio.foto.dy + dy },
      }),
    )
  }

  // The CTA box is a hit target, not a measurement: the text width is only known after the
  // font renders, and an estimated box that lands within a few pixels is honest enough.
  const caixaCta = planta?.cta
    ? {
        x: planta.cta.x,
        y: planta.cta.y - planta.cta.tamanho,
        w: Math.max(60, planta.cta.texto.length * planta.cta.tamanho * 0.62),
        h: Math.round(planta.cta.tamanho * 1.4),
      }
    : null

  return (
    <div className="grid w-full max-w-[420px] gap-2">
      <div
        data-peca
        className="relative overflow-hidden rounded-xl bg-muted ring-1 ring-border"
        style={{ aspectRatio: `${formato.width} / ${formato.height}` }}
      >
        {editando ? (
          <>
            <canvas ref={canvasRef} className="block size-full" />
            {planta && camada === "texto" && (
              <Alca r={planta.caixa} formato={formato} mover={moverTexto} redimensionar={redimensionarTexto} />
            )}
            {planta && camada === "cta" && caixaCta && (
              <Alca r={caixaCta} formato={formato} mover={moverCta} />
            )}
            {planta && camada === "foto" && (
              <Alca r={planta.janela} formato={formato} mover={moverFoto} />
            )}
            {erro && (
              <div className="absolute inset-0 grid place-items-center bg-background/80 p-4 text-center text-xs text-destructive">
                {erro}
              </div>
            )}
          </>
        ) : url ? (
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center px-4 text-center text-xs text-muted-foreground">
            {erro ?? t.estudio.composing}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {erro ? t.estudio.artError : url || planta ? t.estudio.artReady : t.estudio.composing}
      </p>
    </div>
  )
}

export function EstudioPeca({ kit, contas, restantesIniciais, canUpload, inicial }: {
  kit: Marca
  contas: Conta[]
  restantesIniciais: number
  canUpload: boolean
  /** Format, slides and idea chosen in the catalogue, or a saved job reopened by `?job=`. */
  inicial?: {
    formato: string
    slides: number
    ideia: string
    ajustes?: Ajustes
    jobId?: string | null
    copy?: Copy | null
    media?: MidiaSlide
    contaId?: string
  }
}) {
  const { t } = useT()
  const router = useRouter()
  const [formatoId, setFormatoId] = useState(inicial?.formato ?? "feed-4x5")
  const [ideia, setIdeia] = useState(inicial?.ideia ?? "")
  const [slides, setSlides] = useState(inicial?.slides ?? 1)
  const [contaId, setContaId] = useState(
    inicial?.contaId && contas.some((c) => c.id === inicial.contaId)
      ? inicial.contaId
      : contas.find((c) => !pretas.has(c.platform))?.id ?? contas[0]?.id ?? "",
  )
  const [copy, setCopy] = useState<Copy | null>(inicial?.copy ?? null)
  const [jobId, setJobId] = useState<string | null>(inicial?.jobId ?? null)
  const [media, setMedia] = useState<MidiaSlide>(inicial?.media ?? [])
  const [enviandoFoto, setEnviandoFoto] = useState(false)
  const fotoEntrada = useRef<HTMLInputElement>(null)
  const [restantes, setRestantes] = useState(restantesIniciais)
  const [indice, setIndice] = useState(0)
  const [ajustes, setAjustes] = useState<Ajustes>(inicial?.ajustes ?? {})
  const [camada, setCamada] = useState<Camada | null>(null)
  const [adaptarPara, setAdaptarPara] = useState("")
  const [pending, start] = useTransition()
  const [salvando, startSalvar] = useTransition()
  const [desenhando, startArte] = useTransition()
  const [adaptando, startAdaptar] = useTransition()
  const [baixando, startBaixar] = useTransition()
  const relogioAjustes = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendente = useRef<Ajustes | null>(null)

  // The timer dies with the screen: a save that fires after unmount would toast on a page
  // the owner already left.
  useEffect(() => () => { if (relogioAjustes.current) clearTimeout(relogioAjustes.current) }, [])

  const formato = FORMATOS[formatoId] ?? FORMATOS["feed-4x5"]
  const conta = contas.find((c) => c.id === contaId)
  // A print piece never goes to the publisher: the end of the flow is a file on disk.
  const impresso = !publicavel(formato)
  const aceitaTexto = conta ? !pretas.has(conta.platform) && !impresso : false
  const publicaImagem = !impresso && conta ? pretas.has(conta.platform) && canUpload : false
  const primeiraMidia = media.find((m): m is string => Boolean(m)) ?? null
  const midiaDoSlide = media[indice] ?? primeiraMidia
  const temArte = Boolean(primeiraMidia)
  const faltaArte = (publicaImagem || impresso) && !temArte
  // Slides without their own photo fall back to the first one until `gerarArtes` fills them.
  const pendentes = copy ? copy.slides.map((_, i) => (media[i] ? -1 : i)).filter((i) => i >= 0) : []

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
      setAjustes({})
      setCamada(null)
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
      // A new photo means a new crop: a nudge that framed the old one is not a nudge here.
      // A partial retry keeps the owner's nudges, since the piece was already framed.
      if (!temArte) setAjustes({})
      if (r.pendentes.length) {
        toast.warning(t.estudio.artPartial, {
          description: fmt(t.estudio.artPartialText, { slides: r.pendentes.map((i) => i + 1).join(", ") }),
        })
      } else {
        toast.success(t.estudio.artReady)
      }
    })

  /**
   * One slide's own photo: the browser checks the 1 MB ceiling, compresses to JPEG and sends
   * to the studio image store; the returned route URL is saved in `media[indice]`.
   */
  const enviarFotoSlide = async (file: File | undefined) => {
    if (!file || !copy || !jobId) return
    if (!fotoCabe(file, Number.POSITIVE_INFINITY)) {
      toast.error(t.estudio.fotoBadFile)
      return
    }
    setEnviandoFoto(true)
    try {
      let comprimida: File
      try {
        comprimida = await comprimirFotoSlide(file)
      } catch (e) {
        const motivo = String((e as Error).message ?? e)
        toast.error(motivo === "too_large" ? t.estudio.photoTooLarge : t.estudio.fotoBadFile)
        return
      }
      const dados = new FormData()
      dados.set("imagem", comprimida)
      dados.set("kit", kit.id)
      const resposta = await fetch("/api/estudio/doc-imagem", { method: "POST", body: dados })
      if (!resposta.ok) {
        toast.error(resposta.status === 413 ? t.estudio.photoTooLarge : t.estudio.fotoBadFile)
        return
      }
      const corpo = (await resposta.json()) as { imagem?: { url?: string } }
      const url = corpo.imagem?.url
      if (!url) {
        toast.error(t.estudio.artError)
        return
      }
      const r = await salvarFotoSlideAction({ jobId, indice, url })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      setMedia(r.media)
      toast.success(t.estudio.photoUploaded)
    } catch {
      toast.error(t.estudio.artError)
    } finally {
      setEnviandoFoto(false)
    }
  }

  const salvar = () =>
    startSalvar(async () => {
      if (!copy || !jobId) return
      const texto = { caption: copy.caption, hashtags: copy.hashtags.join(" ") }

      // Instagram: one JPEG per slide, each over its own photo (pending slides fall back to
      // the first), all uploaded and claimed before the draft. The claim checks storage, so
      // a lost PUT response is not a failure yet.
      if (publicaImagem) {
        const { comporTodas } = await import("@/lib/estudio/compose")
        let arquivos: File[]
        try {
          arquivos = await comporTodas(copy.slides, { foto: primeiraMidia ?? "", marca: kit, formato, ajustes }, media)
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
   * A nudge is saved on its own, 400 ms after the last drag. This end never sends its own
   * clamp: the server parses and clamps, and the answer is what the piece uses. A failed
   * write keeps the drawing on screen and the next drag retries the whole object.
   */
  const mudarAjustes = (a: Ajustes) => {
    setAjustes(a)
    if (!jobId) return
    pendente.current = a
    if (relogioAjustes.current) clearTimeout(relogioAjustes.current)
    relogioAjustes.current = setTimeout(() => {
      const enviar = pendente.current
      pendente.current = null
      if (!enviar) return
      void salvarAjustesAction({ jobId, ajustes: enviar }).then((r) => {
        if (!r.ok) toast.error(r.error)
      })
    }, 400)
  }

  /**
   * The drag says where the owner wants the layer; the canvas says where it landed. When the
   * clamp ate part of the movement (a full-width text box cannot slide sideways), this keeps
   * the painted offset, so the saved nudge is the one on screen and the next drag starts from
   * the truth. Same object back means nothing moved: no render, no save.
   */
  const pintou = (d: Desvio) => {
    const proximo = ajustesPintados(ajustes, d)
    if (proximo !== ajustes) mudarAjustes(proximo)
  }

  /**
   * The print path: the same canvas draws the sheet, and the browser saves it. No draft, no
   * upload, no account — a poster is not a post, and pretending it were would put a 3508 px
   * file through `inspectUpload` just to be refused.
   */
  const baixar = () =>
    startBaixar(async () => {
      if (!copy || !midiaDoSlide) return
      const slide = copy.slides[Math.min(indice, copy.slides.length - 1)]
      const { compor } = await import("@/lib/estudio/compose")
      let blob: Blob
      try {
        blob = await compor({ slide, foto: midiaDoSlide, marca: kit, formato, ajustes })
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

  /**
   * The same piece on another canvas. The server copies the text and the photo, so this end
   * only chooses the destination and opens the job it returned — the new piece is a row of
   * its own, and the source keeps its draft.
   */
  const destinosAdaptar = Object.values(FORMATOS).filter((f) => componivel(f) && f.id !== formatoId)
  const alvoAdaptar = destinosAdaptar.find((f) => f.id === adaptarPara)?.id ?? destinosAdaptar[0]?.id ?? ""
  const adaptar = () =>
    startAdaptar(async () => {
      if (!jobId || !alvoAdaptar) return
      const r = await adaptarAction({ jobId, brandKitId: kit.id, format: alvoAdaptar })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(fmt(t.estudio.adaptDone, { formato: nomeDoFormato(alvoAdaptar, t) }))
      router.push(`/estudio/${kit.id}?job=${r.job.id}`)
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
        <Carrossel
          className="grid w-full max-w-[420px] gap-2"
          pageCount={copy ? copy.slides.length : 1}
          index={indice}
          onIndexChange={setIndice}
          label={t.estudio.catCarrossel}
          pageLabel={(n, total) => fmt(t.estudio.slideOf, { n, total })}
        >
          {copy && temArte ? (
            <PecaCanvas
              marca={kit}
              copy={copy}
              formatoId={formatoId}
              indice={indice}
              foto={midiaDoSlide ?? primeiraMidia ?? ""}
              ajustes={ajustes}
              camada={camada}
              onAjustes={mudarAjustes}
              onPintou={pintou}
            />
          ) : (
            <Preview marca={kit} copy={copy} formatoId={formatoId} indice={indice} />
          )}
        </Carrossel>

        {copy && temArte ? (
          <div className="grid w-full max-w-[420px] gap-2">
            {/* The layer picker: view is the default, because a piece is a JPEG until the
                owner says otherwise. Editing swaps the same drawing into a canvas. */}
            <div className="flex flex-wrap items-center justify-center gap-1 rounded-full bg-muted p-1">
              {([null, "texto", "cta", "foto"] as const).map((c) => (
                <button
                  key={c ?? "ver"}
                  type="button"
                  onClick={() => setCamada(c)}
                  disabled={c === "cta" && !copy.slides[Math.min(indice, copy.slides.length - 1)]?.cta}
                  className="min-h-9 rounded-full px-3 py-1 text-xs font-medium text-muted-foreground disabled:opacity-40 data-[on=true]:bg-background data-[on=true]:text-foreground data-[on=true]:shadow-sm"
                  data-on={camada === c}
                  aria-pressed={camada === c}
                >
                  {c === null
                    ? t.estudio.editView
                    : c === "texto"
                      ? t.estudio.editText
                      : c === "cta"
                        ? t.estudio.editCta
                        : t.estudio.editPhoto}
                </button>
              ))}
            </div>
            {camada !== null && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-center text-xs text-muted-foreground">
                <MoveIcon className="size-3.5 shrink-0" aria-hidden />
                <span>{t.estudio.editHint}</span>
                <button type="button" onClick={() => mudarAjustes({})} className="underline underline-offset-2">
                  {t.estudio.editReset}
                </button>
              </div>
            )}

            {/* One photo per slide: the browser compresses to 1 MB before this input uploads. */}
            {jobId && (
              <>
                <input
                  ref={fotoEntrada}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const arquivo = e.target.files?.[0]
                    e.target.value = ""
                    void enviarFotoSlide(arquivo)
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={enviandoFoto}
                  disabled={enviandoFoto}
                  onClick={() => fotoEntrada.current?.click()}
                >
                  <UploadIcon />
                  {enviandoFoto ? t.estudio.photoUploading : t.estudio.photoUpload}
                </Button>
              </>
            )}

            {/* Partial art: the slides listed have no photo of their own and fall back to the
                first one until the missing ones are generated again. */}
            {pendentes.length > 0 && (
              <div className="grid gap-2 rounded-xl border border-warning/30 bg-warning-subtle p-3 text-xs">
                <p className="flex items-start gap-2 font-medium text-warning">
                  <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    {t.estudio.artPartial}{" "}
                    {fmt(t.estudio.artPartialText, { slides: pendentes.map((i) => i + 1).join(", ") })}
                  </span>
                </p>
                <Button size="sm" variant="outline" loading={desenhando} disabled={desenhando || !jobId} onClick={desenhar}>
                  <ImagePlusIcon />
                  {t.estudio.artPartialRetry}
                </Button>
              </div>
            )}
          </div>
        ) : null}

        {copy && !temArte && (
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

        {copy && temArte && jobId && (
          <div className="workspace-surface grid w-full max-w-[420px] gap-2 p-3">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.adaptTitle}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label={t.estudio.adaptTarget}
                value={alvoAdaptar}
                onChange={(e) => setAdaptarPara(e.target.value)}
                className="min-h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-2 text-xs"
              >
                {destinosAdaptar.map((f) => (
                  <option key={f.id} value={f.id}>{nomeDoFormato(f.id, t)}</option>
                ))}
              </select>
              <Button size="sm" loading={adaptando} disabled={adaptando || !alvoAdaptar} onClick={adaptar}>
                <RepeatIcon />
                {t.estudio.adaptButton}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t.estudio.adaptCost}</p>
          </div>
        )}

        {copy && copy.slides.length > 1 && (
          <p className="text-xs text-muted-foreground">
            {fmt(t.estudio.slideOf, { n: indice + 1, total: copy.slides.length })}
          </p>
        )}

        <p className="max-w-[420px] text-center text-xs text-muted-foreground">{t.estudio.previewHint}</p>
      </section>

      {/* Copy: the door's answer, editable, then the draft. */}
      <section className="workspace-surface grid content-start gap-4 p-4">
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="ideia">{t.estudio.idea}</Label>
            <Link
              href={`/estudio/${kit.id}/assistente?formato=${formatoId}&slides=${slides}`}
              className="text-xs underline underline-offset-2"
            >
              {t.estudio.assistLink}
            </Link>
          </div>
          <Textarea id="ideia" value={ideia} maxLength={600} placeholder={t.estudio.ideaPlaceholder}
            onChange={(e) => setIdeia(e.target.value)} className="min-h-20" />
          <p id="studio-slides" className="mt-2 text-sm font-medium">{t.estudio.slideCount}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-labelledby="studio-slides" className="flex items-center gap-1">
              {Array.from({ length: MAX_SLIDES }, (_, i) => i + 1).map((n) => (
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
