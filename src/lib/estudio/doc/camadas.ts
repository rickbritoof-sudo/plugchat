// Editable layers on top of a template slide.
//
// The template markup is the base. The editor adds free-form text, image and shape layers,
// stored as typed objects on the slide JSON and baked into the markup as absolutely positioned
// elements with inline styles. Inline styles keep the layer CSS free of rule bookkeeping: one
// layer change rewrites one element, and the sanitizer checks the same values the server stores.

import { contraste, normalizarHex } from "./tema"
import { sanitizarMarkup, urlPermitida } from "./sanitizar"
import { LADO_MAX } from "./render"
import { FUNDOS, type Camada, type CamadaAjuste, type CamadaAlinhamento, type CamadaFonte, type CamadaTipo, type DocSlideJson, type Fundo } from "./tipos"

export const LIMITE_CAMADAS = 40
export const CAMADA_MIN = 24
export const CAMADA_TEXTO_MAX = 600
export const CAMADA_ROTACAO_MAX = 180

const ID_VALIDO = /^[a-z0-9][a-z0-9_-]{0,39}$/i
const TIPOS: readonly CamadaTipo[] = ["texto", "imagem", "circulo", "retangulo"]
const FONTES: readonly CamadaFonte[] = ["texto", "titulo", "manuscrita"]
const ALINHAMENTOS: readonly CamadaAlinhamento[] = ["left", "center", "right"]
const AJUSTES: readonly CamadaAjuste[] = ["cover", "contain"]
const PESOS = new Set([400, 600, 700, 800])

export type Alca = "nw" | "ne" | "sw" | "se"

const escapar = (v: string): string =>
  v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const limitar = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(n) ? n : min))

const emInteiro = (v: unknown, padrao: number, min: number, max: number): number => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? limitar(n, min, max) : padrao
}

const emDecimal = (v: unknown, padrao: number, min: number, max: number): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(limitar(n, min, max) * 100) / 100 : padrao
}

export function novoIdCamada(): string {
  const gerador = globalThis.crypto
  if (gerador && typeof gerador.randomUUID === "function") return `c-${gerador.randomUUID().slice(0, 12)}`
  return `c-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`
}

/** Reads and clears a custom hex background. Empty or invalid values disappear. */
export function lerFundoCor(v: unknown): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined
  const limpo = v.trim()
  if (!/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(limpo)) return undefined
  const normalizado = normalizarHex(limpo.startsWith("#") ? limpo : `#${limpo}`, "#FFFFFF")
  return normalizado
}

export function lerFundoImagem(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined
  const limpo = v.trim()
  return limpo && urlPermitida(limpo) ? limpo : undefined
}

export function lerFundo(v: unknown, padrao: Fundo = "claro"): Fundo {
  return typeof v === "string" && (FUNDOS as readonly string[]).includes(v) ? (v as Fundo) : padrao
}

const FONTE_PADRAO: CamadaFonte = "texto"

