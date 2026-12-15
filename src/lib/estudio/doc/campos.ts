// Coerce whatever the model or the editor sent into the field set the templates read.
// Every limit is applied here once, so a template can trust the shapes and never loops over an
// unbounded array.

import { FUNDOS, type Balao, type Campos, type CardInfo, type Depoimento, type Fundo, type Numero } from "./tipos"
import { urlPermitida } from "./sanitizar"

const limpar = (v: unknown, max: number): string => {
  if (typeof v !== "string") return ""
  return v.replace(/\s+/g, " ").trim().slice(0, max)
}

const limparUrl = (v: unknown): string => {
  if (typeof v !== "string") return ""
  const s = v.trim()
  if (!s) return ""
  if (s.startsWith("data:")) return s.length <= 16_000_000 ? s : ""
  return s.length <= 600 ? s : ""
}

const listaTextos = (v: unknown, maxItens: number, maxChars: number): string[] | undefined => {
  if (!Array.isArray(v)) return undefined
  const saida = v
    .map((x) => (typeof x === "string" ? limpar(x, maxChars) : ""))
    .filter(Boolean)
    .slice(0, maxItens)
  return saida.length ? saida : undefined
}

function lerCards(v: unknown): CardInfo[] | undefined {
  if (!Array.isArray(v)) return undefined
  const saida: CardInfo[] = []
  for (const item of v.slice(0, 6)) {
    if (!item || typeof item !== "object") continue
    const c = item as Record<string, unknown>
    const titulo = limpar(c.titulo, 60)
    if (!titulo) continue
    const icone = limpar(c.icone, 24)
    const sub = limpar(c.sub, 60)
    saida.push({ titulo, ...(icone ? { icone } : {}), ...(sub ? { sub } : {}) })
  }
  return saida.length ? saida : undefined
}

function lerBaloes(v: unknown): Balao[] | undefined {
  if (!Array.isArray(v)) return undefined
  const saida: Balao[] = []
  for (const item of v.slice(0, 6)) {
    if (!item || typeof item !== "object") continue
    const b = item as Record<string, unknown>
    const texto = limpar(b.texto, 160)
    if (!texto) continue
    saida.push({ de: b.de === "marca" ? "marca" : "pessoa", texto })
  }
  return saida.length ? saida : undefined
}

function lerDepoimentos(v: unknown): Depoimento[] | undefined {
  if (!Array.isArray(v)) return undefined
  const saida: Depoimento[] = []
  for (const item of v.slice(0, 4)) {
    if (!item || typeof item !== "object") continue
    const d = item as Record<string, unknown>
    const texto = limpar(d.texto, 280)
    if (!texto) continue
    saida.push({ nome: limpar(d.nome, 60), texto })
  }
  return saida.length ? saida : undefined
}

function lerNumeros(v: unknown): Numero[] | undefined {
  if (!Array.isArray(v)) return undefined
  const saida: Numero[] = []
  for (const item of v.slice(0, 2)) {
    if (!item || typeof item !== "object") continue
    const n = item as Record<string, unknown>
    const valor = limpar(n.valor, 24)
    if (!valor) continue
    const legenda = limpar(n.legenda, 60)
    saida.push({ valor, ...(legenda ? { legenda } : {}) })
  }
  return saida.length ? saida : undefined
}

function lerMarcados(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const vistos = new Set<number>()
  for (const x of v) {
    const n = Math.round(Number(x))
    if (Number.isFinite(n) && n >= 1 && n <= 31) vistos.add(n)
    if (vistos.size >= 14) break
  }
  const saida = [...vistos].sort((a, b) => a - b)
  return saida.length ? saida : undefined
}

export function fundoPermitido(v: unknown, permitidos: readonly Fundo[]): Fundo {
  return typeof v === "string" && (permitidos as readonly string[]).includes(v)
    ? (v as Fundo)
    : permitidos[0] ?? "claro"
}

export function lerCampos(bruto: unknown): Campos {
  let obj: unknown = bruto
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj)
    } catch {
      return {}
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {}
  const b = obj as Record<string, unknown>

  const imagem = limparUrl(b.imagem)
  const imagensBrutas = Array.isArray(b.imagens) ? b.imagens.map(limparUrl).filter(Boolean).slice(0, 6) : []
  const imagens = imagensBrutas.length ? imagensBrutas : undefined
  const logo = limparUrl(b.logo)
  const fundo = typeof b.fundo === "string" && (FUNDOS as readonly string[]).includes(b.fundo) ? (b.fundo as Fundo) : undefined
  const rotulo = limpar(b.rotulo, 48)
  const titulo = limpar(b.titulo, 140)
  const destaque = limpar(b.destaque, 80)
  const botao = limpar(b.botao, 40)
  const adesivo = limpar(b.adesivo, 40)
  const anotacao = limpar(b.anotacao, 60)
  const icone = limpar(b.icone, 24)
  const itens = listaTextos(b.itens, 8, 60)
  const cards = lerCards(b.cards)
  const baloes = lerBaloes(b.baloes)
  const depoimentos = lerDepoimentos(b.depoimentos)
  const numeros = lerNumeros(b.numeros)
  const marcados = lerMarcados(b.marcados)

  let texto: string | string[] | undefined
  if (typeof b.texto === "string") {
    const t = b.texto.replace(/\r\n/g, "\n").trim().slice(0, 1800)
    if (t) texto = t
  } else if (Array.isArray(b.texto)) {
    const partes = b.texto
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.replace(/\r\n/g, "\n").trim().slice(0, 600))
      .filter(Boolean)
      .slice(0, 4)
    if (partes.length) texto = partes
  }

  return {
    ...(fundo ? { fundo } : {}),
    ...(imagem && urlPermitida(imagem) ? { imagem } : {}),
    ...(imagens ? { imagens: imagens.filter(urlPermitida) } : {}),
    ...(logo && urlPermitida(logo) ? { logo } : {}),
    ...(rotulo ? { rotulo } : {}),
    ...(titulo ? { titulo } : {}),
    ...(destaque ? { destaque } : {}),
    ...(texto ? { texto } : {}),
    ...(botao ? { botao } : {}),
    ...(adesivo ? { adesivo } : {}),
    ...(anotacao ? { anotacao } : {}),
    ...(icone ? { icone } : {}),
    ...(itens ? { itens } : {}),
    ...(cards ? { cards } : {}),
    ...(baloes ? { baloes } : {}),
    ...(depoimentos ? { depoimentos } : {}),
    ...(numeros ? { numeros } : {}),
    ...(marcados ? { marcados } : {}),
  }
}

/** All validated media of a slide, single slot first, de-duplicated. */
export function midiasDe(campos: Campos): string[] {
  const todas: string[] = []
  for (const u of [campos.imagem, ...(campos.imagens ?? [])]) {
    if (u && urlPermitida(u) && !todas.includes(u)) todas.push(u)
    if (todas.length >= 6) break
  }
  return todas
}
