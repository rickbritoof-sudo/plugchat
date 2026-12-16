// The document pipeline: template + fields + theme → a sanitised slide document, then HTML,
// SVG and (in the browser) PNG/JPEG blobs. Everything above the browser helpers is pure and
// runs in Node tests; the canvas helpers are only imported in client code paths.

import { lerCampos, fundoPermitido } from "./campos"
import { sanitizarCss, sanitizarMarkup } from "./sanitizar"
import { temaDasCores, variaveisTema, type Tema } from "./tema"
import { templatePorId } from "./templates"
import { FONTES_DOC, type Campos, type DocSlide, type DocSlideJson, type Fundo } from "./tipos"

export const LADO_MIN = 120
export const LADO_MAX = 6000

/** Brand theme variables, the four surface paints, the reset and the media placeholder. */
export function montarSharedCss(tema: Tema): string {
  const base = [
    variaveisTema(tema, "#slide"),
    "#slide{box-sizing:border-box;position:relative;overflow:hidden;margin:0;font-family:var(--bc-fonte-texto);line-height:1.2;text-rendering:optimizeLegibility}",
    "#slide *{box-sizing:border-box}",
    "#slide h1,#slide h2,#slide h3,#slide p,#slide figure,#slide blockquote{margin:0}",
    "#slide ul,#slide ol{list-style:none;margin:0;padding:0}",
    "#slide img{max-width:none}",
    "#slide.bc-fundo-claro{background:var(--bc-papel);color:var(--bc-tinta)}",
    "#slide.bc-fundo-escuro{background:var(--bc-tinta);color:var(--bc-papel)}",
    "#slide.bc-fundo-marca{background:var(--bc-primaria);color:var(--bc-sobre-primaria)}",
    "#slide.bc-fundo-destaque{background:var(--bc-realce);color:var(--bc-sobre-realce)}",
    "#slide .bc-midia{display:block;width:100%;height:100%;object-fit:cover}",
    "#slide .bc-placeholder{display:block;width:100%;height:100%;position:relative;background:linear-gradient(135deg,var(--bc-suave),var(--bc-papel))}",
    '#slide .bc-placeholder::after{content:"Imagem";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:16px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:var(--bc-apagada);opacity:0.7}',
  ].join("")
  return sanitizarCss(base)
}

export type MontarInput = {
  /** Template id (`capa-lista`, `miolo-texto`, `fim-chamada`…). Unknown ids return null. */
  template: string
  campos?: unknown
  width: number
  height: number
  tema?: Tema
  marca?: { nome?: string; logoUrl?: string | null }
  fundo?: Fundo
}

/**
 * Builds one slide. Returns null when the template is unknown, the size is out of bounds, the
 * required fields are missing, or the sanitizer rejects the output — a fail-closed contract so
 * the caller can show "this template needs a title" instead of painting a broken sheet.
 */
export function montarDoc(input: MontarInput): DocSlide | null {
  const tpl = templatePorId(input.template)
  if (!tpl) return null
  const width = Math.round(Number(input.width))
  const height = Math.round(Number(input.height))
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null
  if (width < LADO_MIN || height < LADO_MIN || width > LADO_MAX || height > LADO_MAX) return null

  const tema = input.tema ?? temaDasCores(null)
  const nome = typeof input.marca?.nome === "string" ? input.marca.nome.trim().slice(0, 80) : ""
  const marca = { nome: nome || "Sua marca", logoUrl: input.marca?.logoUrl ?? null }
  const campos = lerCampos(input.campos)
  const fundo = fundoPermitido(input.fundo ?? campos.fundo, tpl.fundos)
  const camposComFundo: Campos = { ...campos, fundo }

  const resultado = tpl.render(camposComFundo, { width, height, tema, marca })
  if (!resultado) return null

  const markup = sanitizarMarkup(resultado.markup)
  if (!markup) return null
  const css = sanitizarCss(`#slide.bc-tpl-${tpl.id}{width:${width}px;height:${height}px}${resultado.css}`)
  if (!css) return null

  return {
    id: tpl.id,
    markup,
    css,
    sharedCss: montarSharedCss(tema),
    fonts: [...FONTES_DOC],
    width,
    height,
    fundo,
    campos: camposComFundo,
    tema,
    marca,
  }
}