function lerCamada(item: unknown, indice: number): Camada | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null
  const o = item as Record<string, unknown>
  const tipo = TIPOS.includes(o.tipo as CamadaTipo) ? (o.tipo as CamadaTipo) : null
  if (!tipo) return null

  const id = typeof o.id === "string" && ID_VALIDO.test(o.id) ? o.id : `c-${indice + 1}`
  const w = emInteiro(o.w, tipo === "imagem" ? 420 : 360, 8, LADO_MAX)
  const h = emInteiro(o.h, tipo === "imagem" ? 420 : 160, 8, LADO_MAX)
  const x = emInteiro(o.x, 80, -LADO_MAX, LADO_MAX)
  const y = emInteiro(o.y, 80, -LADO_MAX, LADO_MAX)
  const rotacao = emInteiro(o.rotacao, 0, -CAMADA_ROTACAO_MAX, CAMADA_ROTACAO_MAX)
  const opacidade = emDecimal(o.opacidade, 1, 0.05, 1)
  const corPadrao = tipo === "texto" ? "#0B1020" : "#3D5BF5"
  const cor = normalizarHex(typeof o.cor === "string" ? o.cor : "", corPadrao)
  const fundoBruto = typeof o.fundo === "string" ? o.fundo.trim() : ""
  const fundo = fundoBruto && /^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(fundoBruto)
    ? normalizarHex(fundoBruto.startsWith("#") ? fundoBruto : `#${fundoBruto}`, corPadrao)
    : undefined

  const base = {
    id,
    tipo,
    x,
    y,
    w,
    h,
    rotacao,
    opacidade,
    cor,
    ...(fundo ? { fundo } : {}),
  } satisfies Camada

  if (tipo === "texto") {
    const texto = typeof o.texto === "string" ? o.texto.replace(/\r\n/g, "\n").slice(0, CAMADA_TEXTO_MAX) : ""
    const fonte = FONTES.includes(o.fonte as CamadaFonte) ? (o.fonte as CamadaFonte) : FONTE_PADRAO
    const alinhamento = ALINHAMENTOS.includes(o.alinhamento as CamadaAlinhamento)
      ? (o.alinhamento as CamadaAlinhamento)
      : "left"
    const pesoBruto = Math.round(Number(o.peso))
    const peso = PESOS.has(pesoBruto) ? pesoBruto : 700
    const tamanho = emInteiro(o.tamanho, 56, 8, 400)
    const raio = emInteiro(o.raio, 0, 0, 2000)
    return { ...base, texto, fonte, tamanho, peso, alinhamento, raio }
  }

  if (tipo === "imagem") {
    const src = typeof o.src === "string" && urlPermitida(o.src) ? o.src.trim() : ""
    if (!src) return null
    const ajuste = AJUSTES.includes(o.ajuste as CamadaAjuste) ? (o.ajuste as CamadaAjuste) : "cover"
    return { ...base, src, ajuste }
  }

  const raio = tipo === "circulo" ? 0 : emInteiro(o.raio, 0, 0, 2000)
  return { ...base, raio }
}

/** Validates a layer list from storage, a model or the browser. Drops anything malformed. */
export function lerCamadas(v: unknown): Camada[] {
  if (!Array.isArray(v)) return []
  const saida: Camada[] = []
  const vistos = new Set<string>()
  for (const item of v.slice(0, LIMITE_CAMADAS)) {
    const lida = lerCamada(item, saida.length)
    if (!lida) continue
    if (vistos.has(lida.id)) lida.id = `c-${saida.length + 1}-${Math.floor(Math.random() * 1e6).toString(36)}`
    vistos.add(lida.id)
    saida.push(lida)
  }
  return saida
}

export type NovaCamadaOpts = {
  id?: string
  texto?: string
  src?: string
  imagemW?: number
  imagemH?: number
  cor?: string
  fundo?: string
  fonte?: CamadaFonte
  alinhamento?: CamadaAlinhamento
}

