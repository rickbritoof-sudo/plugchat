// Fail-closed sanitizer for markup and CSS that came from a model or from the browser editor.
//
// The editor renders HTML inside the owner's session, so the allowlist is the boundary: only
// layout tags, only non-script attributes, only images from the studio's own routes or inline
// data URLs of the owner's uploads. CSS is scoped to `#slide` so a generated rule can never
// restyle the app behind the canvas. Anything unrecognised is dropped, never trusted.

const LIMITE_HTML = 600_000
const LIMITE_CSS = 400_000
const LIMITE_PROFUNDIDADE = 128

const TAGS_PERMITIDAS = new Set([
  "div", "span", "p", "strong", "em", "b", "i", "br", "ul", "ol", "li", "img",
  "section", "header", "footer", "figure", "figcaption", "blockquote", "small", "h1", "h2", "h3", "h4",
])

const VAZIAS = new Set(["br", "img"])

// Elements whose entire subtree is discarded: keeping the text of a <script> would still leak
// a payload that a later editor might turn back into markup.
const COM_CONTEUDO_PERIGOSO =
  /<(script|style|iframe|object|embed|noscript|template|svg|math|textarea|title|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi

const PROPRIEDADES_CSS = new Set(
  (
    "display position top right bottom left inset width height min-width min-height max-width max-height " +
    "margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left " +
    "gap row-gap column-gap flex flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content " +
    "justify-content justify-items justify-self place-items place-content grid-template-columns grid-template-rows grid-column " +
    "grid-row grid-auto-flow grid-auto-rows grid-auto-columns color background background-color background-image background-size " +
    "background-position background-repeat opacity font font-family font-size font-weight font-style line-height letter-spacing " +
    "word-spacing text-align text-transform text-decoration text-decoration-color text-decoration-thickness text-underline-offset " +
    "text-shadow white-space word-break overflow-wrap border border-top border-right border-bottom border-left border-color " +
    "border-width border-style border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius " +
    "border-bottom-right-radius outline outline-color outline-width outline-style outline-offset box-shadow box-sizing overflow " +
    "overflow-x overflow-y object-fit object-position transform transform-origin rotate scale translate z-index aspect-ratio " +
    "isolation mix-blend-mode filter inset list-style vertical-align text-overflow clip-path content quotes"
  ).split(/\s+/),
)

const VALOR_PROIBIDO = /(expression\s*\(|javascript\s*:|vbscript\s*:|@import|behavior\s*:|-moz-binding|url\s*\()/i

/** Only the studio's own image routes and inline upload data URLs are allowed as sources. */
export function urlPermitida(valor: unknown): boolean {
  if (typeof valor !== "string") return false
  const url = valor.trim()
  if (!url) return false
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(url)) return url.length <= 16_000_000
  if (url.length > 600) return false
  return /^\/api\/estudio\/[a-zA-Z0-9/_-]+(?:\?[a-zA-Z0-9=&_%.-]*)?$/.test(url) && !url.includes("..")
}

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
}

/**
 * Single-pass entity decode. Input markup is already HTML — decoding before re-escaping keeps
 * `&amp;` from becoming `&amp;amp;` without ever running a second pass that could turn an
 * encoded `&amp;lt;` back into a `<` tag.
 */
function desescapar(valor: string): string {
  return valor.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,8});/g, (inteiro, corpo: string) => {
    if (corpo[0] === "#") {
      const cp = corpo[1] === "x" || corpo[1] === "X"
        ? parseInt(corpo.slice(2), 16)
        : parseInt(corpo.slice(1), 10)
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff) return inteiro
      try {
        return String.fromCodePoint(cp)
      } catch {
        return inteiro
      }
    }
    const nome = corpo.toLowerCase()
    return Object.hasOwn(ENTIDADES, nome) ? ENTIDADES[nome] : inteiro
  })
}

