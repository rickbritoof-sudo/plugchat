// Reading a brand brief without a dependency.
//
// The studio receives .md, .txt, .pdf, .docx, .html, .csv, .json and .rtf. The workspace has
// no parser package and the house rule is to build on what is already installed, so this file
// carries the four readers that matter: a PDF content-stream reader over `node:zlib`, a ZIP
// reader for .docx, an XML/HTML tag stripper, and plain text.
//
// What this cannot do, said once and loudly: a scanned PDF has no text stream, and a PDF whose
// fonts use a custom CID encoding hands out glyph ids instead of letters. Both end as
// `status: 'failed'` with a message the owner can act on, never as a silently empty kit.
//
// Everything here is pure and bounded: the caller keeps the bytes, this file only reads them.

import { createHash } from "node:crypto"
import { constants as zlibConstants, inflateRawSync, inflateSync } from "node:zlib"

export type FormatoIngestao = "pdf" | "docx" | "md" | "txt" | "csv" | "html" | "json" | "rtf"

export type IngestaoOk = { ok: true; formato: FormatoIngestao; texto: string; chars: number }
export type IngestaoFalha = { ok: false; motivo: "unsupported" | "vazio" | "ilegivel"; detalhe?: string }
export type Ingestao = IngestaoOk | IngestaoFalha

/** A brief over 8 MB is a scan dump, not a document. Refused before it reaches the parser. */
export const LIMITE_BYTES = 8 * 1024 * 1024
/** The deriver reads 240k characters; beyond that the tail is a catalogue, not DNA. */
export const LIMITE_CHARS = 240_000

const MIMES: Record<string, FormatoIngestao> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/markdown": "md",
  "text/x-markdown": "md",
  "text/plain": "txt",
  "text/csv": "csv",
  "text/html": "html",
  "application/json": "json",
  "application/rtf": "rtf",
  "text/rtf": "rtf",
}

const EXTS: Record<string, FormatoIngestao> = {
  pdf: "pdf", docx: "docx", md: "md", markdown: "md", txt: "txt", text: "txt",
  csv: "csv", html: "html", htm: "html", json: "json", rtf: "rtf",
}

/** The extension wins over the browser's guess: Windows sends .md as application/octet-stream. */
export function formatoDe(nome: string, mime: string | null | undefined): FormatoIngestao | null {
  const ext = nome.toLowerCase().split(".").pop() ?? ""
  if (Object.hasOwn(EXTS, ext)) return EXTS[ext]
  const tipo = (mime ?? "").toLowerCase().split(";")[0].trim()
  return Object.hasOwn(MIMES, tipo) ? MIMES[tipo] : null
}

export function hashSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

/** Decodes bytes as text, honouring the two BOMs a Word export can carry. */
function decodificar(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2))
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2))
  }
  const semBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes
  return new TextDecoder("utf-8", { fatal: false }).decode(semBom)
}

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", bull: "•", middot: "·",
  // Latin-1 named entities: a Portuguese brief is full of them, and a browser export writes
  // `&atilde;` instead of `ã` more often than not.
  aacute: "á", agrave: "à", acirc: "â", atilde: "ã", auml: "ä", aring: "å", aelig: "æ",
  ccedil: "ç", eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", iacute: "í", igrave: "ì",
  icirc: "î", iuml: "ï", ntilde: "ñ", oacute: "ó", ograve: "ò", ocirc: "ô", otilde: "õ",
  ouml: "ö", oslash: "ø", uacute: "ú", ugrave: "ù", ucirc: "û", uuml: "ü", yacute: "ý",
  yuml: "ÿ", szlig: "ß", Aacute: "Á", Agrave: "À", Acirc: "Â", Atilde: "Ã", Auml: "Ä",
  Aring: "Å", AElig: "Æ", Ccedil: "Ç", Eacute: "É", Egrave: "È", Ecirc: "Ê", Euml: "Ë",
  Iacute: "Í", Igrave: "Ì", Icirc: "Î", Iuml: "Ï", Ntilde: "Ñ", Oacute: "Ó", Ograve: "Ò",
  Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö", Oslash: "Ø", Uacute: "Ú", Ugrave: "Ù", Ucirc: "Û",
  Uuml: "Ü", Yacute: "Ý", ordf: "ª", ordm: "º", deg: "°", euro: "€", pound: "£", cent: "¢",
  sect: "§", para: "¶", times: "×", divide: "÷", plusmn: "±", frac12: "½", micro: "µ",
}

function entidades(texto: string): string {
  return texto.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (todo, corpo: string) => {
    if (corpo.startsWith("#x") || corpo.startsWith("#X")) {
      const n = Number.parseInt(corpo.slice(2), 16)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : todo
    }
    if (corpo.startsWith("#")) {
      const n = Number.parseInt(corpo.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : todo
    }
    return ENTIDADES[corpo.toLowerCase()] ?? todo
  })
}

