// The second pass of the brand: what the documents did not say, the text door reads between
// the lines of what they did.
//
// It is deliberately the *second* pass. The deterministic reader in `lib/estudio/derivar.ts`
// already filled everything the corpus spells out; this call only sees the gaps, and every
// answer it gives lands with `fonte: 'ia'` so the dialog can mark it. If the door fails, is
// slow, or answers outside the shape, the caller keeps the deterministic kit untouched — the
// feature degrades to "less filled", never to "wrong".

import { portas } from "./portas"

const PRAZO_MS = 45_000
/** The tail of a long brief is a price list; the identity is in the head. */
const CORPUS_PROMPT = 14_000

export type CamposIA = Record<string, string>

const PERGUNTADOS = [
  "description", "products", "idealCustomer", "painPoints", "desires", "objections",
  "uniqueValue", "personality", "tone", "visualStyle", "visualDescription",
] as const

type Entrada = {
  nome: string
  idioma: string
  setor: string | null
  /** Field -> current value. Only the empty ones are asked for. */
  atuais: Partial<Record<string, string | number>>
  /** The documents, already extracted. */
  corpus: { nome: string; texto: string }[]
}

const ROTULO: Record<string, string> = {
  description: "descrição do negócio, um parágrafo",
  products: "produtos ou serviços, em lista separada por vírgula",
  idealCustomer: "público, em uma frase",
  painPoints: "dor do cliente, em uma frase",
  desires: "desejo do cliente, em uma frase",
  objections: "objeção comum, em uma frase",
  uniqueValue: "o que só este negócio faz, em uma frase",
  personality: "personalidade da marca, em uma frase",
  tone: "tom de voz, em até cinco palavras",
  visualStyle: "estilo visual, em até cinco palavras",
  visualDescription: "descrição visual, uma frase com luz e cenário",
}

function pedido(e: Entrada, faltando: string[]): string {
  const corpus = e.corpus
    .map((c) => `--- ${c.nome} ---\n${c.texto.slice(0, CORPUS_PROMPT)}`)
    .join("\n\n")

  return [
    "Você lê o material de um cliente e completa a ficha de marca que ficou incompleta.",
    `Marca: ${e.nome || "(sem nome)"}`,
    e.setor ? `Setor reconhecido: ${e.setor}` : null,
    `Idioma das respostas: ${e.idioma}`,
    "",
    "O que falta preencher:",
    ...faltando.map((c) => `- ${c}: ${ROTULO[c]}`),
    "",
    "Material entregue pelo cliente:",
    corpus,
    "",
    "Regras, todas obrigatórias:",
    "1. Use só o que o material sustenta. Se um campo não estiver no material nem for dedutível dele, responda string vazia.",
    "2. Não invente preço, prazo, endereço, prêmio, número de clientes ou tempo de mercado.",
    "3. Escreva como o dono do negócio escreveria, não como uma agência.",
    "4. Sem emoji, sem hashtag, sem markdown.",
    "5. Responda em JSON estrito, sem cerca de código, só com as chaves pedidas:",
    `{${faltando.map((c) => `"${c}":"..."`).join(", ")}}`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n")
}

/** Reads the JSON out of the answer, tolerating a fence the model added on its own. */
function lerJson(texto: string): Record<string, unknown> | null {
  const inicio = texto.indexOf("{")
  const fim = texto.lastIndexOf("}")
  if (inicio < 0 || fim <= inicio) return null
  try {
    const bruto: unknown = JSON.parse(texto.slice(inicio, fim + 1))
    return bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const CEILING: Record<string, number> = {
  description: 1200, products: 600, idealCustomer: 600, painPoints: 600, desires: 600,
  objections: 600, uniqueValue: 600, personality: 600, tone: 200, visualStyle: 200,
  visualDescription: 600,
}

export type ResultadoIA = { campos: CamposIA; pedidos: string[] }

/**
 * Asks the door for the empty fields. Never throws: a brand that cannot reach the door is a
 * brand that keeps what the documents gave it.
 */
export async function completarComIA(e: Entrada): Promise<ResultadoIA | null> {
  const faltando = PERGUNTADOS.filter((c) => {
    const atual = e.atuais[c]
    return atual === undefined || atual === null || String(atual).trim() === ""
  })
  if (!faltando.length || !e.corpus.length) return null

  let resposta: string
  try {
    resposta = await Promise.race([
      portas().texto(pedido(e, faltando)),
      new Promise<string>((_, falha) => setTimeout(() => falha(new Error("prazo")), PRAZO_MS)),
    ])
  } catch {
    return null
  }

  const lido = lerJson(resposta)
  if (!lido) return null

  const campos: CamposIA = {}
  for (const chave of faltando) {
    const bruto = lido[chave]
    if (typeof bruto !== "string") continue
    const limpo = bruto
      .replace(/\s+/g, " ")
      .replace(/^["'“”]+|["'“”]+$/g, "")
      .trim()
      .slice(0, CEILING[chave] ?? 600)
    if (limpo.length < 3) continue
    campos[chave] = limpo
  }
  return Object.keys(campos).length ? { campos, pedidos: faltando } : null
}
