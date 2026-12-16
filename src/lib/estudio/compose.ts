// Draws one piece at the exact size the publisher accepts. Browser only: it runs in the
// canvas the owner is already looking at. The model paints the photo; the frame, the text
// and the logo are ours. A wide model output becomes a 1080x1350 JPEG without a server render.
//
// Why not on the server: the browser already has Manrope loaded, the owner sees exactly what
// ships, and the deploy carries no native binary (no sharp, no @napi-rs/canvas).
//
// `planejar` decides where every element lands and `compor` only paints that plan. One source
// of truth means a test can assert "the body never overlaps the title" without reading pixels.

import { zonaDa, type CopySlide, type Formato, type Marca } from "@/lib/brand-contract"
import {
  aplicarCaixa, aplicarPonto, lerAjustes,
  type AjustePonto, type Ajustes, type Desvio, type Retangulo,
} from "./ajustes"

export type { Ajustes, Retangulo } from "./ajustes"

export type Layout = "faixa-baixa" | "faixa-lateral" | "cheia"

/** Anything the canvas can draw that also knows its own size. */
export type Fonte = string | HTMLImageElement | ImageBitmap

export type Pedido = {
  slide: CopySlide
  /** A URL, an already-decoded <img>, or an ImageBitmap. */
  foto: Fonte
  marca: Marca
  formato: Formato
  layout?: Layout
  logo?: Fonte | null
  /** The owner's nudges, in canvas pixels. Already parsed by `lerAjustes`. */
  ajustes?: Ajustes
}

export type TextoMedido = { tamanho: number; linhas: string[]; altura: number; y: number }

export type Planta = {
  janela: Retangulo
  caixa: Retangulo
  titulo: TextoMedido
  corpo: TextoMedido | null
  cta: { texto: string; tamanho: number; x: number; y: number } | null
  logo: Retangulo | null
  fundo: number
  /**
   * The offset that actually got painted, after the clamp. The drag handles add to this, not
   * to the raw `ajustes`, and the screen writes it back through `ajustesPintados`: the saved
   * number never promises a position the JPEG does not have.
   */
  desvio: Desvio
}

/** The order the picker shows them. The first is what a new piece gets. */
export const LAYOUTS: Layout[] = ["faixa-baixa", "faixa-lateral", "cheia"]

// Manrope is loaded by the app shell at 600/700/800. Asking for 500 makes the browser
// synthesise a weight that does not exist, which shows as a wobbly stroke in the JPEG.
const FAMILIA = "Manrope, Inter, system-ui, sans-serif"
const PESO_TITULO = 800
const PESO_CORPO = 600
const PESO_CTA = 700
const QUALIDADE = 0.92
const ENTRELINHA = 1.12

/** WCAG relative luminance, to pick black or white text over the brand colour. */
export function luminancia(hex: string): number {
  const bruto = hex.trim().replace("#", "")
  // A malformed colour fails closed to black: the caller then paints white text, which is
  // readable on the near-black the brand fallback already uses.
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(bruto)) return 0
  const n = bruto.length === 3 ? bruto.split("").map((c) => c + c).join("") : bruto
  const canal = (i: number) => {
    const v = parseInt(n.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4)
}

/** Black or white, whichever the background supports. */
export function contraste(hex: string): string {
  return luminancia(hex) > 0.45 ? "#0B1020" : "#FFFFFF"
}

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function dimensoes(f: Fonte): { w: number; h: number } {
  if (typeof f === "string") return { w: 0, h: 0 }
  if (typeof HTMLImageElement !== "undefined" && f instanceof HTMLImageElement) {
    return { w: f.naturalWidth, h: f.naturalHeight }
  }
  return { w: f.width, h: f.height }
}

async function carregar(f: Fonte): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof f !== "string") return f
  const img = new Image()
  // The photo comes from our own signed URL. Anonymous keeps the canvas untainted so
  // `toBlob` can read it back; without it the JPEG export throws SecurityError.
  img.crossOrigin = "anonymous"
  img.decoding = "async"
  img.src = f
  await img.decode()
  return img
}