/** HTML and the XML inside a .docx share one shape: blocks break the line, tags go away. */
function textoDeMarcacao(xml: string, docx: boolean): string {
  let s = xml
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
  if (docx) {
    s = s
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
  }
  s = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre|table)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, " ")
  return entidades(s)
}

// ── PDF ────────────────────────────────────────────────────────────────────────────────────

/** WinAnsi and PDFDocEncoding differ from latin-1 only in the 0x80–0x9F band. */
const WIN_ANSI: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡",
  0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘",
  0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜",
  0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
}

function bytesParaTexto(bytes: number[]): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let saida = ""
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const n = (bytes[i] << 8) | bytes[i + 1]
      if (n === 0) continue
      saida += String.fromCharCode(n)
    }
    return saida
  }
  let saida = ""
  for (const b of bytes) saida += WIN_ANSI[b] ?? String.fromCharCode(b)
  return saida
}

function escaparPdf(bruto: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < bruto.length; i++) {
    const c = bruto[i]
    if (c !== "\\") {
      bytes.push(bruto.charCodeAt(i) & 0xff)
      continue
    }
    const p = bruto[++i] ?? ""
    if (p === "n") bytes.push(0x0a)
    else if (p === "r") bytes.push(0x0d)
    else if (p === "t") bytes.push(0x09)
    else if (p === "b") bytes.push(0x08)
    else if (p === "f") bytes.push(0x0c)
    else if (p >= "0" && p <= "7") {
      let octal = p
      while (octal.length < 3 && bruto[i + 1] >= "0" && bruto[i + 1] <= "7") octal += bruto[++i]
      bytes.push(Number.parseInt(octal, 8) & 0xff)
    } else if (p === "\n") {
      // A backslash before a newline is a soft line break inside the string.
    } else bytes.push(p.charCodeAt(0) & 0xff)
  }
  return bytes
}

function hexPdf(bruto: string): number[] {
  const limpo = bruto.replace(/[^0-9a-fA-F]/g, "")
  const pares = limpo.length % 2 ? `${limpo}0` : limpo
  const bytes: number[] = []
  for (let i = 0; i < pares.length; i += 2) bytes.push(Number.parseInt(pares.slice(i, i + 2), 16))
  return bytes
}

/**
 * Walks a content stream and keeps what `Tj`, `TJ`, `'` and `"` draw. A line-move operator
 * breaks the line; every other operator is noise. This is not a renderer — it is a reader
 * that knows where text starts and stops.
 */
function textoDeConteudo(conteudo: string): string {
  const token = /\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]*>|\bTJ\b|\bTj\b|\bTd\b|\bTD\b|\bTm\b|\bT\*|\bET\b|\bBT\b|'|"/g
  const partes: string[] = []
  let dentro = false
  for (const m of conteudo.matchAll(token)) {
    const bruto = m[0]
    if (bruto === "BT") { dentro = true; continue }
    if (bruto === "ET") { dentro = false; partes.push("\n"); continue }
    if (!dentro) continue
    if (bruto.startsWith("(")) { partes.push(bytesParaTexto(escaparPdf(bruto.slice(1, -1)))); continue }
    if (bruto.startsWith("<")) { partes.push(bytesParaTexto(hexPdf(bruto.slice(1, -1)))); continue }
    // Every positioning operator ends a line. `TJ`/`Tj` do not: they are the text itself.
    if (bruto === "Td" || bruto === "TD" || bruto === "Tm" || bruto === "T*" || bruto === "'" || bruto === '"') {
      partes.push("\n")
    }
  }
  return partes.join("")
}

/** Inflates a stream, tolerating the trailing-garbage case a linearized PDF produces. */
function inflar(bytes: Uint8Array): Uint8Array | null {
  for (const tentar of [
    () => inflateSync(bytes, { finishFlush: zlibConstants.Z_SYNC_FLUSH }),
    () => inflateRawSync(bytes, { finishFlush: zlibConstants.Z_SYNC_FLUSH }),
  ]) {
    try {
      const saida = tentar()
      if (saida.length) return new Uint8Array(saida)
    } catch {
      // Try the next strategy: a raw deflate stream has no zlib header.
    }
  }
  return null
}

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1")

function textoDePdf(bytes: Uint8Array): string {
  const fonte = latin1(bytes)
  const saida: string[] = []
  const marcador = /stream\r?\n/g
  let guarda = 0
  for (const m of fonte.matchAll(marcador)) {
    if (++guarda > 4000) break
    const inicio = (m.index ?? 0) + m[0].length
    const fim = fonte.indexOf("endstream", inicio)
    if (fim < 0) break
    // The dictionary sits between the last `<<` and the keyword; `/Filter` decides.
    const dictInicio = Math.max(0, fonte.lastIndexOf("<<", m.index))
    const dict = fonte.slice(dictInicio, m.index)
    const filtro = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1] ?? ""
    const temFlate = /FlateDecode/.test(filtro) || (!filtro && /FlateDecode/.test(dict))
    const outroFiltro = filtro && !temFlate
    if (outroFiltro) continue
    const corpo = bytes.subarray(inicio, fim)
    const cru = temFlate ? inflar(corpo) : corpo
    if (!cru) continue
    const texto = textoDeConteudo(latin1(cru))
    if (texto.trim()) saida.push(texto)
  }
  return juntarLetrasSoltas(saida.join("\n"))
}

