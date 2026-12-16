// The post document: one HTML slide, its scoped CSS and the size of the stage.
//
// Mirrors the shape the editor works on: `{ markup, css, fonts, width, height }`. `sharedCss`
// carries the base rules every slide in the piece shares, so two slides never duplicate the
// reset or the colour variables, and an export can assemble one HTML file with all of them.

export type Fundo = "claro" | "escuro" | "marca" | "destaque"

export type CardInfo = { icone?: string; titulo: string; sub?: string }
export type Balao = { de: "pessoa" | "marca"; texto: string }
export type Depoimento = { nome: string; texto: string }
export type Numero = { valor: string; legenda?: string }

/** Fields shared by the fifteen templates. Each template declares which it uses and what is required. */
export type Campos = {
  fundo?: Fundo
  /** One photo or screen for the templates that take a single media slot. */
  imagem?: string
  /** Up to six photos for the grid and the fan. */
  imagens?: string[]
  /** Brand logo URL; the closing template falls back to the brand name when absent. */
  logo?: string
  rotulo?: string
  titulo?: string
  /** Exact excerpt of the title that gets the highlight; unknown excerpt leaves it plain. */
  destaque?: string
  texto?: string | string[]
  botao?: string
  adesivo?: string
  anotacao?: string
  icone?: string
  itens?: string[]
  cards?: CardInfo[]
  baloes?: Balao[]
  depoimentos?: Depoimento[]
  numeros?: Numero[]
  /** Days of the month marked on the calendar cover (1..30). */
  marcados?: number[]
}

export type TemplateKind = "capa" | "miolo" | "fim"

export type TemplateId =
  | "capa-lista"
  | "capa-fichas"
  | "capa-celular"
  | "capa-dialogo"
  | "capa-calendario"
  | "capa-portfolio"
  | "capa-selos"
  | "miolo-recurso"
  | "miolo-passo"
  | "miolo-grade"
  | "miolo-depoimentos"
  | "miolo-numero"
  | "miolo-noticia"
  | "miolo-texto"
  | "fim-chamada"

export type MidiaKind = "foto" | "print" | "produto" | "foto-tela" | "video" | "logotipo"

export type TemplateAtivo = {
  kinds: MidiaKind[]
  min: number
  max: number
  hint: string
}

export type TemplateCampo = {
  name: keyof Campos
  hint: string
  obrigatorio?: boolean
}

export type Requisito = "imagem" | "imagens" | "depoimentos" | "numeros"

export type RenderCtx = {
  width: number
  height: number
  tema: import("./tema").Tema
  marca: { nome: string; logoUrl?: string | null }
}

export type TemplateDef = {
  id: TemplateId
  kind: TemplateKind
  nome: string
  quando: string
  fundos: readonly Fundo[]
  campos: readonly TemplateCampo[]
  ativos: readonly TemplateAtivo[]
  requisitos: readonly Requisito[]
  render(campos: Campos, ctx: RenderCtx): { markup: string; css: string } | null
}

/**
 * The document of one slide. `sharedCss` is the base every slide shares; `css` is this
 * slide's scoped rules (including its width and height). `campos` is kept so the resize and
 * the template picker can re-render without parsing the markup back.
 */
export type DocSlide = {
  id: TemplateId
  markup: string
  css: string
  sharedCss: string
  fonts: string[]
  width: number
  height: number
  fundo: Fundo
  campos: Campos
  /** Everything needed to re-render the same slide at another size or with another template. */
  tema: import("./tema").Tema
  marca: { nome: string; logoUrl?: string | null }
}

export type CamadaTipo = "texto" | "imagem" | "circulo" | "retangulo"

export type CamadaFonte = "texto" | "titulo" | "manuscrita"
export type CamadaAlinhamento = "left" | "center" | "right"
export type CamadaAjuste = "cover" | "contain"

/** One free-form element drawn over the template base. Coordinates are in slide pixels. */
export type Camada = {
  id: string
  tipo: CamadaTipo
  x: number
  y: number
  w: number
  h: number
  rotacao: number
  opacidade: number
  /** Text colour for text layers and fill for shapes. */
  cor: string
  /** Optional box background for text layers. */
  fundo?: string
  texto?: string
  fonte?: CamadaFonte
  tamanho?: number
  peso?: number
  alinhamento?: CamadaAlinhamento
  src?: string
  ajuste?: CamadaAjuste
  raio?: number
}

/** What the editor exports and the server stores per slide. */
export type DocSlideJson = {
  markup: string
  css: string
  fonts: string[]
  width: number
  height: number
  sharedCss?: string
  id?: TemplateId
  fundo?: Fundo
  campos?: Campos
  /** Editable layers composited over the template base. */
  camadas?: Camada[]
  /** Custom flat background colour; overrides the preset class paint. */
  fundoCor?: string
  /** Custom background photo route; drawn behind the template content. */
  fundoImagem?: string
}

export const FUNDOS: readonly Fundo[] = ["claro", "escuro", "marca", "destaque"]

export const FONTES_DOC = ["Inter", "Plus Jakarta Sans"] as const