/** Sensible default geometry for a newly inserted layer, centred on the slide. */
export function criarCamada(tipo: CamadaTipo, largura: number, altura: number, opts: NovaCamadaOpts = {}): Camada {
  const w = Math.max(120, Math.round(largura))
  const h = Math.max(120, Math.round(altura))
  const id = opts.id && ID_VALIDO.test(opts.id) ? opts.id : novoIdCamada()
  const base = {
    id,
    tipo,
    rotacao: 0,
    opacidade: 1,
  }

  if (tipo === "texto") {
    const t = Math.max(32, Math.round(Math.min(w, h) * 0.06))
    return {
      ...base,
      x: Math.round(w * 0.12),
      y: Math.round(h * 0.4),
      w: Math.round(w * 0.76),
      h: Math.max(t * 2.4, Math.round(h * 0.2)),
      cor: normalizarHex(opts.cor, "#0B1020"),
      ...(opts.fundo ? { fundo: normalizarHex(opts.fundo, "#FFFFFF") } : {}),
      texto: (opts.texto ?? "Seu texto").slice(0, CAMADA_TEXTO_MAX),
      fonte: opts.fonte ?? "titulo",
      tamanho: limitar(Math.round(Math.min(w, h) * 0.058), 16, 400),
      peso: 700,
      alinhamento: opts.alinhamento ?? "left",
      raio: 12,
    }
  }

  if (tipo === "imagem") {
    const fator = 0.62
    let iw = Number(opts.imagemW)
    let ih = Number(opts.imagemH)
    if (!Number.isFinite(iw) || !Number.isFinite(ih) || iw <= 0 || ih <= 0) {
      iw = 4
      ih = 5
    }
    const proporcao = iw / ih
    let lw = w * fator
    let lh = lw / proporcao
    if (lh > h * fator) {
      lh = h * fator
      lw = lh * proporcao
    }
    lw = Math.max(48, Math.round(lw))
    lh = Math.max(48, Math.round(lh))
    return {
      ...base,
      x: Math.round((w - lw) / 2),
      y: Math.round((h - lh) / 2),
      w: lw,
      h: lh,
      cor: normalizarHex(opts.cor, "#3D5BF5"),
      src: opts.src && urlPermitida(opts.src) ? opts.src.trim() : "",
      ajuste: "cover",
    }
  }

  if (tipo === "circulo") {
    const lado = Math.max(64, Math.round(Math.min(w, h) * 0.3))
    return {
      ...base,
      x: Math.round((w - lado) / 2),
      y: Math.round((h - lado) / 2),
      w: lado,
      h: lado,
      cor: normalizarHex(opts.cor, "#3D5BF5"),
      raio: 0,
    }
  }

  const rw = Math.max(80, Math.round(w * 0.5))
  const rh = Math.max(64, Math.round(Math.min(h * 0.22, 320)))
  return {
    ...base,
    x: Math.round((w - rw) / 2),
    y: Math.round((h - rh) / 2),
    w: rw,
    h: rh,
    cor: normalizarHex(opts.cor, "#F59E0B"),
    raio: 24,
  }
}

function parteGeometria(c: Camada): string {
  const girar = c.rotacao ? `;transform:rotate(${c.rotacao}deg);transform-origin:center` : ""
  return `position:absolute;left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;opacity:${c.opacidade}${girar}`
}

function fonteVar(fonte: CamadaFonte | undefined): string {
  if (fonte === "titulo") return "var(--bc-fonte-titulo)"
  if (fonte === "manuscrita") return "var(--bc-fonte-manuscrita)"
  return "var(--bc-fonte-texto)"
}

function justificar(alinhamento: CamadaAlinhamento | undefined): string {
  if (alinhamento === "center") return "center"
  if (alinhamento === "right") return "flex-end"
  return "flex-start"
}

/** One layer as an absolutely positioned element with inline styles. */
export function camadaParaHtml(c: Camada): string {
  const geo = parteGeometria(c)
  if (c.tipo === "texto") {
    const tamanho = emInteiro(c.tamanho, 56, 8, 400)
    const peso = PESOS.has(Number(c.peso)) ? Number(c.peso) : 700
    const alinhamento = ALINHAMENTOS.includes(c.alinhamento as CamadaAlinhamento) ? (c.alinhamento as CamadaAlinhamento) : "left"
    const raio = emInteiro(c.raio, 0, 0, 2000)
    const fundo = c.fundo ? `background:${normalizarHex(c.fundo, "#FFFFFF")};` : ""
    const texto = (c.texto ?? "").slice(0, CAMADA_TEXTO_MAX)
    const estilo =
      `${geo};display:flex;align-items:flex-start;justify-content:${justificar(alinhamento)};` +
      `color:${normalizarHex(c.cor, "#0B1020")};${fundo}` +
      `font-family:${fonteVar(c.fonte)};font-size:${tamanho}px;font-weight:${peso};line-height:1.15;` +
      `text-align:${alinhamento};white-space:pre-wrap;overflow-wrap:break-word;` +
      `padding:12px;border-radius:${raio}px;overflow:visible`
    return `<div class="bc-camada bc-camada-texto" data-camada="${escapar(c.id)}" style="${estilo}">${escapar(texto)}</div>`
  }

  if (c.tipo === "imagem") {
    const src = typeof c.src === "string" && urlPermitida(c.src) ? c.src.trim() : ""
    if (!src) return ""
    const ajuste = c.ajuste === "contain" ? "contain" : "cover"
    const estilo = `${geo};object-fit:${ajuste};object-position:center;display:block`
    return `<img class="bc-camada bc-camada-imagem" data-camada="${escapar(c.id)}" src="${escapar(src)}" alt="" style="${estilo}">`
  }

  const cor = normalizarHex(c.cor, "#3D5BF5")
  const raio = c.tipo === "circulo" ? "50%" : `${emInteiro(c.raio, 0, 0, 2000)}px`
  const estilo = `${geo};background:${cor};border-radius:${raio}`
  return `<div class="bc-camada bc-camada-forma" data-camada="${escapar(c.id)}" style="${estilo}"></div>`
}

