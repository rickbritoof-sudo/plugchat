"use client"

/* eslint-disable @next/next/no-img-element -- private image route, no optimizer involved */

// Layer editor of one editable piece: a template base rendered in a sandboxed frame, free-form
// layers drawn and dragged in an overlay above it, history with 60 steps, slides, background,
// caption, resize and client-side export. Everything the editor changes is written back through
// the same slide JSON the server stores and sanitizes.

import { useEffect, useRef, useState } from "react"
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  AlertTriangleIcon, ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, CircleIcon, CopyIcon,
  DownloadIcon, ImageIcon, ImagePlusIcon, Redo2Icon, SaveIcon, SquareIcon,
  Trash2Icon, TypeIcon, Undo2Icon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { OpsPanel, OpsPill } from "@/components/mc/ops"
import { useT } from "@/components/i18n"
import { cn } from "@/lib/utils"
import { fmt } from "@/lib/i18n/locale"
import { FORMATOS, formatoPorId, geraImagem, umaPeca } from "@/lib/brand-contract"
import type { JobDocView } from "@/server/estudio/editor"
import {
  LIMITE_CAMADAS, comporSlide, criarCamada, novoIdCamada, redimensionarCaixa,
  type Alca,
} from "@/lib/estudio/doc/camadas"
import { docParaBlob, htmlDoSlide } from "@/lib/estudio/doc/render"
import { FONTE_MANUSCRITA, FONTE_TEXTO, FONTE_TITULO } from "@/lib/estudio/doc/tema"
import type { Camada, DocSlideJson, Fundo } from "@/lib/estudio/doc/tipos"
import { criarPdfDeJpegs } from "@/lib/estudio/doc/export/pdf"
import { criarZip } from "@/lib/estudio/doc/export/zip"
import {
  MAX_LEGENDA, MAX_SLIDES_EDITOR, adicionarCamada, atualizarCamada, contadoresDeLegenda, definirFundoCor,
  definirFundoImagem, duplicarSlide, lerHashtagsTexto, moverCamada, moverSlide, nomeArquivoEditor,
  removerCamada, removerSlide, slidesDoJob, trocarFundo,
} from "@/lib/estudio/editor"
import { SlidePreview } from "../../criar/slide-preview"
import { redimensionarEditorAction, salvarEditorAction } from "./acoes"
import { ListaCamadas, PainelPropriedades, type PatchCamada } from "./camada-painel"

type Estado = { slides: DocSlideJson[]; caption: string; hashtagsTexto: string }
type Historico = { undo: Estado[]; redo: Estado[] }
type Arraste = {
  id: string
  modo: "mover" | Alca
  base: Camada
  inicioX: number
  inicioY: number
  escala: number
  dx: number
  dy: number
}
type DestinoUpload = "nova" | "trocar" | "fundo"
type SaidaExport = "png" | "jpg" | "pdf" | "zip"

const FORMATOS_IMAGEM = new Set(["image/png", "image/jpeg", "image/webp"])
const LIMITE_IMAGEM_BYTES = 10 * 1024 * 1024
const MAX_HISTORICO = 60
const FUNDOS_EDITOR: readonly Fundo[] = ["claro", "escuro", "marca", "destaque"]

const ROTULO_FUNDO: Record<Fundo, string> = {
  claro: "editorBgClaro",
  escuro: "editorBgEscuro",
  marca: "editorBgMarca",
  destaque: "editorBgDestaque",
}

const ALCA_CURSOR: Record<Alca, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
}

function fonteDe(c: Camada): string {
  if (c.fonte === "titulo") return FONTE_TITULO
  if (c.fonte === "manuscrita") return FONTE_MANUSCRITA
  return FONTE_TEXTO
}

function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

function Avisos({ avisos }: { avisos: string[] }) {
  const { t } = useT()
  if (!avisos.length) return null
  return (
    <OpsPanel title={t.estudio.criarWarnings} tone="amber">
      <ul className="grid gap-1 text-sm text-warning">
        {avisos.map((a, i) => (
          <li key={`${i}-${a.slice(0, 16)}`} className="flex items-start gap-2">
            <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{a}</span>
          </li>
        ))}
      </ul>
    </OpsPanel>
  )
}