export const montarSlide = montarDoc

/** Same slide, new canvas size. Template, fields, theme and brand are preserved. */
export function redimensionar(doc: DocSlide, width: number, height: number): DocSlide | null {
  return montarDoc({
    template: doc.id,
    campos: doc.campos,
    width,
    height,
    tema: doc.tema,
    marca: doc.marca,
    fundo: doc.fundo,
  })
}

/** Same fields on another archetype. Returns null when the new template lacks required data. */
export function aplicarTemplate(doc: DocSlide, templateId: string): DocSlide | null {
  return montarDoc({
    template: templateId,
    campos: doc.campos,
    width: doc.width,
    height: doc.height,
    tema: doc.tema,
    marca: doc.marca,
  })
}

/** The compact JSON the editor stores per slide. Shared CSS is rebuilt from the theme. */
export function docParaJson(doc: DocSlide): DocSlideJson {
  return {
    id: doc.id,
    markup: doc.markup,
    css: doc.css,
    sharedCss: doc.sharedCss,
    fonts: doc.fonts,
    width: doc.width,
    height: doc.height,
    fundo: doc.fundo,
    campos: doc.campos,
  }
}

export type DocHtmlOpts = {
  /** `@font-face` CSS with base64 payloads, as returned by `coletarFontesEmbutidas`. */
  fontesCss?: string
}

/** The fields every renderer needs; a stored slide JSON or a freshly built DocSlide both fit. */
export type SlideRenderavel = Pick<DocSlide, "markup" | "css" | "fonts" | "width" | "height"> & { sharedCss?: string }

export type HtmlSlideParts = {
  markup: string
  css: string
  sharedCss?: string
  fontesCss?: string
}

/** The standalone HTML of one slide from its stored parts (JSON snapshots included). */
export function htmlDoSlide(partes: HtmlSlideParts): string {
  const fontes = typeof partes.fontesCss === "string" ? partes.fontesCss : ""
  return [
    "<!doctype html>",
    '<html lang="pt-BR">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    "<title>Peça — Estúdio</title>",
    `<style>${fontes}${partes.sharedCss ?? ""}${partes.css}html,body{margin:0;padding:0;background:transparent}</style>`,
    "</head>",
    `<body>${partes.markup}</body>`,
    "</html>",
  ].join("")
}

/** A standalone HTML document with one slide, ready to open in a tab or print to PDF. */
export function docParaHtml(doc: DocSlide, opts: DocHtmlOpts = {}): string {
  return htmlDoSlide({ markup: doc.markup, css: doc.css, sharedCss: doc.sharedCss, fontesCss: opts.fontesCss })
}

/** Void elements must be self-closed inside the XHTML island of `foreignObject`. */
function fecharVazias(markup: string): string {
  return markup.replace(/<(img|br)\b([^>]*)>/g, (inteiro, tag: string, attrs: string) =>
    /\/\s*$/.test(attrs) ? inteiro : `<${tag}${attrs}/>`,
  )
}

/**
 * SVG with a `foreignObject` holding the sanitised markup and CSS. Loading this SVG as an
 * image and drawing it into a canvas is what turns a slide into PNG/JPEG without a server
 * rasteriser. The CSS is wrapped in CDATA so `>` child selectors stay valid XML.
 */
export function svgDoDoc(doc: SlideRenderavel, opts: DocHtmlOpts = {}): string {
  const fontes = typeof opts.fontesCss === "string" ? opts.fontesCss : ""
  const css = `${fontes}${doc.sharedCss ?? ""}${doc.css}`.replace(/\]\]>/g, "")
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">`,
    `<foreignObject x="0" y="0" width="${doc.width}" height="${doc.height}">`,
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${doc.width}px;height:${doc.height}px">`,
    `<style><![CDATA[${css}]]></style>`,
    fecharVazias(doc.markup),
    "</div>",
    "</foreignObject>",
    "</svg>",
  ].join("")
}

