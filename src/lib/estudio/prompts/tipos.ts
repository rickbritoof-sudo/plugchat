// The shapes the prompts return and the server parses. They live in one file so the parser,
// the server and the editor screens read the same contract.

import type { Campos, Depoimento, Fundo, Numero, TemplateId } from "@/lib/estudio/doc/tipos"

export type Disponibilidade = {
  /** One image slot can be filled: an owner photo or one image-door call. */
  imagem: boolean
  /** Four-to-six image slots can be filled: only when the owner handed over enough photos. */
  imagens: boolean
  /** Only confirmed numbers may appear in a piece. */
  numeros: boolean
  /** Only confirmed testimonials may appear in a piece. */
  depoimentos: boolean
}

export type Confirmados = {
  numeros?: Numero[]
  depoimentos?: Depoimento[]
}

export type PerguntaCriacao = {
  id: string
  pergunta: string
  dica?: string
}

export type RespostaBriefing = {
  pergunta: string
  resposta: string
}

export type PlanoSlide = {
  /** 1-based position in the piece. */
  number: number
  template: TemplateId
  fundo: Fundo
  campos: Campos
  headline: string
  body: string
  cta?: string
  /** Visual brief for the image door, with no rendered text. */
  cena?: string
}

export type PlanoPost = {
  concept: string
  caption: string
  hashtags: string[]
  slides: PlanoSlide[]
}

export type RespostaRevisao = {
  ok: boolean
  warnings: string[]
  html?: string
  css?: string
}

export type RespostaEdicao = {
  html: string
  css: string
  resposta: string
}

export type RespostaLegenda = {
  caption: string
  hashtags: string[]
}

export type RespostaRefino = {
  prompt: string
}