/** cover: fills the window, centre crop. Never letterbox: a band of colour is a design, a gap is a bug. */
function panLimite(iw: number, ih: number, janela: Retangulo, foco?: AjustePonto): AjustePonto {
  if (!iw || !ih) return { dx: 0, dy: 0 }
  const escala = Math.max(janela.w / iw, janela.h / ih)
  // The pan is clamped to the part of the photo that hangs outside the window. Without the
  // clamp a long drag would show the brand colour in a corner of the JPEG.
  const sobraX = Math.max(0, (iw * escala - janela.w) / 2)
  const sobraY = Math.max(0, (ih * escala - janela.h) / 2)
  return {
    dx: Math.round(Math.min(sobraX, Math.max(-sobraX, foco?.dx ?? 0))),
    dy: Math.round(Math.min(sobraY, Math.max(-sobraY, foco?.dy ?? 0))),
  }
}

function cobrir(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | ImageBitmap,
  janela: Retangulo,
  foco?: AjustePonto,
) {
  const { w: iw, h: ih } = dimensoes(img)
  if (!iw || !ih) return
  const escala = Math.max(janela.w / iw, janela.h / ih)
  const dw = iw * escala
  const dh = ih * escala
  const { dx, dy } = panLimite(iw, ih, janela, foco)
  ctx.save()
  ctx.beginPath()
  ctx.rect(janela.x, janela.y, janela.w, janela.h)
  ctx.clip()
  ctx.drawImage(img, janela.x + (janela.w - dw) / 2 + dx, janela.y + (janela.h - dh) / 2 + dy, dw, dh)
  ctx.restore()
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const palavras = texto.split(/\s+/).filter(Boolean)
  const linhas: string[] = []
  let atual = ""
  for (const palavra of palavras) {
    const teste = atual ? `${atual} ${palavra}` : palavra
    // `|| !atual` keeps a word wider than the box on its own line instead of looping forever.
    if (ctx.measureText(teste).width <= largura || !atual) {
      atual = teste
    } else {
      linhas.push(atual)
      atual = palavra
    }
  }
  if (atual) linhas.push(atual)
  return linhas
}

/** Shrinks until it fits the box. Returns the size actually used, so the caller can place it. */
function ajustar(
  ctx: CanvasRenderingContext2D,
  texto: string,
  caixa: { w: number; h: number },
  max: number,
  min: number,
  peso: number,
): { tamanho: number; linhas: string[]; altura: number } {
  for (let tamanho = max; tamanho >= min; tamanho -= 2) {
    ctx.font = `${peso} ${tamanho}px ${FAMILIA}`
    const linhas = quebrar(ctx, texto, caixa.w)
    const altura = linhas.length * tamanho * ENTRELINHA
    if (altura <= caixa.h) return { tamanho, linhas, altura }
  }
  ctx.font = `${peso} ${min}px ${FAMILIA}`
  const linhas = quebrar(ctx, texto, caixa.w)
  return { tamanho: min, linhas, altura: linhas.length * min * ENTRELINHA }
}

/**
 * How a text would land in a box, without drawing it. The preview and the browser harness use
 * this to prove nothing is clipped; `planejar` uses it to place every line.
 */
export function medirTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  caixa: { w: number; h: number },
  max: number,
  min: number,
  peso: number,
): { tamanho: number; linhas: string[]; altura: number } {
  return ajustar(ctx, texto, caixa, max, min, peso)
}

/**
 * Cuts whole lines until they fit, marking the last with an ellipsis. A headline that does not
 * fit at the minimum size is better shortened than painted over the CTA - clipped text is the
 * one failure the owner cannot see in the preview and cannot fix after posting.
 */
function truncar(
  ctx: CanvasRenderingContext2D,
  linhas: string[],
  tamanho: number,
  alturaMax: number,
  largura: number,
  peso: number,
): string[] {
  const cabem = Math.max(1, Math.floor(alturaMax / (tamanho * ENTRELINHA)))
  if (linhas.length <= cabem) return linhas
  const cortadas = linhas.slice(0, cabem)
  let ultima = cortadas[cabem - 1]
  ctx.font = `${peso} ${tamanho}px ${FAMILIA}`
  // The ellipsis itself can overflow: drop characters until the marked line fits the box.
  while (ctx.measureText(`${ultima}…`).width > largura && ultima.length > 1) {
    ultima = ultima.slice(0, -1).trimEnd()
  }
  cortadas[cabem - 1] = `${ultima}…`
  return cortadas
}