function escaparAtributo(valor: string): string {
  return desescapar(valor)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function escaparTexto(texto: string): string {
  return desescapar(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function declaracaoPermitida(propriedade: string, valor: string): string | null {
  const prop = propriedade.trim().toLowerCase()
  const val = valor.trim()
  if (!prop || !val || val.length > 700) return null
  const custon = /^--[a-z0-9-]{1,48}$/.test(prop)
  if (!custon && !PROPRIEDADES_CSS.has(prop)) return null
  if (/[<>{};\\]/.test(val)) return null
  if (VALOR_PROIBIDO.test(val)) return null
  if (prop === "position" && /\bfixed\b/i.test(val)) return null
  if (prop === "content" && /\b(attr|var)\s*\(/i.test(val)) return null
  return `${prop}:${val}`
}

function sanitizarDeclaracoes(texto: string): string {
  const saida: string[] = []
  for (const parte of texto.split(";")) {
    const corte = parte.indexOf(":")
    if (corte === -1) continue
    const ok = declaracaoPermitida(parte.slice(0, corte), parte.slice(corte + 1))
    if (ok) saida.push(ok)
  }
  return saida.join(";")
}

function classePermitida(valor: string): string {
  const tokens = valor
    .trim()
    .split(/\s+/)
    .filter((t) => /^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(t))
    .slice(0, 40)
  return tokens.join(" ")
}

function atributosPermitidos(tag: string, bruto: string): { attrs: string; temSrc: boolean; src: string } | null {
  const attrs: string[] = []
  let temSrc = false
  let src = ""
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(bruto))) {
    const nome = m[1].toLowerCase()
    const valor = desescapar(m[2] ?? m[3] ?? m[4] ?? "")
    if (nome.startsWith("on")) continue
    if (nome === "class") {
      const cls = classePermitida(valor)
      if (cls) attrs.push(`class="${escaparAtributo(cls)}"`)
    } else if (nome === "style") {
      const css = sanitizarDeclaracoes(valor)
      if (css) attrs.push(`style="${escaparAtributo(css)}"`)
    } else if (nome === "id") {
      if (/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(valor)) attrs.push(`id="${valor}"`)
    } else if (nome === "src") {
      if (tag === "img" && urlPermitida(valor)) {
        temSrc = true
        src = valor.trim()
        attrs.push(`src="${escaparAtributo(src)}"`)
      }
    } else if (nome === "alt" || nome === "title") {
      attrs.push(`${nome}="${escaparAtributo(valor.slice(0, 300))}"`)
    } else if (nome === "width" || nome === "height") {
      if (/^\d{1,5}$/.test(valor)) attrs.push(`${nome}="${Number(valor)}"`)
    } else if (nome === "role") {
      if (/^[a-z-]{1,24}$/.test(valor)) attrs.push(`role="${valor}"`)
    } else if (/^(data|aria)-[a-z0-9-]{1,32}$/.test(nome)) {
      attrs.push(`${nome}="${escaparAtributo(valor.slice(0, 200))}"`)
    }
  }
  if (tag === "img" && !temSrc) return null
  return { attrs: attrs.length ? ` ${attrs.join(" ")}` : "", temSrc, src }
}

/**
 * Tokenizes markup by hand instead of relying on a DOM: this runs in Node tests too. Opens
 * and closes are balanced; a void element is written self-contained; an `<img>` without an
 * allowed src disappears; dangerous subtrees disappear before tokenizing.
 */
export function sanitizarMarkup(html: string): string {
  if (typeof html !== "string") return ""
  if (html.length > LIMITE_HTML) return ""
  let limpo = html
  for (let i = 0; i < 5; i++) {
    const antes = limpo
    limpo = limpo.replace(COM_CONTEUDO_PERIGOSO, "")
    if (limpo === antes) break
  }
  // A leftover tag of a dangerous element (unclosed or self-closed) still goes away.
  limpo = limpo.replace(/<\/?(script|style|iframe|object|embed|noscript|template|svg|math|textarea|title|head)\b[^>]*>/gi, "")

  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g
  const pilha: string[] = []
  const saida: string[] = []
  let ultimo = 0
  let total = 0
  let m: RegExpExecArray | null

  const empurrar = (s: string): boolean => {
    total += s.length
    if (total > LIMITE_HTML) return false
    saida.push(s)
    return true
  }

  while ((m = re.exec(limpo))) {
    if (m.index > ultimo) {
      if (!empurrar(escaparTexto(limpo.slice(ultimo, m.index)))) return ""
    }
    ultimo = re.lastIndex
    const fechando = m[1] === "/"
    const tag = m[2].toLowerCase()
    const bruto = m[3] ?? ""

    if (!TAGS_PERMITIDAS.has(tag)) continue

    if (fechando) {
      if (VAZIAS.has(tag)) continue
      const pos = pilha.lastIndexOf(tag)
      if (pos === -1) continue
      while (pilha.length > pos) {
        const t = pilha.pop() as string
        if (!empurrar(`</${t}>`)) return ""
      }
      continue
    }

    if (VAZIAS.has(tag)) {
      const lidos = atributosPermitidos(tag, bruto)
      if (!lidos) continue
      if (!empurrar(`<${tag}${lidos.attrs}>`)) return ""
      continue
    }

    if (pilha.length >= LIMITE_PROFUNDIDADE) return ""
    const lidos = atributosPermitidos(tag, bruto)
    if (!lidos) continue
    pilha.push(tag)
    if (!empurrar(`<${tag}${lidos.attrs}>`)) return ""
  }

  if (ultimo < limpo.length) {
    if (!empurrar(escaparTexto(limpo.slice(ultimo)))) return ""
  }
  while (pilha.length) {
    if (!empurrar(`</${pilha.pop()}>`)) return ""
  }
  return saida.join("")
}

/** Removes every at-rule (`@import`, `@font-face`, `@media`…) — the studio owns fonts and layout. */
function removerArrobas(css: string): string {
  let out = ""
  let i = 0
  while (i < css.length) {
    const ch = css[i]
    if (ch === "@") {
      i++
      while (i < css.length && /[a-zA-Z-]/.test(css[i])) i++
      while (i < css.length && css[i] !== ";" && css[i] !== "{") i++
      if (css[i] === "{") {
        let d = 1
        i++
        while (i < css.length && d > 0) {
          if (css[i] === "{") d++
          else if (css[i] === "}") d--
          i++
        }
      } else if (css[i] === ";") {
        i++
      }
      continue
    }
    out += ch
    i++
  }
  return out
}

function dividirSeletores(sel: string): string[] {
  const partes: string[] = []
  let atual = ""
  let par = 0
  for (const c of sel) {
    if (c === "(") par++
    else if (c === ")") par = Math.max(0, par - 1)
    if (c === "," && par === 0) {
      partes.push(atual)
      atual = ""
    } else {
      atual += c
    }
  }
  partes.push(atual)
  return partes
}

function seletorPermitido(sel: string): boolean {
  const s = sel.trim()
  if (!s || s.length > 240) return false
  // Every rule must stay inside the slide: a generated selector can never reach the app.
  if (!/^(#slide|\.bc-slide)(?![a-zA-Z0-9_-])/.test(s)) return false
  if (/[<>{}@]/.test(s)) return false
  if (/\/\*|\*\/|url\s*\(|expression/i.test(s)) return false
  return /^[a-zA-Z0-9#._:,\s>~+[\]="'()*^$%|/-]+$/.test(s)
}

/**
 * Scoped CSS sanitizer. Keeps only rules whose selectors start at `#slide`/`.bc-slide`, only
 * allowlisted properties with safe values, and drops every at-rule. Unparseable chunks are
 * discarded; the function never throws.
 */
export function sanitizarCss(css: string): string {
  if (typeof css !== "string") return ""
  if (css.length > LIMITE_CSS) return ""
  const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const texto = removerArrobas(semComentarios)
  const saida: string[] = []
  let i = 0
  let total = 0

  while (i < texto.length) {
    const abre = texto.indexOf("{", i)
    if (abre === -1) break
    const seletoresBrutos = texto.slice(i, abre)
    // Find the matching close; a nested `{` means a rule inside a rule — drop it whole.
    let d = 1
    let j = abre + 1
    let aninhado = false
    while (j < texto.length && d > 0) {
      if (texto[j] === "{") {
        aninhado = true
        d++
      } else if (texto[j] === "}") {
        d--
      }
      j++
    }
    if (d !== 0) break
    i = j
    if (aninhado) continue
    const decls = sanitizarDeclaracoes(texto.slice(abre + 1, j - 1))
    if (!decls) continue
    const seletores = dividirSeletores(seletoresBrutos)
      .map((s) => s.trim())
      .filter(seletorPermitido)
    if (!seletores.length) continue
    const bloco = `${seletores.join(",")}{${decls}}`
    total += bloco.length
    if (total > LIMITE_CSS) return ""
    saida.push(bloco)
  }
  return saida.join("")
}