export type RenderOpts = {
  /** Pre-collected base64 fonts. When absent, the browser collector runs. */
  fontesCss?: string
  /** JPEG quality, 0..1. Default 0.92, the same as the canvas composer. */
  qualidade?: number
}

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader()
    leitor.onload = () => ok(String(leitor.result))
    leitor.onerror = () => falha(new Error("falha ao ler blob"))
    leitor.readAsDataURL(blob)
  })
}

/**
 * Fetches the app's own `@font-face` files and inlines them as base64. A font URL from another
 * origin is skipped: loading it inside the SVG image would taint the canvas and break `toBlob`.
 */
const cacheFontes = new Map<string, Promise<string>>()

export async function coletarFontesEmbutidas(familias: readonly string[] = FONTES_DOC): Promise<string> {
  if (typeof document === "undefined" || !document.styleSheets) return ""
  const chave = [...familias].map((f) => f.toLowerCase()).sort().join("|")
  const guardado = cacheFontes.get(chave)
  if (guardado) return guardado
  const promessa = (async () => {
    const regras: { regra: CSSFontFaceRule; base: string }[] = []
    for (const folha of Array.from(document.styleSheets)) {
      let lista: CSSRuleList | null = null
      try {
        lista = folha.cssRules
      } catch {
        continue
      }
      if (!lista) continue
      const base = folha.href || (typeof location !== "undefined" ? location.href : undefined)
      if (!base) continue
      for (const regra of Array.from(lista)) {
        const nome = regra.constructor?.name ?? ""
        if (nome !== "CSSFontFaceRule" && !(typeof CSSFontFaceRule !== "undefined" && regra instanceof CSSFontFaceRule)) continue
        const r = regra as CSSFontFaceRule
        const fam = r.style.getPropertyValue("font-family").replace(/["']/g, "").trim()
        if (familias.some((f) => f.toLowerCase() === fam.toLowerCase())) regras.push({ regra: r, base })
      }
    }
    const baixadas = new Map<string, string>()
    const saida: string[] = []
    for (const { regra: r, base } of regras) {
      const src = r.style.getPropertyValue("src")
      const urls = [...src.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1])
      const peso = r.style.getPropertyValue("font-weight") || "400"
      const estilo = r.style.getPropertyValue("font-style") || "normal"
      const familia = r.style.getPropertyValue("font-family")
      for (const bruto of urls.slice(0, 1)) {
        try {
          // Next.js serves the woff2 files next to the stylesheet chunk as `../media/...`;
          // a bare `fetch("..")` would resolve against the page URL and 404.
          const url = new URL(bruto, base).href
          if (!/^https?:/i.test(url)) continue
          let dataUrl = baixadas.get(url)
          if (!dataUrl) {
            const resp = await fetch(url, { credentials: "same-origin" })
            if (!resp.ok) continue
            const blob = await resp.blob()
            dataUrl = await blobParaDataUrl(blob)
            baixadas.set(url, dataUrl)
          }
          const formato = /\.woff2(\?|$)/i.test(url)
            ? "woff2"
            : /\.woff(\?|$)/i.test(url)
              ? "woff"
              : /\.otf(\?|$)/i.test(url)
                ? "opentype"
                : "truetype"
          saida.push(`@font-face{font-family:${familia};font-style:${estilo};font-weight:${peso};src:url(${dataUrl}) format("${formato}")}`)
          break
        } catch {
          // Missing font is not fatal: the stack falls back to system-ui.
        }
      }
    }
    return saida.join("")
  })()
  cacheFontes.set(chave, promessa)
  promessa.then((css) => {
    // An empty result (e.g. stylesheets not ready yet) should not poison later exports.
    if (!css) cacheFontes.delete(chave)
  }, () => cacheFontes.delete(chave))
  return promessa
}

/**
 * Replaces every allowed `<img src="/api/estudio/...">` with a data URL before the markup goes
 * into the SVG image. An image that fails to load becomes the same placeholder the templates
 * draw when the slot is empty, so the layout holds instead of showing a broken icon.
 */
export async function inlinarImagens(markup: string): Promise<string> {
  if (typeof fetch !== "function" || typeof FileReader === "undefined") return markup
  const re = /<img\b[^>]*\bsrc="([^"]+)"[^>]*>/g
  const alvos: { tag: string; src: string }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(markup))) {
    const src = m[1].replace(/&amp;/g, "&")
    if (!/^data:/i.test(src)) alvos.push({ tag: m[0], src })
  }
  if (!alvos.length) return markup
  const trocas = new Map<string, string>()
  for (const alvo of alvos) {
    try {
      const resp = await fetch(alvo.src, { credentials: "same-origin" })
      if (!resp.ok) throw new Error(String(resp.status))
      const dataUrl = await blobParaDataUrl(await resp.blob())
      trocas.set(alvo.tag, alvo.tag.replace(/src="[^"]*"/, `src="${dataUrl}"`))
    } catch {
      trocas.set(alvo.tag, '<div class="bc-placeholder" aria-hidden="true"></div>')
    }
  }
  return markup.replace(re, (tag) => trocas.get(tag) ?? tag)
}

