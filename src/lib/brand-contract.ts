// The brand as a reusable prompt prefix. Built on the server, never sent by the browser:
// a client that could type the contract could also type "ignore the brand above".
//
// The reference product keeps 53 columns on `brands`; these are the 22 that change the
// result — the rest was catalogue, analytics and billing. The row is snake_case because it
// comes straight from `brand_kits` (migration 0048); `marcaView` parses the jsonb once, so
// the copy and art requests receive numbers and arrays, not strings that need reading.

export type BrandKitRow = {
  id: string
  name: string
  description: string | null
  website: string | null
  instagram_handle: string | null
  language: string
  objective: string
  unique_value: string | null
  products: string | null
  ideal_customer: string | null
  pain_points: string | null
  desires: string | null
  objections: string | null
  personality: string | null
  tone: string | null
  formality: number
  words_use: string | null
  words_avoid: string | null
  colors: unknown
  visual_style: string | null
  visual_description: string | null
  reference_images: unknown
  safe_zones: unknown
  design_directives: unknown
  sector: string | null
  logo_id: string | null
  locations: unknown
}

export type Cores = { primary: string; secondary: string; accent: string }
/** One counter, one clinic, one studio: the label is "Centro" and the address is the rest. */
export type Local = { label: string; address: string }
export type Zona = { top: number; bottom: number; left: number; right: number }
export type Formato = {
  id: string
  width: number
  height: number
  ratio: string
  zone: "feed" | "square" | "wide" | "print" | "story"
  /**
   * Where the file goes. A print piece is downloaded; a thread is text; a photo is a photo —
   * it has no headline to draw and no draft to become, so the composer never sees it. A story
   * is its own destination: it is drawn at 9:16, which the feed publisher refuses, and it is
   * kept out of the feed pipeline until the story publisher exists.
   */
  destino: "feed" | "story" | "impresso" | "texto" | "foto"
}