/**
 * Some producers draw one glyph per `Tj`, so the page reads "P a d a r i a". When most tokens
 * are single letters, the spaces between them are removed. A normal text keeps its spaces:
 * the ratio guard is what tells the two apart.
 */
function juntarLetrasSoltas(texto: string): string {
  const tokens = texto.split(/\s+/).filter(Boolean)
  if (tokens.length < 24) return texto
  const soltas = tokens.filter((t) => t.length === 1 && /\p{L}/u.test(t)).length
  if (soltas / tokens.length < 0.45) return texto
  return texto.replace(/(\p{L})\s+(?=\p{L}(?:\s|$))/gu, "$1")
}

// ── ZIP / DOCX ─────────────────────────────────────────────────────────────────────────────

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0

/** Reads the central directory. Bounded: a .docx with 5k entries is not a brand brief. */
function lerZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const arquivos = new Map<string, Uint8Array>()
  if (bytes.length < 22) return arquivos
  let eocd = -1
  const piso = Math.max(0, bytes.length - 65_557)
  for (let i = bytes.length - 22; i >= piso; i--) {
    if (u32(bytes, i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return arquivos
  const total = u16(bytes, eocd + 10)
  let p = u32(bytes, eocd + 16)
  if (!p || p >= bytes.length) return arquivos
  const vistos = Math.min(total, 5000)
  for (let n = 0; n < vistos; n++) {
    if (u32(bytes, p) !== 0x02014b50) break
    const metodo = u16(bytes, p + 10)
    const comprimido = u32(bytes, p + 20)
    const nomeLen = u16(bytes, p + 28)
    const extraLen = u16(bytes, p + 30)
    const comentLen = u16(bytes, p + 32)
    const localOff = u32(bytes, p + 42)
    const nome = new TextDecoder("utf-8").decode(bytes.subarray(p + 46, p + 46 + nomeLen))
    p += 46 + nomeLen + extraLen + comentLen
    if (localOff + 30 > bytes.length || u32(bytes, localOff) !== 0x04034b50) continue
    const lnome = u16(bytes, localOff + 26)
    const lextra = u16(bytes, localOff + 28)
    const inicio = localOff + 30 + lnome + lextra
    if (inicio + comprimido > bytes.length) continue
    const dados = bytes.subarray(inicio, inicio + comprimido)
    if (metodo === 0) {
      arquivos.set(nome, dados)
    } else if (metodo === 8) {
      const cru = inflar(dados)
      if (cru) arquivos.set(nome, cru)
    }
  }
  return arquivos
}

function textoDeDocx(bytes: Uint8Array): string {
  const zip = lerZip(bytes)
  const xml = zip.get("word/document.xml")
  if (!xml) return ""
  return textoDeMarcacao(new TextDecoder("utf-8", { fatal: false }).decode(xml), true)
}

// ── RTF ────────────────────────────────────────────────────────────────────────────────────

function textoDeRtf(fonte: string): string {
  let s = fonte.replace(/\{\\\*[\s\S]*?\}/g, " ")
  s = s.replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
  s = s.replace(/\\u(-?\d+)\??/g, (_, n: string) => {
    const code = Number(n)
    return String.fromCharCode(code < 0 ? code + 65536 : code)
  })
  s = s.replace(/\\(par|line|sect|page)\b/g, "\n").replace(/\\tab\b/g, "\t")
  s = s.replace(/\\[a-zA-Z]+-?\d*\s?/g, " ")
  return s.replace(/[{}]/g, "")
}

// ── normalization ─────────────────────────────────────────────────────────────────────────

/** One shape for every reader: no controls, no runs of blank lines, no trailing spaces. */
export function normalizar(texto: string): string {
  return texto
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export function extrairTexto(nome: string, mime: string | null | undefined, bytes: Uint8Array): Ingestao {
  const formato = formatoDe(nome, mime)
  if (!formato) return { ok: false, motivo: "unsupported", detalhe: nome }
  if (!bytes.length) return { ok: false, motivo: "vazio" }

  let bruto = ""
  if (formato === "pdf") bruto = textoDePdf(bytes)
  else if (formato === "docx") bruto = textoDeDocx(bytes)
  else if (formato === "html") bruto = textoDeMarcacao(decodificar(bytes), false)
  else if (formato === "rtf") bruto = textoDeRtf(decodificar(bytes))
  else bruto = decodificar(bytes)

  const texto = normalizar(bruto).slice(0, LIMITE_CHARS)
  // 40 characters is "page 1" or a stray footer: a document with less is a scan or a cover.
  if (texto.length < 40) {
    return {
      ok: false,
      motivo: formato === "pdf" || formato === "docx" ? "ilegivel" : "vazio",
      detalhe: formato,
    }
  }
  return { ok: true, formato, texto, chars: texto.length }
}