function htmlDasCamadas(camadas: readonly Camada[]): string {
  const conteudo = camadas.map(camadaParaHtml).filter(Boolean).join("")
  if (!conteudo) return ""
  return `<div class="bc-camadas" data-bc-camadas="1" style="position:absolute;left:0;top:0;width:100%;height:100%;z-index:20">${conteudo}</div>`
}

/** Finds the closing `</div>` that balances the `<div` starting at `inicio`. */
function fimDaDiv(html: string, inicio: number): number {
  const re = /<div\b[^>]*>|<\/div\s*>/gi
  re.lastIndex = inicio
  let nivel = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (m[0][1] === "/") {
      nivel--
      if (nivel <= 0) return re.lastIndex
    } else {
      nivel++
    }
  }
  return -1
}

function removerGerenciados(inner: string): string {
  let texto = inner
  for (let i = 0; i < 4; i++) {
    const marca = texto.indexOf('<div class="bc-camadas"')
    if (marca === -1) break
    const fimAbertura = texto.indexOf(">", marca)
    if (fimAbertura === -1) break
    const fim = fimDaDiv(texto, marca)
    if (fim === -1) break
    texto = texto.slice(0, marca) + texto.slice(fim)
  }
  return texto.replace(/<img\b[^>]*\bclass="bc-fundo-imagem"[^>]*>/gi, "")
}

export type BaseSlide = {
  template: string
  fundo: Fundo
  inner: string
}

/**
 * Strips the editor-managed background photo and layer wrapper from a stored slide markup,
 * returning the template's own interior. `null` when the markup is not a root `#slide` div.
 */
export function separarBase(markup: string): BaseSlide | null {
  if (typeof markup !== "string") return null
  const abre = /^<div\b[^>]*>/.exec(markup)
  if (!abre || !/\bid="slide"/.test(abre[0])) return null
  if (!/<\/div>\s*$/.test(markup)) return null
  const fecha = markup.lastIndexOf("</div>")
  if (fecha < abre[0].length) return null
  const attrs = abre[0]
  const template = /\bdata-template="([a-z0-9-]+)"/.exec(attrs)?.[1] ?? ""
  const fundo = lerFundo(/\bdata-fundo="([a-z]+)"/.exec(attrs)?.[1], "claro")
  const inner = removerGerenciados(markup.slice(abre[0].length, fecha))
  return { template, fundo, inner }
}

function montarRaiz(base: BaseSlide, fundo: Fundo, corCustom: string | undefined): string {
  const tpl = base.template || "miolo-texto"
  const estilo = [
    "isolation:isolate",
    corCustom ? `background:${corCustom}` : "",
    corCustom ? `color:${contraste(corCustom)}` : "",
  ].filter(Boolean).join(";")
  return `<div id="slide" class="bc-slide bc-fundo-${fundo} bc-tpl-${tpl}" data-template="${tpl}" data-fundo="${fundo}" style="${estilo}">`
}

/**
 * Rebuilds the slide markup from the stored template base, custom background and layers.
 * Stored slides carry their own `fundo`, `fundoCor`, `fundoImagem` and `camadas`; everything
 * else is preserved untouched.
 */