/**
 * Where everything goes. The bottom reserve is the part the first version got wrong: the CTA
 * and the logo live on the safe line, so the text box has to stop above them, and the body
 * starts below the title's *measured* height - not below a guessed one.
 */
export function planejar(
  ctx: CanvasRenderingContext2D,
  pedido: Omit<Pedido, "foto">,
  temLogo: boolean,
): Planta {
  const { slide, marca, formato } = pedido
  const layout = pedido.layout ?? "faixa-baixa"
  const a = lerAjustes(pedido.ajustes)
  const { width: W, height: H } = formato
  const zona = zonaDa(marca, formato)

  const esq = Math.round((W * zona.left) / 100)
  const dir = Math.round((W * zona.right) / 100)
  const topo = Math.round((H * zona.top) / 100)
  const baixo = Math.round((H * zona.bottom) / 100)
  const linhaBase = H - baixo
  const curto = Math.min(W, H)
  // The four numbers above are margins; the clamps need edges. Keeping both in one place is
  // what stops a nudge from being measured against the margin and painting off the sheet.
  const limites = { x0: esq, x1: W - dir, y0: topo, y1: H - baixo }

  const tamCta = Math.round(curto * 0.03)
  const altCta = slide.cta ? Math.round(tamCta * 1.7) : 0
  const altLogo = temLogo ? Math.round(curto * 0.09) : 0
  const reserva = Math.max(altCta, altLogo)
  const espaco = reserva ? reserva + Math.round(H * 0.022) : 0
  const fundo = linhaBase - espaco

  const janela: Retangulo =
    layout === "cheia"
      ? { x: 0, y: 0, w: W, h: H }
      : layout === "faixa-lateral"
        ? { x: Math.round(W * 0.42), y: 0, w: W - Math.round(W * 0.42), h: H }
        : { x: 0, y: 0, w: W, h: Math.max(Math.round(H * 0.2), fundo - Math.round(H * 0.32)) }

  const caixa: Retangulo =
    layout === "cheia"
      ? { x: esq, y: Math.round(H * 0.44), w: W - esq - dir, h: Math.max(Math.round(H * 0.12), fundo - Math.round(H * 0.44)) }
      : layout === "faixa-lateral"
        ? { x: esq, y: topo, w: Math.round(W * 0.42) - esq - dir, h: Math.max(Math.round(H * 0.12), fundo - topo) }
        : { x: esq, y: janela.h + Math.round(H * 0.035), w: W - esq - dir, h: Math.max(Math.round(H * 0.12), fundo - janela.h - Math.round(H * 0.035)) }

  // A nudge is applied before the text is measured: a narrower box must re-break the lines
  // and may drop a size, otherwise the preview and the JPEG would disagree.
  const caixaAjustada = aplicarCaixa(caixa, a.texto, {
    esq: limites.x0, dir: limites.x1, topo: limites.y0, baixo: limites.y1,
  })

  const corpo = (slide.body ?? "").trim()
  // Three is the most lines a headline survives on a feed piece; past that it reads as a paragraph.
  // Print gets a size relative to the sheet: the 140 px cap that is right on a 1080 feed is a
  // caption on an A3 poster.
  const maxTitulo = limitar(
    Math.round(caixaAjustada.w * 0.16),
    24,
    formato.zone === "print" ? Math.round(curto * 0.1) : 140,
  )
  const minTitulo = Math.max(16, Math.round(maxTitulo * 0.42))
  // When there is body copy, the title gets 64% of the box and the line cap keeps it honest.
  const alturaTitulo = corpo ? Math.round(caixaAjustada.h * 0.64) : caixaAjustada.h
  const medidoTitulo = ajustar(ctx, slide.headline, { w: caixaAjustada.w, h: alturaTitulo }, maxTitulo, minTitulo, PESO_TITULO)
  const linhasTitulo = truncar(ctx, medidoTitulo.linhas, medidoTitulo.tamanho, alturaTitulo, caixaAjustada.w, PESO_TITULO)
  const titulo = { ...medidoTitulo, linhas: linhasTitulo, altura: linhasTitulo.length * medidoTitulo.tamanho * ENTRELINHA }

  let textoCorpo: TextoMedido | null = null
  if (corpo) {
    const y = caixaAjustada.y + Math.round(titulo.altura) + Math.round(titulo.tamanho * 0.3)
    const h = caixaAjustada.y + caixaAjustada.h - y
    if (h > 24) {
      // The body has its own scale: tying it to the title made a narrow column illegible.
      const maxCorpo = limitar(Math.round(caixaAjustada.w * 0.075), 18, 48)
      const medido = ajustar(ctx, corpo, { w: caixaAjustada.w, h }, maxCorpo, Math.max(12, Math.round(maxCorpo * 0.6)), PESO_CORPO)
      const linhasCorpo = truncar(ctx, medido.linhas, medido.tamanho, h, caixaAjustada.w, PESO_CORPO)
      textoCorpo = { ...medido, linhas: linhasCorpo, altura: linhasCorpo.length * medido.tamanho * ENTRELINHA, y }
    }
  }

  // The CTA sits on the safe line; the nudge moves it anywhere inside the safe box, and the
  // clamp keeps it from sliding under the Instagram interface.
  const pontoCta = aplicarPonto({ x: esq, y: linhaBase }, a.cta, {
    x0: limites.x0, x1: limites.x1, y0: limites.y0 + tamCta, y1: limites.y1,
  })
  const cantoLogo = aplicarPonto({ x: limites.x1 - altLogo, y: linhaBase - altLogo }, a.logo, {
    x0: limites.x0, x1: limites.x1 - altLogo, y0: limites.y0, y1: limites.y1 - altLogo,
  })

  const logo: Retangulo | null = (() => {
    if (!temLogo || !altLogo) return null
    return { x: cantoLogo.x, y: cantoLogo.y, w: altLogo, h: altLogo }
  })()

  return {
    janela,
    caixa: caixaAjustada,
    titulo: { ...titulo, y: caixaAjustada.y },
    corpo: textoCorpo,
    cta: slide.cta ? { texto: slide.cta.toUpperCase(), tamanho: tamCta, x: pontoCta.x, y: pontoCta.y } : null,
    logo,
    fundo,
    desvio: {
      texto: { dx: caixaAjustada.x - caixa.x, dy: caixaAjustada.y - caixa.y },
      cta: { dx: pontoCta.x - esq, dy: pontoCta.y - linhaBase },
      logo: { dx: cantoLogo.x - (limites.x1 - altLogo), dy: cantoLogo.y - (linhaBase - altLogo) },
      // The photo pan is measured in `desenharEm`, where the image size is known.
      foto: { dx: 0, dy: 0 },
    },
  }
}

