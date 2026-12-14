// The assistant behind the idea field: three questions in, one sentence out. It never calls a
// model — the sentence it builds is the same `ideia` the owner could have typed by hand, so the
// screen works with the generation door closed and costs nothing.

export const OBJETIVOS = ["vender", "novidade", "lembrar", "ensinar"] as const
export type Objetivo = (typeof OBJETIVOS)[number]

export const TONS = ["marca", "direto", "caloroso"] as const
export type Tom = (typeof TONS)[number]

export type Respostas = {
  objetivo: Objetivo | ""
  assunto: string
  oferta: string
  tom: Tom | ""
}

export const RESPOSTAS_VAZIAS: Respostas = { objetivo: "", assunto: "", oferta: "", tom: "" }

/** The sentence fragments in the page's language. "Do jeito da marca" contributes nothing. */
export type Frases = {
  objetivo: Record<Objetivo, string>
  tom: Record<Tom, string>
  vazio: string
}

/** One clean line, with a full stop only where the fragment does not already end in punctuation. */
const frase = (texto: string): string => {
  const limpo = texto.replace(/\s+/g, " ").trim()
  if (!limpo) return ""
  return /[.!?:]$/.test(limpo) ? limpo : `${limpo}.`
}

/** The idea the piece receives: the question answers, in the order they were asked. */
export function ideiaDoAssistente(respostas: Respostas, frases: Frases): string {
  const assunto = respostas.assunto.replace(/\s+/g, " ").trim().slice(0, 140)
  const oferta = respostas.oferta.replace(/\s+/g, " ").trim().slice(0, 100)
  const objetivo = respostas.objetivo ? frases.objetivo[respostas.objetivo] : ""
  const tom = respostas.tom ? frases.tom[respostas.tom] : ""

  const partes: string[] = []
  // The goal phrase ends in a colon by design ("Post para vender:"), so the subject belongs to
  // the same sentence; the rest are sentences of their own.
  if (objetivo) partes.push(frase(`${objetivo} ${assunto}`))
  else if (assunto) partes.push(frase(assunto))
  if (oferta) partes.push(frase(oferta))
  if (tom) partes.push(frase(tom))

  const texto = partes.filter(Boolean).join(" ").replace(/\s+/g, " ").trim()
  // The job column stores at most 240 characters; the assistant must not promise more.
  return (texto || frases.vazio).slice(0, 240)
}

/** A goal, a subject and a tone: without any of the three the assistant has nothing to say. */
export function podeSeguir(respostas: Respostas): boolean {
  return respostas.objetivo !== "" && respostas.assunto.trim().length >= 3 && respostas.tom !== ""
}