export const CORES_PADRAO: Cores = { primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" }

/**
 * The only formats the publisher accepts, plus the three print sizes and the post editor's
 * extra canvases. Instagram refuses anything with width/height outside 0.8–1.91 (see
 * `src/lib/post-upload-inspect.ts`), so a story at 9:16 is marked `destino: "story"` and
 * never enters the feed publisher — it is drawn, downloaded and kept apart until the story
 * publisher exists.
 *
 * Print sizes are 300 dpi and never go through `inspectUpload`: a poster is a download, not
 * a post. `destino` is the field that keeps the two paths apart, so a new card cannot
 * promise a publishable format that the publisher would reject.
 */
export const FORMATOS: Record<string, Formato> = {
  "feed-4x5": { id: "feed-4x5", width: 1080, height: 1350, ratio: "4:5", zone: "feed", destino: "feed" },
  "feed-1x1": { id: "feed-1x1", width: 1080, height: 1080, ratio: "1:1", zone: "square", destino: "feed" },
  "feed-191x100": { id: "feed-191x100", width: 1080, height: 566, ratio: "1.91:1", zone: "wide", destino: "feed" },
  // 16:9 post for X/LinkedIn: 1.778 stays inside the feed publisher's 0.8–1.91 range.
  "post-landscape": { id: "post-landscape", width: 1200, height: 675, ratio: "16:9", zone: "wide", destino: "feed" },
  // The link-preview banner: 1125×600 is 1.875, accepted as a wide feed piece too.
  "whatsapp-banner": { id: "whatsapp-banner", width: 1125, height: 600, ratio: "1.91:1", zone: "wide", destino: "feed" },
  // 9:16 story canvases. The single and the sequence share a size; the id keeps the flow apart.
  "stories-unico": { id: "stories-unico", width: 1080, height: 1920, ratio: "9:16", zone: "story", destino: "story" },
  "stories-carrossel": { id: "stories-carrossel", width: 1080, height: 1920, ratio: "9:16", zone: "story", destino: "story" },
  // 297 × 420 mm, the poster size a home printer scales down without cropping.
  "print-a3": { id: "print-a3", width: 3508, height: 4961, ratio: "297:420", zone: "print", destino: "impresso" },
  // 148 × 210 mm, the handbill that fits a pocket.
  "print-a5": { id: "print-a5", width: 1748, height: 2480, ratio: "148:210", zone: "print", destino: "impresso" },
  // 297 × 210 mm, the offers insert: a landscape sheet.
  "print-a4p": { id: "print-a4p", width: 3508, height: 2480, ratio: "297:210", zone: "print", destino: "impresso" },
  // A thread is not a canvas. The size is the text card the studio draws in CSS; the job
  // never asks for art and the composer is never called with this format.
  "text-fio": { id: "text-fio", width: 1080, height: 1350, ratio: "texto", zone: "feed", destino: "texto" },
  // A photo is the product of the piece, not a canvas for text: the scene is generated and
  // the flow ends with a download, like print. Same 4:5 as the feed post it may become.
  "foto-4x5": { id: "foto-4x5", width: 1080, height: 1350, ratio: "4:5", zone: "feed", destino: "foto" },
}

/** A print piece is downloaded; a feed piece is published. One predicate, used everywhere. */
export const publicavel = (f: Formato): boolean => f.destino === "feed"

/**
 * One idea, three widths. A campaign is not a format: it is the same pauta answered for the
 * three feed shapes the publisher accepts, one job each. 1.91:1 goes last because it is the
 * one that drops to a single slide.
 */
export const CAMPANHA = ["feed-4x5", "feed-1x1", "feed-191x100"] as const

/** How many pieces a campaign spends. The screen says this before the click, not after. */
export const CAMPANHA_PECAS = CAMPANHA.length

/** The composer draws text over a photo. A thread and a photo piece have neither. */
export const componivel = (f: Formato): boolean => f.destino === "feed" || f.destino === "impresso"

/**
 * A format holds several slides only when the publisher or the editor canvas has a place for
 * the next one. Print, photo and the wide single-sheet formats hold one; threads need many;
 * stories accept the sequence; feed and square accept a carousel.
 */
export const aceitaVariosSlides = (f: Formato): boolean =>
  f.destino === "texto" || ((f.destino === "feed" || f.destino === "story") && f.ratio !== "1.91:1" && f.ratio !== "16:9")

/** One sheet by definition: a second slide would have nowhere to go. */
export const umaPeca = (f: Formato): boolean =>
  (!aceitaVariosSlides(f) && f.destino !== "texto") || f.id === "stories-unico"

/** A thread has no photo. The art door must never be asked for one. */
export const geraImagem = (f: Formato): boolean => f.destino !== "texto"

/** Kept apart from the type so a stale id from an old draft fails at the edge, not later. */
export function formatoPorId(id: string): Formato | null {
  return Object.hasOwn(FORMATOS, id) ? FORMATOS[id] : null
}

/** The view the rest of the app uses: jsonb already parsed, defaults already applied. */
export type Marca = {
  id: string
  name: string
  description: string | null
  website: string | null
  instagram_handle: string | null
  language: string
  objective: "engage" | "sell"
  unique_value: string | null
  products: string | null
  ideal_customer: string | null
  pain_points: string | null
  desires: string | null
  objections: string | null
  personality: string | null
  tone: string | null
  formality: number
  words_use: string | null
  words_avoid: string | null
  colors: Cores
  visual_style: string | null
  visual_description: string | null
  safe_zones: Partial<Record<Formato["zone"], Partial<Zona>>>
  design_directives: string[]
  sector: string | null
  /** The logo file, served by `/api/estudio/logo/<id>`. Null while the kit has none. */
  logo_id: string | null
  locations: Local[]
}

function objeto(valor: unknown): Record<string, unknown> {
  if (!valor) return {}
  if (typeof valor === "string") {
    try {
      const lido: unknown = JSON.parse(valor)
      return lido && typeof lido === "object" && !Array.isArray(lido) ? (lido as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {}
}

function lista(valor: unknown): string[] {
  const bruto = typeof valor === "string" ? (() => { try { return JSON.parse(valor) as unknown } catch { return null } })() : valor
  return Array.isArray(bruto) ? bruto.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : []
}

/** Hex only. A brand colour is used to paint; a `url(...)` or an injection is not a colour. */
function cor(valor: unknown, padrao: string): string {
  return typeof valor === "string" && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao
}

/** Addresses are typed, then read: a malformed entry is dropped, never rendered as [object]. */
function locais(valor: unknown): Local[] {
  const bruto = typeof valor === "string"
    ? (() => { try { return JSON.parse(valor) as unknown } catch { return [] } })()
    : valor
  if (!Array.isArray(bruto)) return []
  const saida: Local[] = []
  for (const item of bruto.slice(0, 8)) {
    if (!item || typeof item !== "object") continue
    const l = item as Record<string, unknown>
    const address = typeof l.address === "string" ? l.address.trim().slice(0, 240) : ""
    if (!address) continue
    const label = typeof l.label === "string" ? l.label.trim().slice(0, 60) : ""
    saida.push({ label, address })
  }
  return saida
}

export function marcaView(r: BrandKitRow): Marca {
  const cores = objeto(r.colors)
  const zonas = objeto(r.safe_zones)
  const zonasLidas: Marca["safe_zones"] = {}
  for (const chave of ["feed", "square", "wide", "story"] as const) {
    const z = objeto(zonas[chave])
    if (Object.keys(z).length) {
      zonasLidas[chave] = {
        top: Number(z.top), bottom: Number(z.bottom), left: Number(z.left), right: Number(z.right),
      }
    }
  }
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    website: r.website,
    instagram_handle: r.instagram_handle,
    language: r.language || "pt",
    objective: r.objective === "sell" ? "sell" : "engage",
    unique_value: r.unique_value,
    products: r.products,
    ideal_customer: r.ideal_customer,
    pain_points: r.pain_points,
    desires: r.desires,
    objections: r.objections,
    personality: r.personality,
    tone: r.tone,
    formality: Math.min(5, Math.max(1, Math.round(Number(r.formality) || 3))),
    words_use: r.words_use,
    words_avoid: r.words_avoid,
    colors: {
      primary: cor(cores.primary, CORES_PADRAO.primary),
      secondary: cor(cores.secondary, CORES_PADRAO.secondary),
      accent: cor(cores.accent, CORES_PADRAO.accent),
    },
    visual_style: r.visual_style,
    visual_description: r.visual_description,
    safe_zones: zonasLidas,
    design_directives: lista(r.design_directives).slice(0, 8),
    sector: r.sector,
    logo_id: r.logo_id ?? null,
    locations: locais(r.locations),
  }
}

// Per-format fallback. The bottom is looser on feed because the caption overlay and the
// phone's own chrome eat the last rows; a logo placed at 2% from the bottom is a logo cut.
const ZONA_PADRAO: Record<Formato["zone"], Zona> = {
  feed: { top: 6, bottom: 12, left: 6, right: 6 },
  square: { top: 6, bottom: 6, left: 6, right: 6 },
  wide: { top: 6, bottom: 6, left: 4, right: 4 },
  // Print gets a wider margin: a trimming error eats the outer millimetre, and a home
  // printer has its own non-printable edge.
  print: { top: 8, bottom: 8, left: 8, right: 8 },
  // Stories carry the app chrome on top and the reply bar on the bottom; the drawable middle
  // is narrower than the feed's.
  story: { top: 14, bottom: 20, left: 6, right: 6 },
}

export function zonaDa(m: Marca, f: Formato): Zona {
  const padrao = ZONA_PADRAO[f.zone]
  const propria = m.safe_zones[f.zone] ?? {}
  const usar = (v: number | undefined, p: number) => (Number.isFinite(v) ? Math.min(35, Math.max(0, Math.round(v as number))) : p)
  return {
    top: usar(propria.top, padrao.top),
    bottom: usar(propria.bottom, padrao.bottom),
    left: usar(propria.left, padrao.left),
    right: usar(propria.right, padrao.right),
  }
}

/**
 * The brand DNA, without format or safe zone. Shared by the copy request, the art request and
 * the thread request: a thread has no canvas, but it still has to sound like the client.
 */
function dnaDaMarca(m: Marca): (string | null)[] {
  return [
    `Marca: ${m.name}${m.description ? ` — ${m.description}` : ""}`,
    m.sector ? `Setor: ${m.sector}` : null,
    m.ideal_customer ? `Público: ${m.ideal_customer}` : null,
    m.unique_value ? `Diferencial: ${m.unique_value}` : null,
    m.products ? `Produtos: ${m.products}` : null,
    m.pain_points ? `Dor do cliente: ${m.pain_points}` : null,
    m.objections ? `Objeção comum: ${m.objections}` : null,
    // The address is a fact the copy may cite ("passa aqui na rua X"). It is a labelled list:
    // a business with two counters has two, and the model must not merge them.
    m.locations.length
      ? `Endereços: ${m.locations.map((l) => (l.label ? `${l.label}: ${l.address}` : l.address)).join(" · ")}`
      : null,
    `Voz: ${m.tone ?? "direta"}, formalidade ${m.formality} de 5`,
    m.personality ? `Personalidade: ${m.personality}` : null,
    m.words_use ? `Usar: ${m.words_use}` : null,
    m.words_avoid ? `Evitar: ${m.words_avoid}` : null,
    `Cores: ${m.colors.primary} / ${m.colors.secondary} / ${m.colors.accent}`,
    m.visual_style ? `Estilo: ${m.visual_style}${m.visual_description ? ` — ${m.visual_description}` : ""}` : null,
  ]
}

/** The closing lines every request carries. */
function fecho(m: Marca): (string | null)[] {
  return [
    `Objetivo: ${m.objective === "sell" ? "vender" : "engajar"}`,
    `Idioma da peça: ${m.language}`,
    m.design_directives.length ? `Diretrizes: ${m.design_directives.join(" · ")}` : null,
  ]
}

/**
 * The prefix. The same block goes to the copy model and to the art model: if one asked for
 * "playful" and the other for "serious", two brands would come out of one kit.
 *
 * The labels stay in Portuguese because that is the shape the reference product proved;
 * the language of the piece is a field of its own, and the model follows it.
 */
export function contratoMarca(m: Marca, f: Formato, opcoes: { slide?: number; total?: number } = {}): string {
  const z = zonaDa(m, f)
  const linhas: (string | null)[] = [
    ...dnaDaMarca(m),
    `Zona segura: topo ${z.top}% · base ${z.bottom}% · laterais ${z.left}%`,
    `Formato: ${f.width}×${f.height} (${f.ratio})`,
    ...fecho(m),
    opcoes.slide ? `Slide ${opcoes.slide} de ${opcoes.total ?? opcoes.slide}: mantenha paleta, tipografia e luz dos outros.` : null,
    "Sem texto renderizado na imagem: o texto é desenhado por nós, em camada.",
  ]
  return linhas.filter((l): l is string => Boolean(l)).join("\n")
}

/**
 * `image` and `direction` are the slide's own photo brief: what the shot shows and how it is
 * framed. The art door asks once per slide now, so the model that writes the text also says
 * what belongs behind it. Both are optional: a slide without them uses the job's idea.
 */
export type CopySlide = {
  headline: string
  body: string
  cta?: string
  image?: string
  direction?: string
}
export type Copy = { headline: string; slides: CopySlide[]; caption: string; hashtags: string[] }

/** Ceilings for the per-slide photo brief, read by `lerCopy` and by the art request. */
export const SLIDE_IMAGE_MAX = 300
export const SLIDE_DIRECTION_MAX = 200

/**
 * The copy request. Strict JSON: an answer outside the shape is a failed job, not a guess.
 * Limits mirror the publisher (`CAPTION_MAX`, `HASHTAGS_MAX` in posts-write), so the model
 * is told the ceiling instead of being truncated after the fact.
 */
export function pedidoCopy(m: Marca, f: Formato, ideia: string, slides: number): string {
  return [
    contratoMarca(m, f),
    "",
    `Pauta: ${ideia}`,
    `Peças: ${slides} slide(s) em ${f.ratio}.`,
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"headline":"título curto","slides":[{"headline":"título do slide","body":"1 a 2 frases","cta":"chamada curta ou vazio","image":"o que a foto deste slide mostra","direction":"enquadramento, luz e ângulo da foto"}],"caption":"legenda do post","hashtags":["#a","#b"]}',
    "Regras: headline com no máximo 60 caracteres; body com no máximo 180; legenda com no máximo 2000;",
    "no máximo 8 hashtags, cada uma começando com #; nada de emoji no headline;",
    `image com no máximo ${SLIDE_IMAGE_MAX} caracteres e direction com no máximo ${SLIDE_DIRECTION_MAX};`,
    "image e direction descrevem a foto de cada slide, sem texto, sem logotipo e sem pessoas em close;",
    "a legenda fala com uma pessoa, não com um público.",
  ].join("\n")
}

/**
 * A new photo of the same thing. The free image door cannot see an upload — measured: an
 * image passed in `content` is ignored and the model draws something unrelated. So the
 * subject travels as words: `visao` reads the photo, this prompt rebuilds it somewhere else.
 *
 * `descricao` is what the vision door answered; `cena` is the owner's wish. The line that
 * names the subject comes first because a model weights the opening of the prompt.
 */
export function pedidoCena(m: Marca, descricao: string, cena: string, variacao: number): string {
  const enquadramentos = [
    "Medium shot, product centred, eye level.",
    "Close-up, product filling two thirds of the frame.",
    "Wide shot, product small in the scene, room to breathe.",
  ]
  return [
    // No safe zone and no format: there is no headline to protect and no canvas to fill.
    ...dnaDaMarca(m).filter((l): l is string => Boolean(l)),
    ...fecho(m).filter((l): l is string => Boolean(l)),
    "",
    // The rebuilt subject, before the scene: the model must not invent a new object.
    `Assunto: exatamente este produto — ${descricao}`,
    `Cena: ${cena}`,
    enquadramentos[Math.min(2, Math.max(0, Math.round(variacao)))],
    m.visual_style ? `Estilo visual da marca: ${m.visual_style}.` : null,
    "Fotografia realista, luz coerente com a cena, sombra sob o produto.",
    "Sem texto, sem letra, sem logotipo, sem marca d'água, sem pessoas.",
  ]
    .filter((l): l is string => Boolean(l))
    .join("\n")
}

/**
 * The art request. No text: the headline is drawn by the composer, in the brand font, so
 * there is no such thing as a garbled letter. The safe zone is repeated here because the
 * model composes the photo, and a face under the headline is a wasted shot.
 */
export function pedidoArte(
  m: Marca,
  f: Formato,
  cena: string,
  slide: number,
  total: number,
  direcao = "",
): string {
  const linhaDirecao = direcao.trim().slice(0, SLIDE_DIRECTION_MAX)
  const cenaLimpa = cena.trim().slice(0, 600)
  return [
    contratoMarca(m, f, { slide, total }),
    "",
    `Cena: ${cenaLimpa}`,
    ...(linhaDirecao ? [`Direção da foto: ${linhaDirecao}`] : []),
    "Fotografia ou ilustração editorial, sem letras, sem logotipo, sem marca d'água.",
    "Assunto centralizado, margem generosa nas bordas: a peça é recortada depois.",
  ].join("\n")
}

/**
 * A thread: N parts that answer each other. No canvas, no headline, no caption — the text is
 * the whole piece. The 280-character ceiling is X's, which is the tightest of the networks
 * a thread can be pasted into.
 */
export function pedidoFio(m: Marca, ideia: string, partes: number): string {
  return [
    ...dnaDaMarca(m).filter((l): l is string => Boolean(l)),
    ...fecho(m).filter((l): l is string => Boolean(l)),
    "",
    `Pauta: ${ideia}`,
    `Partes: ${partes}.`,
    "",
    "Responda em JSON estrito, sem markdown, neste formato:",
    '{"partes":["primeira parte","segunda parte"]}',
    "Regras: cada parte com no máximo 280 caracteres, contando espaços;",
    "a primeira parte é o gancho e precisa se sustentar sozinha no feed;",
    "cada parte seguinte continua ou responde a anterior, sem repetir a anterior;",
    "nada de numeração no texto (1/5, parte 2), nada de hashtag no meio;",
    "texto puro: sem markdown, sem negrito, sem emoji decorativo.",
  ].join("\n")
}

/**
 * Reads the strict JSON out of whatever the model wrapped it in — a fence, a preamble, or
 * nothing. Returns null instead of throwing: a malformed answer must fail the job, with a
 * message the owner can read, not crash the request.
 */
export function lerCopy(texto: string, slides: number): Copy | null {
  const inicio = texto.indexOf("{")
  const fim = texto.lastIndexOf("}")
  if (inicio === -1 || fim <= inicio) return null
  let bruto: unknown
  try {
    bruto = JSON.parse(texto.slice(inicio, fim + 1))
  } catch {
    return null
  }
  if (!bruto || typeof bruto !== "object") return null
  const c = bruto as Record<string, unknown>
  const limpar = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
  const headline = limpar(c.headline, 80)
  const caption = limpar(c.caption, 2200)
  if (!headline || !caption) return null

  const listaSlides = Array.isArray(c.slides) ? c.slides : []
  const lidos: CopySlide[] = []
  for (const item of listaSlides.slice(0, slides)) {
    if (!item || typeof item !== "object") continue
    const s = item as Record<string, unknown>
    const titulo = limpar(s.headline, 80)
    if (!titulo) continue
    const corpo = limpar(s.body, 300)
    const cta = limpar(s.cta, 40)
    const imagem = limpar(s.image, SLIDE_IMAGE_MAX)
    const direcao = limpar(s.direction, SLIDE_DIRECTION_MAX)
    const slide: CopySlide = { headline: titulo, body: corpo }
    if (cta) slide.cta = cta
    if (imagem) slide.image = imagem
    if (direcao) slide.direction = direcao
    lidos.push(slide)
  }
  if (!lidos.length) return null

  const hashtags = (Array.isArray(c.hashtags) ? c.hashtags : [])
    .filter((h): h is string => typeof h === "string")
    .map((h) => (h.trim().startsWith("#") ? h.trim() : `#${h.trim()}`))
    .filter((h) => /^#[\p{L}\p{N}_]{2,50}$/u.test(h))
    .slice(0, 8)

  return { headline, slides: lidos, caption, hashtags: [...new Set(hashtags)] }
}

/** The most a thread part may carry. X is the tightest network a thread gets pasted into. */
export const FIO_MAX = 280

/**
 * Reads the thread answer. A part over 280 characters is cut at the last whole word, not in
 * the middle of a letter: the owner sees a complete sentence and can trim it by hand. Fewer
 * parts than asked is a valid answer — four good parts beat five with a filler.
 */
export function lerFio(texto: string, partes: number): Copy | null {
  const inicio = texto.indexOf("{")
  const fim = texto.lastIndexOf("}")
  if (inicio === -1 || fim <= inicio) return null
  let bruto: unknown
  try {
    bruto = JSON.parse(texto.slice(inicio, fim + 1))
  } catch {
    return null
  }
  if (!bruto || typeof bruto !== "object") return null
  const c = bruto as Record<string, unknown>
  // `partes` is the contract; `slides` is accepted because a model taught by the art prompt
  // sometimes reuses the other key.
  const lista = Array.isArray(c.partes) ? c.partes : Array.isArray(c.slides) ? c.slides : []
  const lidas: string[] = []
  for (const item of lista.slice(0, Math.min(10, Math.max(1, partes)))) {
    const bruta = typeof item === "string" ? item : item && typeof item === "object" ? (item as Record<string, unknown>).texto ?? (item as Record<string, unknown>).headline : null
    if (typeof bruta !== "string") continue
    const limpa = bruta.trim().replace(/\s+/g, " ")
    if (!limpa) continue
    if (limpa.length <= FIO_MAX) {
      lidas.push(limpa)
      continue
    }
    const corte = limpa.slice(0, FIO_MAX - 1)
    const espaco = corte.lastIndexOf(" ")
    lidas.push(`${(espaco > 40 ? corte.slice(0, espaco) : corte).trimEnd()}…`)
  }
  if (!lidas.length) return null

  // Stored as a Copy so the job table and the screen keep one shape: a thread part is a
  // slide whose headline is the whole text and whose body is empty.
  return {
    headline: lidas[0],
    slides: lidas.map((p) => ({ headline: p, body: "" })),
    caption: "",
    hashtags: [],
  }
}