function tinta(ctx: CanvasRenderingContext2D, texto: TextoMedido, cor: string, peso: number, x: number) {
  ctx.font = `${peso} ${texto.tamanho}px ${FAMILIA}`
  ctx.fillStyle = cor
  ctx.textBaseline = "top"
  let y = texto.y
  for (const linha of texto.linhas) {
    ctx.fillText(linha, x, y)
    y += texto.tamanho * ENTRELINHA
  }
}

/**
 * Paints one piece into a canvas the caller already owns and returns the plan. The piece
 * screen needs both: the pixels for the owner's eyes and the boxes for the drag handles.
 */
export async function desenharEm(canvas: HTMLCanvasElement, pedido: Pedido): Promise<Planta> {
  const { marca, formato, layout = "faixa-baixa" } = pedido
  const ajustes = lerAjustes(pedido.ajustes)
  // Measuring with a fallback font would change every line break. The weights the design uses
  // are asked for by name first; `ready` then waits for whatever else the page still needs.
  await Promise.all([
    document.fonts.load(`800 100px Manrope`),
    document.fonts.load(`700 100px Manrope`),
    document.fonts.load(`600 100px Manrope`),
  ]).catch(() => [])
  await document.fonts.ready

  const { width: W, height: H } = formato
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("sem canvas 2d")

  const foto = await carregar(pedido.foto)
  const logo = pedido.logo ? await carregar(pedido.logo) : null
  const planta = planejar(ctx, { ...pedido, layout, ajustes }, Boolean(logo))
  const { w: iw, h: ih } = dimensoes(foto)
  planta.desvio.foto = panLimite(iw, ih, planta.janela, ajustes.foto)

  // Brand colour under everything, so a transparent PNG never shows the page behind it.
  ctx.fillStyle = marca.colors.primary
  ctx.fillRect(0, 0, W, H)
  cobrir(ctx, foto, planta.janela, planta.desvio.foto)

  // Scrim: only the full-bleed layout puts text over the photo, so only it needs the fade.
  if (layout === "cheia") {
    const inicio = planta.caixa.y - Math.round(H * 0.1)
    const grd = ctx.createLinearGradient(0, inicio, 0, H)
    grd.addColorStop(0, "rgba(0,0,0,0)")
    grd.addColorStop(1, "rgba(0,0,0,0.78)")
    ctx.fillStyle = grd
    ctx.fillRect(0, inicio, W, H - inicio)
  }

  const cor = layout === "cheia" ? "#FFFFFF" : contraste(marca.colors.primary)
  tinta(ctx, planta.titulo, cor, PESO_TITULO, planta.caixa.x)

  if (planta.corpo) {
    ctx.globalAlpha = 0.84
    tinta(ctx, planta.corpo, cor, PESO_CORPO, planta.caixa.x)
    ctx.globalAlpha = 1
  }

  if (planta.cta) {
    ctx.font = `${PESO_CTA} ${planta.cta.tamanho}px ${FAMILIA}`
    ctx.fillStyle = marca.colors.accent
    ctx.textBaseline = "alphabetic"
    ctx.fillText(planta.cta.texto, planta.cta.x, planta.cta.y)
  }

  if (logo && planta.logo) {
    const { w: lw, h: lh } = dimensoes(logo)
    if (lw && lh) {
      const largura = Math.round(planta.logo.h * (lw / lh))
      ctx.globalAlpha = 0.92
      ctx.drawImage(logo, planta.logo.x, planta.logo.y, largura, planta.logo.h)
      ctx.globalAlpha = 1
    }
  }

  return planta
}