export function comporSlide(slide: DocSlideJson): DocSlideJson {
  const camadas = lerCamadas(slide.camadas ?? [])
  const fundo = lerFundo(slide.fundo, "claro")
  const fundoCor = lerFundoCor(slide.fundoCor)
  const fundoImagem = lerFundoImagem(slide.fundoImagem)
  const base = separarBase(slide.markup) ?? { template: slide.id ?? "", fundo, inner: "" }
  if (!base.inner && !slide.markup.includes('id="slide"')) {
    // Unknown markup shape: leave the stored slide alone rather than lose the template.
    return { ...slide }
  }
  const baseComFundo: BaseSlide = { ...base, fundo }
  const abre = montarRaiz(baseComFundo, fundo, fundoImagem ? undefined : fundoCor)
  const imagemFundo = fundoImagem
    ? `<img class="bc-fundo-imagem" src="${escapar(fundoImagem)}" alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;z-index:-1;display:block">`
    : ""
  const camadasHtml = htmlDasCamadas(camadas)
  const markup = sanitizarMarkup(`${abre}${imagemFundo}${base.inner}${camadasHtml}</div>`)
  if (!markup) return { ...slide }

  const resto: DocSlideJson = { ...slide }
  delete resto.camadas
  delete resto.fundoCor
  delete resto.fundoImagem
  return {
    ...resto,
    fundo,
    markup,
    ...(camadas.length ? { camadas } : {}),
    ...(fundoCor ? { fundoCor } : {}),
    ...(fundoImagem ? { fundoImagem } : {}),
  }
}

/**
 * Scales layer boxes from one canvas size to another. Sizes scale uniformly by the smaller
 * axis so circles stay circles and images keep their proportions; centres follow the canvas.
 */
export function redimensionarCamadas(
  camadas: readonly Camada[],
  deLargura: number,
  deAltura: number,
  paraLargura: number,
  paraAltura: number,
): Camada[] {
  if (![deLargura, deAltura, paraLargura, paraAltura].every((n) => Number.isFinite(n) && n > 0)) {
    return lerCamadas(camadas)
  }
  const sx = paraLargura / deLargura
  const sy = paraAltura / deAltura
  const s = Math.min(sx, sy)
  return lerCamadas(
    camadas.map((c) => {
      const w = limitar(Math.round(c.w * s), 8, LADO_MAX)
      const h = limitar(Math.round(c.h * s), 8, LADO_MAX)
      const cx = (c.x + c.w / 2) * sx
      const cy = (c.y + c.h / 2) * sy
      return {
        ...c,
        x: limitar(Math.round(cx - w / 2), -LADO_MAX, LADO_MAX),
        y: limitar(Math.round(cy - h / 2), -LADO_MAX, LADO_MAX),
        w,
        h,
        ...(c.tipo === "texto" ? { tamanho: limitar(Math.round((c.tamanho ?? 56) * s), 8, 400) } : {}),
        ...(c.tipo !== "imagem" && c.tipo !== "circulo" ? { raio: limitar(Math.round((c.raio ?? 0) * s), 0, 2000) } : {}),
      }
    }),
  )
}

/** Resizes a layer box by one corner handle, keeping the opposite corner anchored. */
export function redimensionarCaixa(
  c: Camada,
  alca: Alca,
  dx: number,
  dy: number,
  larguraSlide: number,
  alturaSlide: number,
): Camada {
  let esq = c.x
  let topo = c.y
  let dir = c.x + c.w
  let base = c.y + c.h
  const maxX = Math.max(CAMADA_MIN, Math.round(larguraSlide))
  const maxY = Math.max(CAMADA_MIN, Math.round(alturaSlide))
  const minW = Math.min(CAMADA_MIN, maxX)
  const minH = Math.min(CAMADA_MIN, maxY)

  if (alca === "ne" || alca === "se") dir = limitar(dir + dx, esq + minW, maxX)
  if (alca === "nw" || alca === "sw") esq = limitar(esq + dx, 0, dir - minW)
  if (alca === "se" || alca === "sw") base = limitar(base + dy, topo + minH, maxY)
  if (alca === "ne" || alca === "nw") topo = limitar(topo + dy, 0, base - minH)

  return {
    ...c,
    x: Math.round(esq),
    y: Math.round(topo),
    w: Math.max(8, Math.round(dir - esq)),
    h: Math.max(8, Math.round(base - topo)),
  }
}
