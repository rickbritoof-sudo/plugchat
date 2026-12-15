// The plan: one call turns a brief into the whole script of the piece — concept, caption,
// hashtags and one slide per number with a template, a surface and the fields that template
// reads. The parser is the gate: a slide can only use a template the piece can actually fill
// (available requirements, allowed surfaces, present required fields, confirmed numbers and
// testimonials only), and the closing template only sits at the last position.

import type { Formato, Marca } from "@/lib/brand-contract"
import { lerCampos, fundoPermitido } from "@/lib/estudio/doc/campos"
import { templatePorId } from "@/lib/estudio/doc/templates"
import type { Campos, Depoimento, Numero, TemplateDef, TemplateId } from "@/lib/estudio/doc/tipos"
import { catalogoParaPrompt, requisitosDe, templateDisponivel } from "./catalogo"
import { contratoDaMarca } from "./contrato"
import { extrairJson, limpar, normalizarHashtags } from "./comum"
import type { Confirmados, Disponibilidade, PlanoPost, PlanoSlide, RespostaBriefing } from "./tipos"

export type PlanoInput = {
  ideia: string
  slides: number
  disponibilidade: Disponibilidade
  confirmados?: Confirmados
  briefing?: RespostaBriefing[]
  /** How many owner photos are attached to the piece. Zero means the image door draws. */
  fotos?: number
}

export function pedidoPlano(m: Marca, f: Formato, input: PlanoInput): string {
  const n = input.slides
  const numeros = input.confirmados?.numeros ?? []
  const depoimentos = input.confirmados?.depoimentos ?? []
  const briefing = (input.briefing ?? [])
    .filter((b) => b.pergunta.trim() && b.resposta.trim())
    .map((b) => `- ${b.pergunta.trim()}: ${b.resposta.trim()}`)
  const fotos = Math.max(0, Math.round(input.fotos ?? 0))
  const linhas: (string | null)[] = [
    contratoDaMarca(m, f),
    "",
    `Pauta: ${input.ideia}`,
    `Peça: ${n} slide(s) em ${f.ratio}.`,
    briefing.length ? `Respostas do dono:\n${briefing.join("\n")}` : null,
    numeros.length
      ? `Números confirmados (use só estes, sem arredondar): ${numeros.map((x) => (x.legenda ? `${x.valor} (${x.legenda})` : x.valor)).join(" · ")}`
      : "Nenhum número confirmado: não invente números nem estatísticas.",
    depoimentos.length
      ? `Depoimentos confirmados (texto literal): ${depoimentos.map((d) => `"${d.texto}" — ${d.nome}`).join(" · ")}`
      : "Nenhum depoimento confirmado: não use o template de depoimentos.",
    `Fotos do dono anexadas: ${fotos}.`,
    "",
    "Templates disponíveis (escolha um por slide):",
    catalogoParaPrompt(input.disponibilidade),
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"concept":"a ideia em uma frase","caption":"legenda do post","hashtags":["#a","#b"],"slides":[{"number":1,"template":"capa-lista","fundo":"claro","campos":{"rotulo":"...","titulo":"...","destaque":"...","itens":["..."]},"headline":"título curto do slide","body":"1 a 2 frases","cta":"chamada curta ou vazio","cena":"descrição visual sem texto"}]}',
    `Regras: exatamente ${n} slide(s), number de 1 a ${n}; template somente da lista acima; fundo somente entre os fundos do template;`,
    "campos usa apenas os campos que o template declara, respeitando o limite de cada um; campos obrigatórios sempre preenchidos;",
    "headline e body são o texto curto do slide (também usados na legenda e no briefing da imagem);",
    "cena descreve a foto ou ilustração, sem letras, sem logotipo e sem marcas de terceiros (use quando o template tiver mídia);",
    "fim-chamada só pode ser o último slide; nada de dois slides de fim;",
    "número só de números confirmados, depoimento só de depoimentos confirmados, texto literal;",
    "legenda até 2200 caracteres, falando com uma pessoa; no máximo 6 hashtags;",
    "concept e legenda no idioma da peça; nada de emoji decorativo no headline.",
  ]
  return linhas.filter((l): l is string => Boolean(l)).join("\n")
}

export type LerPlanoOpts = {
  slides: number
  disponibilidade: Disponibilidade
  confirmados?: Confirmados
}

const normalizarNumero = (v: string): string => v.toLowerCase().replace(/\s+/g, "")
const normalizarTexto = (v: string): string => v.toLowerCase().replace(/\s+/g, " ").trim()

const vazio = (v: unknown): boolean => {
  if (v === undefined || v === null) return true
  if (typeof v === "string") return v.trim().length === 0
  if (Array.isArray(v)) return v.length === 0
  return false
}