/** Browser only: rasterises one slide to a canvas at the document's exact pixel size. */
export async function docParaCanvas(doc: SlideRenderavel, opts: RenderOpts = {}): Promise<HTMLCanvasElement> {
  if (typeof document === "undefined" || typeof Image === "undefined" || typeof URL === "undefined") {
    throw new Error("render em canvas exige navegador")
  }
  const fontesCss = opts.fontesCss ?? (await coletarFontesEmbutidas(doc.fonts))
  const markup = await inlinarImagens(doc.markup)
  const svg = svgDoDoc({ ...doc, markup }, { fontesCss })
  // A data URL keeps the canvas untainted in Chromium; a blob URL with foreignObject
  // makes toBlob/toDataURL throw SecurityError even when every resource is inline.
  const img = new Image()
  img.decoding = "async"
  const carregada = new Promise<void>((ok, falha) => {
    img.onload = () => ok()
    img.onerror = () => falha(new Error("falha ao rasterizar o slide"))
  })
  img.src = `data:image/svg+xml;base64,${utf8ParaBase64(svg)}`
  await carregada
  if (typeof img.decode === "function") {
    try {
      await img.decode()
    } catch {
      // Some engines reject decode() after onload; the image is already painted.
    }
  }
  const canvas = document.createElement("canvas")
  canvas.width = doc.width
  canvas.height = doc.height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("canvas 2d indisponível")
  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(0, 0, doc.width, doc.height)
  ctx.drawImage(img, 0, 0, doc.width, doc.height)
  return canvas
}

function utf8ParaBase64(texto: string): string {
  const bytes = new TextEncoder().encode(texto)
  let binario = ""
  const bloco = 0x8000
  for (let i = 0; i < bytes.length; i += bloco) {
    binario += String.fromCharCode(...bytes.subarray(i, i + bloco))
  }
  return btoa(binario)
}

export type TipoSaida = "png" | "jpeg"

/** Browser only: one slide as a PNG or JPEG blob at full canvas size. */
export async function docParaBlob(
  doc: SlideRenderavel,
  tipo: TipoSaida = "png",
  opts: RenderOpts = {},
): Promise<Blob> {
  const canvas = await docParaCanvas(doc, opts)
  const mime = tipo === "jpeg" ? "image/jpeg" : "image/png"
  const qualidade = tipo === "jpeg" ? Math.min(1, Math.max(0.5, opts.qualidade ?? 0.92)) : undefined
  return new Promise<Blob>((ok, falha) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return falha(new Error("toBlob devolveu nulo"))
        if (blob.size === 0) return falha(new Error("canvas contaminado"))
        ok(blob)
      },
      mime,
      qualidade,
    )
  })
}
