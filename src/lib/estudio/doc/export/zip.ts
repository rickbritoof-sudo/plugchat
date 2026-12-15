// Minimal ZIP writer: stored entries (method 0) plus a central directory and the end record.
// No compression is the right call here — the entries are already-compressed JPEG/PNG files
// and one HTML sheet, and deflate would need a dependency the project does not carry.

const ASSINATURA_LOCAL = 0x04034b50
const ASSINATURA_CENTRAL = 0x02014b50
const ASSINATURA_FIM = 0x06054b50
// 2026-01-01 00:00:00 in DOS date/time: a fixed stamp keeps the archive byte-identical.
const HORA_DOS = 0
const DATA_DOS = ((2026 - 1980) << 9) | (1 << 5) | 1
const MAX_ARQUIVOS = 2000
const MAX_NOME = 240

const TABELA_CRC = (() => {
  const tabela = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabela[n] = c >>> 0
  }
  return tabela
})()

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

class Escritor {
  private buf: Uint8Array
  private pos = 0

  constructor(inicial = 1024) {
    this.buf = new Uint8Array(Math.max(16, inicial))
  }

  private reservar(n: number) {
    if (this.pos + n <= this.buf.length) return
    let tam = this.buf.length
    while (tam < this.pos + n) tam *= 2
    const novo = new Uint8Array(tam)
    novo.set(this.buf.subarray(0, this.pos))
    this.buf = novo
  }

  u16(v: number) {
    this.reservar(2)
    this.buf[this.pos++] = v & 0xff
    this.buf[this.pos++] = (v >>> 8) & 0xff
  }

  u32(v: number) {
    this.reservar(4)
    this.buf[this.pos++] = v & 0xff
    this.buf[this.pos++] = (v >>> 8) & 0xff
    this.buf[this.pos++] = (v >>> 16) & 0xff
    this.buf[this.pos++] = (v >>> 24) & 0xff
  }

  bytes(dados: Uint8Array) {
    this.reservar(dados.length)
    this.buf.set(dados, this.pos)
    this.pos += dados.length
  }

  get comprimento() {
    return this.pos
  }

  get resultado() {
    return this.buf.slice(0, this.pos)
  }
}

export type ArquivoZip = { nome: string; dados: Uint8Array }

const encoder = new TextEncoder()

function nomeSeguro(nome: string): string {
  const limpo = nome.replace(/\\/g, "/").trim()
  if (!limpo || limpo.length > MAX_NOME) throw new Error("nome de arquivo inválido")
  if (limpo.startsWith("/") || limpo.includes("..") || limpo.split("/").some((p) => !p)) {
    throw new Error("nome de arquivo inválido")
  }
  return limpo
}

/**
 * Packs files into a ZIP. Text must be passed as UTF-8 bytes; the UTF-8 flag (bit 11) tells
 * extractors to decode names that way. Rejects duplicate, absolute or traversal names.
 */
export function criarZip(arquivos: readonly ArquivoZip[]): Uint8Array {
  if (!arquivos.length) throw new Error("zip vazio")
  if (arquivos.length > MAX_ARQUIVOS) throw new Error("arquivos demais no zip")

  const vistos = new Set<string>()
  const entradas = arquivos.map((a) => {
    const nome = nomeSeguro(a.nome)
    if (vistos.has(nome)) throw new Error("nome de arquivo repetido")
    vistos.add(nome)
    if (!(a.dados instanceof Uint8Array)) throw new Error("dados inválidos no zip")
    return { nomeBytes: encoder.encode(nome), dados: a.dados, crc: crc32(a.dados) }
  })

  const out = new Escritor(4096)
  const offsets: number[] = []

  for (const e of entradas) {
    offsets.push(out.comprimento)
    out.u32(ASSINATURA_LOCAL)
    out.u16(20) // versão necessária
    out.u16(0x0800) // flag: nomes em UTF-8
    out.u16(0) // método: store
    out.u16(HORA_DOS)
    out.u16(DATA_DOS)
    out.u32(e.crc)
    out.u32(e.dados.length)
    out.u32(e.dados.length)
    out.u16(e.nomeBytes.length)
    out.u16(0) // extra
    out.bytes(e.nomeBytes)
    out.bytes(e.dados)
  }

  const inicioCentral = out.comprimento
  for (let i = 0; i < entradas.length; i++) {
    const e = entradas[i]
    out.u32(ASSINATURA_CENTRAL)
    out.u16(20) // versão feita por
    out.u16(20) // versão necessária
    out.u16(0x0800)
    out.u16(0)
    out.u16(HORA_DOS)
    out.u16(DATA_DOS)
    out.u32(e.crc)
    out.u32(e.dados.length)
    out.u32(e.dados.length)
    out.u16(e.nomeBytes.length)
    out.u16(0) // extra
    out.u16(0) // comment
    out.u16(0) // disco
    out.u16(0) // atributos internos
    out.u32(0) // atributos externos
    out.u32(offsets[i])
    out.bytes(e.nomeBytes)
  }
  const tamanhoCentral = out.comprimento - inicioCentral

  out.u32(ASSINATURA_FIM)
  out.u16(0)
  out.u16(0)
  out.u16(entradas.length)
  out.u16(entradas.length)
  out.u32(tamanhoCentral)
  out.u32(inicioCentral)
  out.u16(0)
  return out.resultado
}