export function EstudioEditor({
  kitId, marcaNome, job: jobInicial, plataformas,
}: {
  kitId: string
  marcaNome: string
  job: JobDocView
  plataformas: string[]
}) {
  const { t } = useT()
  const e = t.estudio

  const [job, setJob] = useState<JobDocView>(jobInicial)
  const [estado, setEstado] = useState<Estado>(() => ({
    slides: slidesDoJob(jobInicial),
    caption: jobInicial.caption ?? "",
    hashtagsTexto: jobInicial.hashtags.join(" "),
  }))
  const estadoRef = useRef(estado)
  const histRef = useRef<Historico>({ undo: [], redo: [] })
  const [hist, setHistState] = useState<Historico>({ undo: [], redo: [] })
  const [sujo, setSujo] = useState(false)
  const [indice, setIndice] = useState(0)
  const indiceRef = useRef(0)
  const [selId, setSelId] = useState<string | null>(null)
  const selIdRef = useRef<string | null>(null)
  const [arraste, setArraste] = useState<Arraste | null>(null)
  const arrasteRef = useRef<Arraste | null>(null)
  const ultimaRef = useRef<string | null>(null)
  const janelaRef = useRef<number | null>(null)
  const [escala, setEscala] = useState(0.3)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputArquivoRef = useRef<HTMLInputElement>(null)
  const destinoUploadRef = useRef<DestinoUpload>("nova")

  const [salvando, setSalvando] = useState(false)
  const [exportando, setExportando] = useState<SaidaExport | null>(null)
  const [redimensionando, setRedimensionando] = useState(false)
  const [enviandoImagem, setEnviandoImagem] = useState(false)
  const [novoFormato, setNovoFormato] = useState(jobInicial.format)

  const slides = estado.slides
  const pos = Math.min(indice, Math.max(0, slides.length - 1))
  const slide = slides[pos]
  // The template base for the stage frame: layers are stripped so only background and template
  // paint live inside the iframe, while the overlay draws the layers natively and smoothly.
  const base = comporSlide({ ...slide, camadas: [] })
  const baseHtml = htmlDoSlide({ markup: base.markup, css: base.css, sharedCss: base.sharedCss ?? "" })
  const camadas = slide.camadas ?? []
  const selecionada = camadas.find((c) => c.id === selId) ?? null
  const formato = formatoPorId(job.format)
  const pecaUnica = formato ? umaPeca(formato) : false
  const tags = lerHashtagsTexto(estado.hashtagsTexto)
  const contadores = contadoresDeLegenda(estado.caption, tags, plataformas)

  const avisos: string[] = []
  for (const w of [...job.warnings, ...job.doc.warnings, ...job.doc.falhas]) {
    if (w && !avisos.includes(w)) avisos.push(w)
  }
  for (const s of job.doc.slides) {
    if (s.erro) {
      const linha = `${fmt(e.slideOf, { n: s.number, total: job.doc.slides.length })} - ${s.erro}`
      if (!avisos.includes(linha)) avisos.push(linha)
    }
    for (const a of s.avisos ?? []) if (a && !avisos.includes(a)) avisos.push(a)
  }

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const medir = () => {
      const largura = el.clientWidth
      if (largura > 0 && slide.width > 0) setEscala(largura / slide.width)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [slide.width])

  // ---- state helpers ------------------------------------------------------------------------
  const aplicarEstado = (novo: Estado) => {
    estadoRef.current = novo
    setEstado(novo)
    const max = Math.max(0, novo.slides.length - 1)
    const v = Math.max(0, Math.min(indiceRef.current, max))
    indiceRef.current = v
    setIndice(v)
  }

  const aplicarHistorico = (h: Historico) => {
    histRef.current = h
    setHistState(h)
  }

  const selecionar = (id: string | null) => {
    selIdRef.current = id
    setSelId(id)
  }

  const aplicarIndice = (n: number) => {
    const max = Math.max(0, estadoRef.current.slides.length - 1)
    const v = Math.max(0, Math.min(max, n))
    indiceRef.current = v
    setIndice(v)
  }

  const mutar = (fn: (atual: Estado) => Estado | null, chave?: string): boolean => {
    const atual = estadoRef.current
    const novo = fn(atual)
    if (!novo || novo === atual) return false
    // Consecutive edits sharing a key (typing, dragging a slider) merge into one undo step.
    // The window closes after a pause or as soon as any unkeyed action lands.
    const juntar = Boolean(chave && ultimaRef.current === chave)
    if (!juntar) {
      const h = histRef.current
      aplicarHistorico({ undo: [...h.undo, atual].slice(-MAX_HISTORICO), redo: [] })
    }
    ultimaRef.current = chave ?? null
    if (janelaRef.current !== null) window.clearTimeout(janelaRef.current)
    janelaRef.current = chave
      ? window.setTimeout(() => {
          ultimaRef.current = null
          janelaRef.current = null
        }, 1200)
      : null
    aplicarEstado(novo)
    setSujo(true)
    return true
  }

  const mutarSlide = (fn: (s: DocSlideJson) => DocSlideJson | null, chave?: string): boolean =>
    mutar((atual) => {
      const idx = Math.max(0, Math.min(indiceRef.current, atual.slides.length - 1))
      const atualSlide = atual.slides[idx]
      if (!atualSlide) return null
      const novoSecao = fn(atualSlide)
      if (!novoSecao || novoSecao === atualSlide) return null
      const lista = [...atual.slides]
      lista[idx] = novoSecao
      return { ...atual, slides: lista }
    }, chave)

  const desfazer = () => {
    const h = histRef.current
    if (!h.undo.length) return
    const anterior = estadoRef.current
    const prev = h.undo[h.undo.length - 1]
    aplicarHistorico({ undo: h.undo.slice(0, -1), redo: [...h.redo, anterior].slice(-MAX_HISTORICO) })
    ultimaRef.current = null
    aplicarEstado(prev)
    setSujo(true)
    arrasteRef.current = null
    setArraste(null)
  }

  const refazer = () => {
    const h = histRef.current
    if (!h.redo.length) return
    const anterior = estadoRef.current
    const prox = h.redo[h.redo.length - 1]
    aplicarHistorico({ undo: [...h.undo, anterior].slice(-MAX_HISTORICO), redo: h.redo.slice(0, -1) })
    ultimaRef.current = null
    aplicarEstado(prox)
    setSujo(true)
    arrasteRef.current = null
    setArraste(null)
  }

  // ---- layer operations ---------------------------------------------------------------------
  const atualizarSelecionada = (patch: PatchCamada, chave?: string) => {
    const id = selIdRef.current
    if (!id) return
    mutarSlide((s) => atualizarCamada(s, id, patch), chave)
  }

  const removerSelecionada = () => {
    const id = selIdRef.current
    if (!id) return
    if (mutarSlide((s) => removerCamada(s, id))) selecionar(null)
  }

  const duplicarSelecionada = () => {
    const id = selIdRef.current
    if (!id) return
    const sl = estadoRef.current.slides[Math.min(indiceRef.current, estadoRef.current.slides.length - 1)]
    const camada = sl?.camadas?.find((c) => c.id === id)
    if (!camada || (sl?.camadas?.length ?? 0) >= LIMITE_CAMADAS) return
    const copia: Camada = { ...camada, id: novoIdCamada(), x: camada.x + 24, y: camada.y + 24 }
    if (mutarSlide((s) => adicionarCamada(s, copia))) selecionar(copia.id)
  }

  const moverSelecionada = (direcao: -1 | 1) => {
    const id = selIdRef.current
    if (!id) return
    mutarSlide((s) => moverCamada(s, id, direcao))
  }

  const inserirCamada = (tipo: "texto" | "circulo" | "retangulo") => {
    const atual = estadoRef.current
    const sl = atual.slides[Math.min(indiceRef.current, atual.slides.length - 1)]
    if (!sl || (sl.camadas?.length ?? 0) >= LIMITE_CAMADAS) return
    const nova = criarCamada(tipo, sl.width, sl.height)
    if (mutarSlide((s) => adicionarCamada(s, nova))) selecionar(nova.id)
  }

  const escolherArquivo = (destino: DestinoUpload) => {
    destinoUploadRef.current = destino
    inputArquivoRef.current?.click()
  }

  const enviarImagem = async (arquivo: File) => {
    if (!FORMATOS_IMAGEM.has(arquivo.type)) {
      toast.error(e.criarAttachType)
      return
    }
    if (arquivo.size > LIMITE_IMAGEM_BYTES) {
      toast.error(fmt(e.criarTooLarge, { name: arquivo.name }))
      return
    }
    const destino = destinoUploadRef.current
    setEnviandoImagem(true)
    try {
      const form = new FormData()
      form.append("imagem", arquivo)
      form.append("kit", kitId)
      const res = await fetch("/api/estudio/doc-imagem", { method: "POST", body: form })
      const data = (await res.json().catch(() => ({}))) as {
        imagem?: { url?: string; width?: number | null; height?: number | null }
      }
      if (!res.ok || !data.imagem?.url) {
        toast.error(fmt(e.criarUploadFailed, { name: arquivo.name }))
        return
      }
      const url = data.imagem.url
      if (destino === "fundo") {
        mutarSlide((s) => definirFundoImagem(s, url))
      } else if (destino === "trocar") {
        const id = selIdRef.current
        if (id) mutarSlide((s) => atualizarCamada(s, id, { src: url }))
      } else {
        const atual = estadoRef.current
        const sl = atual.slides[Math.min(indiceRef.current, atual.slides.length - 1)]
        if (!sl || (sl.camadas?.length ?? 0) >= LIMITE_CAMADAS) return
        const nova = criarCamada("imagem", sl.width, sl.height, {
          src: url,
          imagemW: data.imagem.width ?? undefined,
          imagemH: data.imagem.height ?? undefined,
        })
        if (mutarSlide((s) => adicionarCamada(s, nova))) selecionar(nova.id)
      }
    } catch {
      toast.error(fmt(e.criarUploadFailed, { name: arquivo.name }))
    } finally {
      setEnviandoImagem(false)
    }
  }

  // ---- slides -------------------------------------------------------------------------------
  const mudarSlide = (i: number) => {
    aplicarIndice(i)
    selecionar(null)
  }

  const duplicarAtual = () => {
    const idx = indiceRef.current
    const r = duplicarSlide(estadoRef.current.slides, idx)
    if (!r) {
      if (pecaUnica) toast.error(e.editorSingleSlide)
      else if (estadoRef.current.slides.length >= MAX_SLIDES_EDITOR) toast.error(fmt(e.editorMaxSlides, { max: MAX_SLIDES_EDITOR }))
      return
    }
    if (mutar((prev) => ({ ...prev, slides: r }))) {
      selecionar(null)
      aplicarIndice(idx + 1)
    }
  }

  const removerAtual = () => {
    const idx = indiceRef.current
    const r = removerSlide(estadoRef.current.slides, idx)
    if (!r) {
      toast.error(e.editorSingleSlide)
      return
    }
    if (mutar((prev) => ({ ...prev, slides: r }))) {
      selecionar(null)
      aplicarIndice(Math.min(idx, r.length - 1))
    }
  }

  const moverSlideAtual = (direcao: -1 | 1) => {
    const idx = indiceRef.current
    const total = estadoRef.current.slides.length
    const destino = idx + direcao
    if (destino < 0 || destino >= total) return
    const r = moverSlide(estadoRef.current.slides, idx, direcao)
    if (mutar((prev) => ({ ...prev, slides: r }))) {
      selecionar(null)
      aplicarIndice(destino)
    }
  }

  // ---- drag and resize ----------------------------------------------------------------------
  const iniciarArraste = (ev: ReactPointerEvent<HTMLDivElement>, original: Camada) => {
    ev.stopPropagation()
    if (ev.button !== 0 && ev.pointerType === "mouse") return
    ev.preventDefault()
    if (selIdRef.current !== original.id) selecionar(original.id)
    const alvo = ev.target as HTMLElement
    const alca = alvo.dataset.alca as Alca | undefined
    const a: Arraste = {
      id: original.id,
      modo: alca ?? "mover",
      base: original,
      inicioX: ev.clientX,
      inicioY: ev.clientY,
      escala: escala > 0 ? escala : 1,
      dx: 0,
      dy: 0,
    }
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      // Capture is best effort; dragging still works while the pointer stays over the layer.
    }
    arrasteRef.current = a
    setArraste(a)
  }

  const moverArraste = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const a = arrasteRef.current
    if (!a) return
    const prox: Arraste = { ...a, dx: ev.clientX - a.inicioX, dy: ev.clientY - a.inicioY }
    arrasteRef.current = prox
    setArraste(prox)
  }

  const cancelarArraste = () => {
    arrasteRef.current = null
    setArraste(null)
  }

  const finalizarArraste = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const a = arrasteRef.current
    if (!a) return
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId)
    } catch {
      // Already released by the browser.
    }
    arrasteRef.current = null
    setArraste(null)
    const s = a.escala > 0 ? a.escala : 1
    let dx = a.dx / s
    let dy = a.dy / s
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
    if (a.modo === "mover") {
      const x = Math.round(a.base.x + dx)
      const y = Math.round(a.base.y + dy)
      mutarSlide((sl) => atualizarCamada(sl, a.id, { x, y }))
      return
    }
    const r = ((a.base.rotacao ?? 0) * Math.PI) / 180
    if (r) {
      const c0 = Math.cos(r)
      const sn = Math.sin(r)
      const rx = dx * c0 + dy * sn
      const ry = -dx * sn + dy * c0
      dx = rx
      dy = ry
    }
    const caixa = redimensionarCaixa(a.base, a.modo, dx, dy, slide.width, slide.height)
    mutarSlide((sl) => atualizarCamada(sl, a.id, { x: caixa.x, y: caixa.y, w: caixa.w, h: caixa.h }))
  }

  const camadaComArraste = (c: Camada): Camada => {
    if (!arraste || arraste.id !== c.id) return c
    const s = arraste.escala > 0 ? arraste.escala : 1
    let dx = arraste.dx / s
    let dy = arraste.dy / s
    if (arraste.modo === "mover") {
      return { ...arraste.base, x: Math.round(arraste.base.x + dx), y: Math.round(arraste.base.y + dy) }
    }
    const r = ((arraste.base.rotacao ?? 0) * Math.PI) / 180
    if (r) {
      const c0 = Math.cos(r)
      const sn = Math.sin(r)
      const rx = dx * c0 + dy * sn
      const ry = -dx * sn + dy * c0
      dx = rx
      dy = ry
    }
    return redimensionarCaixa(arraste.base, arraste.modo, dx, dy, slide.width, slide.height)
  }

  // ---- persistence, resize, export ----------------------------------------------------------
  const salvar = async () => {
    if (salvando) return
    setSalvando(true)
    try {
      const enviado = estadoRef.current
      const r = await salvarEditorAction({
        jobId: job.id,
        slides: enviado.slides,
        caption: enviado.caption,
        hashtags: lerHashtagsTexto(enviado.hashtagsTexto),
      })
      if (!r.ok) {
        toast.error(r.error || e.errGeneric)
        return
      }
      setJob(r.job)
      if (estadoRef.current === enviado) setSujo(false)
      toast.success(e.editorSaved)
    } catch {
      toast.error(e.errGeneric)
    } finally {
      setSalvando(false)
    }
  }

  const aplicarRedimensionar = async () => {
    if (redimensionando || novoFormato === job.format) return
    setRedimensionando(true)
    try {
      const r = await redimensionarEditorAction({ jobId: job.id, format: novoFormato })
      if (!r.ok) {
        toast.error(r.error || e.errGeneric)
        return
      }
      setJob(r.job)
      const novoEstado: Estado = {
        slides: slidesDoJob(r.job),
        caption: r.job.caption ?? "",
        hashtagsTexto: r.job.hashtags.join(" "),
      }
      aplicarHistorico({ undo: [], redo: [] })
      ultimaRef.current = null
      aplicarEstado(novoEstado)
      aplicarIndice(0)
      selecionar(null)
      setSujo(false)
      toast.success(e.editorSaved)
    } catch {
      toast.error(e.errGeneric)
    } finally {
      setRedimensionando(false)
    }
  }

  const exportar = async (saida: SaidaExport) => {
    if (exportando) return
    setExportando(saida)
    try {
      const atuais = estadoRef.current.slides
      const idx = Math.min(indiceRef.current, atuais.length - 1)
      const atual = atuais[idx]
      if (saida === "png" || saida === "jpg") {
        const blob = await docParaBlob(atual, saida === "png" ? "png" : "jpeg", { qualidade: 0.92 })
        baixarArquivo(blob, nomeArquivoEditor(marcaNome, job.format, `slide-${String(idx + 1).padStart(2, "0")}`, saida))
      } else {
        const fotos: { nome: string; dados: Uint8Array }[] = []
        for (let i = 0; i < atuais.length; i++) {
          const blob = await docParaBlob(atuais[i], "jpeg", { qualidade: 0.92 })
          fotos.push({
            nome: nomeArquivoEditor(marcaNome, job.format, `slide-${String(i + 1).padStart(2, "0")}`, "jpg"),
            dados: new Uint8Array(await blob.arrayBuffer()),
          })
        }
        if (saida === "pdf") {
          const pdf = criarPdfDeJpegs(fotos.map((f) => ({ jpeg: f.dados })))
          baixarArquivo(new Blob([pdf as BlobPart], { type: "application/pdf" }), nomeArquivoEditor(marcaNome, job.format, "todas", "pdf"))
        } else {
          const zip = criarZip(fotos)
          baixarArquivo(new Blob([zip as BlobPart], { type: "application/zip" }), nomeArquivoEditor(marcaNome, job.format, "todas", "zip"))
        }
      }
      toast.success(e.editorExportDone)
    } catch {
      toast.error(e.editorExportError)
    } finally {
      setExportando(null)
    }
  }

  // ---- keyboard -----------------------------------------------------------------------------
  const acoesRef = useRef({
    desfazer: () => {}, refazer: () => {}, remover: () => {}, selecionar: (id: string | null) => { void id },
    salvar: () => {},
  })
  useEffect(() => {
    acoesRef.current = { desfazer, refazer, remover: removerSelecionada, selecionar, salvar: () => { void salvar() } }
  })

  // Unsaved edits block a tab close, reload or external navigation through the browser prompt.
  useEffect(() => {
    if (!sujo) return
    const aoSair = (ev: BeforeUnloadEvent) => {
      ev.preventDefault()
      ev.returnValue = ""
    }
    window.addEventListener("beforeunload", aoSair)
    return () => window.removeEventListener("beforeunload", aoSair)
  }, [sujo])

  // Internal links (back link, side nav) are client-side navigations and skip beforeunload;
  // a capture listener stops them until the confirm is accepted.
  useEffect(() => {
    if (!sujo) return
    const guardar = (ev: MouseEvent) => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
      const alvo = ev.target as Element | null
      const link = alvo?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return
      if (link.origin !== window.location.origin) return
      if (!window.confirm(e.editorLeaveConfirm)) {
        ev.preventDefault()
        ev.stopPropagation()
      }
    }
    document.addEventListener("click", guardar, true)
    return () => document.removeEventListener("click", guardar, true)
  }, [sujo, e.editorLeaveConfirm])

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => {
      const alvo = ev.target as HTMLElement | null
      const editando = Boolean(
        alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable),
      )
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
        const k = ev.key.toLowerCase()
        if (k === "z") {
          ev.preventDefault()
          if (ev.shiftKey) acoesRef.current.refazer()
          else acoesRef.current.desfazer()
          return
        }
        if (k === "y") {
          ev.preventDefault()
          acoesRef.current.refazer()
          return
        }
        if (k === "s") {
          ev.preventDefault()
          acoesRef.current.salvar()
          return
        }
      }
      if (editando) return
      if ((ev.key === "Delete" || ev.key === "Backspace") && selIdRef.current) {
        ev.preventDefault()
        acoesRef.current.remover()
        return
      }
      if (ev.key === "Escape") acoesRef.current.selecionar(null)
    }
    window.addEventListener("keydown", aoTeclar)
    return () => window.removeEventListener("keydown", aoTeclar)
  }, [])

  // ---- render -------------------------------------------------------------------------------
  const idxSel = selecionada ? camadas.findIndex((c) => c.id === selecionada.id) : -1
  const cheio = camadas.length >= LIMITE_CAMADAS
  const formatosRedimensionaveis = Object.values(FORMATOS).filter(
    (f) => geraImagem(f) && f.width <= 6000 && f.height <= 6000,
  )

  return (
    <>
      <Link href={`/estudio/${kitId}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-3.5" />
        {e.criarBackToBrand}
      </Link>
      <div className="grid gap-4">
      <Avisos avisos={avisos} />

      <OpsPanel
        title={e.editorTitle}
        tone={sujo ? "amber" : "green"}
        meta={<OpsPill tone={sujo ? "amber" : "green"}>{sujo ? e.editorUnsaved : e.editorUpToDate}</OpsPill>}
        action={
          <Button type="button" size="sm" onClick={() => { void salvar() }} loading={salvando}>
            <SaveIcon />
            {e.editorSave}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={desfazer} disabled={!hist.undo.length} title={`${e.editorUndo} (Ctrl+Z)`}>
            <Undo2Icon />
            {e.editorUndo}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={refazer} disabled={!hist.redo.length} title={`${e.editorRedo} (Ctrl+Y)`}>
            <Redo2Icon />
            {e.editorRedo}
          </Button>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden />
          <Button type="button" variant="outline" size="sm" onClick={() => inserirCamada("texto")} disabled={cheio}>
            <TypeIcon />
            {e.editorInsertText}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => escolherArquivo("nova")} disabled={cheio} loading={enviandoImagem}>
            <ImagePlusIcon />
            {e.editorInsertImage}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => inserirCamada("circulo")} disabled={cheio}>
            <CircleIcon />
            {e.editorInsertCircle}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => inserirCamada("retangulo")} disabled={cheio}>
            <SquareIcon />
            {e.editorInsertRect}
          </Button>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">{camadas.length}/{LIMITE_CAMADAS}</span>
        </div>
      </OpsPanel>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-4">
          <OpsPanel
            title={fmt(e.slideOf, { n: pos + 1, total: slides.length })}
            meta={`${slide.width} × ${slide.height}${formato ? ` · ${formato.ratio}` : ""}`}
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="button" variant="outline" size="icon-sm" aria-label={e.editorMoveLeft} title={e.editorMoveLeft} disabled={pos <= 0} onClick={() => moverSlideAtual(-1)}>
                  <ChevronLeftIcon />
                </Button>
                <Button type="button" variant="outline" size="icon-sm" aria-label={e.editorMoveRight} title={e.editorMoveRight} disabled={pos >= slides.length - 1} onClick={() => moverSlideAtual(1)}>
                  <ChevronRightIcon />
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={duplicarAtual} disabled={pecaUnica || slides.length >= MAX_SLIDES_EDITOR} title={e.editorDuplicateSlide}>
                  <CopyIcon />
                  <span className="hidden sm:inline">{e.editorDuplicateSlide}</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={removerAtual} disabled={slides.length <= 1} title={e.editorDeleteSlide}>
                  <Trash2Icon />
                  <span className="hidden sm:inline">{e.editorDeleteSlide}</span>
                </Button>
              </div>
            }
          >
            <div className="mx-auto grid w-full max-w-[720px] gap-2">
              <div
                ref={wrapRef}
                aria-label={e.editorStageAria}
                className="relative w-full overflow-hidden rounded-xl border border-border bg-subtle select-none"
                style={{ aspectRatio: `${slide.width} / ${slide.height}` }}
              >
                <iframe
                  title={e.editorStageAria}
                  sandbox="allow-same-origin"
                  srcDoc={baseHtml}
                  tabIndex={-1}
                  scrolling="no"
                  className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
                  style={{ width: slide.width, height: slide.height, transform: `scale(${escala})` }}
                />
                <div
                  className="absolute inset-0"
                  onPointerDown={(ev) => {
                    if (ev.target === ev.currentTarget) selecionar(null)
                  }}
                >
                  <div
                    className="absolute top-0 left-0 origin-top-left"
                    style={{ width: slide.width, height: slide.height, transform: `scale(${escala})` }}
                    onPointerDown={(ev) => {
                      if (ev.target === ev.currentTarget) selecionar(null)
                    }}
                  >
                    {camadas.map((original) => {
                      const c = camadaComArraste(original)
                      const ativa = original.id === selId
                      const geo: CSSProperties = {
                        position: "absolute",
                        left: c.x,
                        top: c.y,
                        width: c.w,
                        height: c.h,
                        opacity: c.opacidade,
                        transform: c.rotacao ? `rotate(${c.rotacao}deg)` : undefined,
                        transformOrigin: "center",
                        touchAction: "none",
                        cursor: arraste?.id === original.id ? "grabbing" : "move",
                        userSelect: "none",
                      }
                      return (
                        <div
                          key={original.id}
                          data-camada={original.id}
                          style={geo}
                          onPointerDown={(ev) => iniciarArraste(ev, original)}
                          onPointerMove={moverArraste}
                          onPointerUp={finalizarArraste}
                          onPointerCancel={cancelarArraste}
                        >
                          {c.tipo === "texto" ? (
                            <div
                              style={{
                                width: "100%",
                                height: "100%",
                                boxSizing: "border-box",
                                display: "flex",
                                alignItems: "flex-start",
                                justifyContent: c.alinhamento === "center" ? "center" : c.alinhamento === "right" ? "flex-end" : "flex-start",
                                color: c.cor,
                                backgroundColor: c.fundo,
                                fontFamily: fonteDe(c),
                                fontSize: c.tamanho ?? 56,
                                fontWeight: c.peso ?? 700,
                                lineHeight: 1.15,
                                textAlign: c.alinhamento ?? "left",
                                whiteSpace: "pre-wrap",
                                overflowWrap: "break-word",
                                padding: 12,
                                borderRadius: c.raio ?? 0,
                                overflow: "visible",
                                pointerEvents: "none",
                              }}
                            >
                              {c.texto ?? ""}
                            </div>
                          ) : c.tipo === "imagem" ? (
                            <img
                              src={c.src}
                              alt=""
                              draggable={false}
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: c.ajuste === "contain" ? "contain" : "cover",
                                objectPosition: "center",
                                display: "block",
                                pointerEvents: "none",
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: "100%",
                                height: "100%",
                                backgroundColor: c.cor,
                                borderRadius: c.tipo === "circulo" ? "50%" : c.raio ?? 0,
                                pointerEvents: "none",
                              }}
                            />
                          )}
                          {ativa && (
                            <>
                              <span
                                aria-hidden
                                style={{
                                  position: "absolute",
                                  inset: 0,
                                  outline: `${Math.max(1, 2 / escala)}px solid var(--tk-brand)`,
                                  pointerEvents: "none",
                                }}
                              />
                              {(["nw", "ne", "sw", "se"] as const).map((alca) => (
                                <span
                                  key={alca}
                                  data-alca={alca}
                                  style={{
                                    position: "absolute",
                                    width: Math.max(8, 12 / escala),
                                    height: Math.max(8, 12 / escala),
                                    left: alca === "ne" || alca === "se" ? "100%" : 0,
                                    top: alca === "sw" || alca === "se" ? "100%" : 0,
                                    transform: "translate(-50%, -50%)",
                                    background: "var(--card)",
                                    border: `${Math.max(1, 2 / escala)}px solid var(--tk-brand)`,
                                    borderRadius: Math.max(2, 3 / escala),
                                    cursor: ALCA_CURSOR[alca],
                                    pointerEvents: "auto",
                                    touchAction: "none",
                                  }}
                                />
                              ))}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{e.editorSelectHint}</p>
            </div>
          </OpsPanel>

          <OpsPanel
            title={e.editorSlides}
            meta={`${pos + 1} / ${slides.length}`}
          >
            <div className="grid gap-3">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {slides.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => mudarSlide(i)}
                    aria-label={fmt(e.slideOf, { n: i + 1, total: slides.length })}
                    aria-current={i === pos}
                    className={cn(
                      "relative w-20 shrink-0 overflow-hidden rounded-lg border-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      i === pos ? "border-brand" : "border-border hover:border-brand/40",
                    )}
                  >
                    <SlidePreview slide={s} title={fmt(e.slideOf, { n: i + 1, total: slides.length })} />
                    <span className="absolute right-1 bottom-1 rounded bg-card/90 px-1 text-[10px] leading-tight font-semibold text-foreground tabular-nums">
                      {i + 1}
                    </span>
                  </button>
                ))}
              </div>
              {slides.length > 1 && (
                <input
                  type="range"
                  min={1}
                  max={slides.length}
                  step={1}
                  value={pos + 1}
                  aria-label={e.editorSlides}
                  onChange={(ev) => mudarSlide(Number(ev.target.value) - 1)}
                  className="h-2 w-full accent-[var(--tk-brand)]"
                />
              )}
              <p className="text-xs text-muted-foreground">
                {pecaUnica ? e.editorSingleSlide : fmt(e.editorMaxSlides, { max: MAX_SLIDES_EDITOR })}
              </p>
            </div>
          </OpsPanel>

          <OpsPanel title={e.caption} meta={`${contadores[0]?.total ?? 0} / ${contadores[0]?.limite ?? 2200}`}>
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="editor-legenda" className="text-xs text-muted-foreground">{e.caption}</Label>
                <Textarea
                  id="editor-legenda"
                  value={estado.caption}
                  rows={5}
                  maxLength={MAX_LEGENDA}
                  onChange={(ev) => mutar((atual) => ({ ...atual, caption: ev.target.value }), "caption")}
                />
                <p className="text-xs text-muted-foreground">{e.editorCaptionHint}</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="editor-hashtags" className="text-xs text-muted-foreground">{e.hashtags}</Label>
                <Input
                  id="editor-hashtags"
                  value={estado.hashtagsTexto}
                  onChange={(ev) => mutar((atual) => ({ ...atual, hashtagsTexto: ev.target.value }), "hashtags")}
                  placeholder="#marca #novidade"
                />
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tags.map((tag) => <OpsPill key={tag}>{tag}</OpsPill>)}
                  </div>
                )}
              </div>
              <div className="grid gap-1.5 border-t border-border pt-3">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{e.editorCounters}</p>
                <div className="flex flex-wrap gap-1.5">
                  {contadores.map((c) => (
                    <OpsPill key={c.plataforma} tone={c.excedeu ? "red" : "neutral"}>
                      <span className="uppercase">{c.plataforma}</span>
                      <span className="tabular-nums">{c.total}/{c.limite}</span>
                      {c.excedeu && <AlertTriangleIcon className="size-3" />}
                    </OpsPill>
                  ))}
                </div>
              </div>
            </div>
          </OpsPanel>
        </div>

        <div className="grid gap-4">
          <OpsPanel title={e.editorLayers} meta={`${camadas.length}/${LIMITE_CAMADAS}`}>
            <div className="grid gap-3">
              <ListaCamadas
                camadas={camadas}
                selecionada={selId}
                onSelecionar={selecionar}
                onMover={(id, direcao) => mutarSlide((s) => moverCamada(s, id, direcao))}
              />
              {selecionada ? (
                <PainelPropriedades
                  camada={selecionada}
                  podeSubir={idxSel >= 0 && idxSel < camadas.length - 1}
                  podeDescer={idxSel > 0}
                  enviandoImagem={enviandoImagem}
                  onPatch={atualizarSelecionada}
                  onDuplicar={duplicarSelecionada}
                  onRemover={removerSelecionada}
                  onMover={moverSelecionada}
                  onTrocarImagem={() => escolherArquivo("trocar")}
                />
              ) : (
                <p className="border-t border-border pt-3 text-xs text-muted-foreground">{e.editorNoSelection}</p>
              )}
            </div>
          </OpsPanel>

          <OpsPanel title={e.editorBackground}>
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-1.5">
                {FUNDOS_EDITOR.map((f) => {
                  const ativo = !slide.fundoCor && !slide.fundoImagem && slide.fundo === f
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        if (ativo) return
                        mutarSlide((s) => trocarFundo(s, f))
                      }}
                      className={cn(
                        "rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors",
                        ativo
                          ? "border-brand/40 bg-brand-subtle text-on-brand-subtle"
                          : "border-border bg-card text-muted-foreground hover:border-brand/25 hover:text-foreground",
                      )}
                    >
                      {e[ROTULO_FUNDO[f] as keyof typeof e]}
                    </button>
                  )
                })}
              </div>

              <div className="grid gap-1.5 border-t border-border pt-3">
                <span className="text-xs font-medium text-muted-foreground">{e.editorBgCustom}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={e.editorBgCustom}
                    value={/^#[0-9a-fA-F]{6}$/.test(slide.fundoCor ?? "") ? (slide.fundoCor as string).toLowerCase() : "#ffffff"}
                    onChange={(ev) => mutarSlide((s) => definirFundoCor(s, ev.target.value.toUpperCase()), "bgcor")}
                    className="h-8 w-10 cursor-pointer rounded-md border border-border bg-card p-0.5"
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">{(slide.fundoCor ?? "—").toUpperCase()}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    disabled={!slide.fundoCor}
                    onClick={() => mutarSlide((s) => definirFundoCor(s, undefined))}
                  >
                    {e.editorBgRemove}
                  </Button>
                </div>
              </div>

              <div className="grid gap-1.5 border-t border-border pt-3">
                <span className="text-xs font-medium text-muted-foreground">{e.editorBgImage}</span>
                {slide.fundoImagem && (
                  <div className="flex items-center gap-2">
                    <img src={slide.fundoImagem} alt="" className="h-12 w-16 rounded-md border border-border object-cover" />
                    <Button type="button" variant="ghost" size="sm" onClick={() => mutarSlide((s) => definirFundoImagem(s, undefined))}>
                      {e.editorBgRemove}
                    </Button>
                  </div>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  loading={enviandoImagem}
                  onClick={() => escolherArquivo("fundo")}
                >
                  <ImageIcon />
                  {e.editorUploadImage}
                </Button>
              </div>
            </div>
          </OpsPanel>

          <OpsPanel title={e.editorResize}>
            <div className="grid gap-2">
              <p className="text-xs text-muted-foreground">{e.editorResizeHint}</p>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                <span>{e.editorFormat}</span>
                <select
                  value={novoFormato}
                  onChange={(ev) => setNovoFormato(ev.target.value)}
                  className="h-9 rounded-md border border-border bg-card px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {formatosRedimensionaveis.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.id} · {f.width}×{f.height} · {f.ratio}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                loading={redimensionando}
                disabled={novoFormato === job.format}
                onClick={() => { void aplicarRedimensionar() }}
              >
                {e.editorResizeApply}
              </Button>
            </div>
          </OpsPanel>

          <OpsPanel title={e.editorExport}>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["png", e.editorExportPng],
                ["jpg", e.editorExportJpg],
                ["pdf", e.editorExportPdf],
                ["zip", e.editorExportZip],
              ] as const).map(([tipo, rotulo]) => (
                <Button
                  key={tipo}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-start"
                  loading={exportando === tipo}
                  disabled={exportando !== null}
                  onClick={() => { void exportar(tipo) }}
                >
                  <DownloadIcon />
                  <span className="min-w-0 truncate">{rotulo}</span>
                </Button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{e.editorExportHint}</p>
          </OpsPanel>
        </div>
      </div>

      <input
        ref={inputArquivoRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(ev) => {
          const arquivo = ev.target.files?.[0]
          ev.target.value = ""
          if (arquivo) void enviarImagem(arquivo)
        }}
      />
      </div>
    </>
  )
}