const declarado = (tpl: TemplateDef, nome: keyof Campos): boolean => tpl.campos.some((c) => c.name === nome)

function filtrarConfirmados(campos: Campos, confirmados: Confirmados | undefined): void {
  if (campos.numeros) {
    const permitidos = new Set((confirmados?.numeros ?? []).map((n: Numero) => normalizarNumero(n.valor)))
    const ficam = campos.numeros.filter((n) => permitidos.has(normalizarNumero(n.valor)))
    if (ficam.length) campos.numeros = ficam
    else delete campos.numeros
  }
  if (campos.depoimentos) {
    const permitidos = new Set((confirmados?.depoimentos ?? []).map((d: Depoimento) => normalizarTexto(d.texto)))
    const ficam = campos.depoimentos.filter((d) => permitidos.has(normalizarTexto(d.texto)))
    if (ficam.length) campos.depoimentos = ficam
    else delete campos.depoimentos
  }
}

function temConteudo(campos: Campos): boolean {
  return !(
    vazio(campos.titulo) &&
    vazio(campos.texto) &&
    vazio(campos.itens) &&
    vazio(campos.cards) &&
    vazio(campos.baloes) &&
    vazio(campos.numeros) &&
    vazio(campos.depoimentos) &&
    vazio(campos.marcados) &&
    vazio(campos.adesivo) &&
    vazio(campos.botao)
  )
}

function slideValido(
  bruto: unknown,
  indice: number,
  total: number,
  opts: LerPlanoOpts,
): PlanoSlide | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null
  const s = bruto as Record<string, unknown>
  const templateId = typeof s.template === "string" ? s.template.trim() : ""
  const tpl = templatePorId(templateId)
  if (!tpl) return null
  if (!templateDisponivel(tpl, opts.disponibilidade)) return null
  if (tpl.kind === "fim" && indice !== total - 1) return null

  const campos = lerCampos(s.campos)
  const headline = limpar(s.headline, 140)
  const body = typeof s.body === "string" ? s.body.trim().slice(0, 600) : ""
  const cta = limpar(s.cta, 40)

  if (vazio(campos.titulo) && headline && declarado(tpl, "titulo")) campos.titulo = headline
  if (vazio(campos.texto) && body && declarado(tpl, "texto")) campos.texto = body
  if (vazio(campos.botao) && cta && declarado(tpl, "botao")) campos.botao = cta

  const fundo = fundoPermitido(s.fundo ?? campos.fundo, tpl.fundos)
  campos.fundo = fundo

  filtrarConfirmados(campos, opts.confirmados)

  for (const r of requisitosDe(tpl)) {
    if (r === "imagem" || r === "imagens") continue
    if (!opts.disponibilidade[r]) return null
    if (r === "numeros" && vazio(campos.numeros)) return null
    if (r === "depoimentos" && vazio(campos.depoimentos)) return null
  }
  for (const c of tpl.campos) {
    if (c.obrigatorio && vazio(campos[c.name])) return null
  }
  if (!temConteudo(campos)) return null

  const tituloFinal = headline || (typeof campos.titulo === "string" ? campos.titulo : "") || (typeof campos.adesivo === "string" ? campos.adesivo : "")
  if (!tituloFinal) return null

  const cena = limpar(s.cena, 400)
  return {
    number: indice + 1,
    template: tpl.id as TemplateId,
    fundo,
    campos,
    headline: tituloFinal,
    body,
    ...(cta ? { cta } : {}),
    ...(cena ? { cena } : {}),
  }
}

/**
 * Strict reader for the plan. Returns null when any slide is unusable — the job fails with a
 * readable message instead of painting a half plan. Slide numbers are reassigned from the
 * array position, so the model cannot reorder the piece by numbering.
 */
export function lerPlano(texto: string, opts: LerPlanoOpts): PlanoPost | null {
  const n = Math.max(1, Math.min(10, Math.round(opts.slides)))
  const bruto = extrairJson(texto)
  if (!bruto) return null
  const caption = typeof bruto.caption === "string" ? bruto.caption.trim().slice(0, 2200) : ""
  if (!caption) return null
  const concept = limpar(bruto.concept, 300)
  const hashtags = normalizarHashtags(bruto.hashtags)
  const itens = Array.isArray(bruto.slides) ? bruto.slides : []
  if (itens.length !== n) return null

  const slides: PlanoSlide[] = []
  for (let i = 0; i < itens.length; i++) {
    const lido = slideValido(itens[i], i, itens.length, opts)
    if (!lido) return null
    slides.push(lido)
  }
  return { concept, caption, hashtags, slides }
}