/**
 * Renders one piece and returns the JPEG the publisher accepts.
 *
 * The canvas is 1080x1350 *in pixels*, not a CSS preview: what the owner sees is the same
 * drawing at 2x, and there is no "adjust later" step.
 */
export async function compor(pedido: Pedido): Promise<Blob> {
  const canvas = document.createElement("canvas")
  await desenharEm(canvas, pedido)

  return new Promise<Blob>((ok, falha) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return falha(new Error("toBlob devolveu nulo"))
        // A tainted canvas is the one failure the owner can fix: the photo's server did not
        // send CORS headers. Say so instead of shipping an empty file.
        if (blob.size === 0) return falha(new Error("canvas contaminado: a foto nao veio com CORS"))
        ok(blob)
      },
      "image/jpeg",
      QUALIDADE,
    )
  })
}

/**
 * One JPEG per slide, in order. Each slide draws over its own photo (`midias[i]`); a slot
 * still pending - or a single-photo job - falls back to the first usable photo, never to an
 * empty canvas.
 */
/**
 * The photo one slide draws over: its own slot when filled, otherwise the first usable photo
 * in the list. A pending slot - or a job saved before per-slide photos - never renders empty.
 */
export function fotoDoSlide(midias: readonly (string | null)[] | undefined, indice: number): string | null {
  const propria = midias?.[indice]
  if (typeof propria === "string" && propria.trim()) return propria
  const primeira = midias?.find((m): m is string => typeof m === "string" && Boolean(m.trim()))
  return primeira ?? null
}

export async function comporTodas(
  slides: CopySlide[],
  resto: Omit<Pedido, "slide">,
  midias?: readonly (string | null)[],
): Promise<File[]> {
  const primeira = midias?.find((m): m is string => Boolean(m)) ?? resto.foto
  const arquivos: File[] = []
  for (const [i, slide] of slides.entries()) {
    const foto = fotoDoSlide(midias, i) ?? primeira
    const blob = await compor({ ...resto, slide, foto })
    arquivos.push(new File([blob], `peca-${resto.formato.id}-${i + 1}.jpg`, { type: "image/jpeg" }))
  }
  return arquivos
}
