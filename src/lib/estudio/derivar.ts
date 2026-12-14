// Reading a brand out of what the client handed over.
//
// Two rules shape this file.
//
// 1. Nothing is invented. A field only gets a value when the corpus supports it: a section the
//    brief named, a sentence that describes the business, a keyword that names the sector. What
//    the text does not say stays empty, and the dialog shows it empty. The text door may fill it
//    later, marked as such — but this pass never types a fact on the client's behalf.
//
// 2. Every value carries where it came from. `origem` is the map the dialog renders as a badge:
//    the file name, "setor", "logo", or "manual". A kit with no provenance is a kit nobody can
//    audit.
//
// Deterministic on purpose: same corpus, same kit, no network, and a test can pin the output.

import type { Cores } from "@/lib/brand-contract"

export type Fonte = "manual" | "arquivo" | "ia" | "setor" | "logo" | "heuristica"
export type Origem = { fonte: Fonte; ref?: string; nota?: string }
export type Proveniencia = Record<string, Origem>
export type Corpus = { id: string; nome: string; texto: string }
export type Local = { label: string; address: string }

/** The fields this pass can read. Order is the dialog's order, not the table's. */
export const CAMPOS_DERIVAVEIS = [
  "description", "sector", "uniqueValue", "products", "idealCustomer", "painPoints",
  "desires", "objections", "personality", "tone", "formality", "wordsUse", "wordsAvoid",
  "visualStyle", "visualDescription", "designDirectives", "locations", "colors",
] as const
export type CampoDerivavel = (typeof CAMPOS_DERIVAVEIS)[number]

export type Derivacao = {
  campos: Partial<Record<CampoDerivavel, string | number | Local[] | Cores>>
  origem: Proveniencia
  /** The first heading of the brief, when the owner has not typed a name yet. */
  nomeSugerido: string | null
  /** One line the dialog shows above the fields: how much was read, and what it recognised. */
  leitura: { arquivos: number; caracteres: number; trechos: number }
}

/** A corpus is a brief, not a novel. Its head carries the identity; the tail carries prices. */
const CORPUS_MAX = 40_000

const semAcento = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

const limparLinha = (linha: string) =>
  linha
    .replace(/^\s*(?:#{1,6}|[-*+•>]|\d+[.)])\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .trim()

// ── sections ──────────────────────────────────────────────────────────────────────────────

/**
 * The labels a real brief uses. Matching is accent- and case-insensitive and accepts the label
 * followed by a colon on the same line ("Produtos: pão, bolo"), which is how half the briefs
 * that reach the studio are written.
 */
const ROTULOS: { campo: CampoDerivavel; termos: string[] }[] = [
  { campo: "description", termos: ["sobre", "quem somos", "a empresa", "descricao", "historia", "resumo", "sobre nos", "sobre a marca"] },
  { campo: "products", termos: ["produtos", "servicos", "cardapio", "menu", "catalogo", "ofertas", "o que vendemos", "linha"] },
  { campo: "idealCustomer", termos: ["publico", "publico alvo", "para quem", "clientes", "persona", "audiencia", "quem atendemos"] },
  { campo: "painPoints", termos: ["dores", "problemas", "desafios", "necessidades", "dor do cliente"] },
  { campo: "desires", termos: ["desejos", "sonhos", "expectativas", "o que o cliente quer"] },
  { campo: "objections", termos: ["objecoes", "duvidas", "receios", "medos", "barreiras"] },
  { campo: "uniqueValue", termos: ["diferencial", "diferenciais", "por que escolher", "porque escolher", "beneficios", "vantagens", "nosso diferencial"] },
  { campo: "personality", termos: ["personalidade", "arquetipo", "jeito", "temperamento"] },
  { campo: "tone", termos: ["tom de voz", "tom", "voz", "como falamos"] },
  { campo: "wordsUse", termos: ["palavras que usa", "palavras", "vocabulario", "termos", "palavras-chave"] },
  { campo: "wordsAvoid", termos: ["palavras que evita", "evitar", "nao usar", "nao dizer", "proibido"] },
  { campo: "visualStyle", termos: ["estilo visual", "estilo", "referencias visuais", "direcao de arte"] },
  { campo: "visualDescription", termos: ["descricao visual", "cenario", "ambiente visual"] },
  { campo: "designDirectives", termos: ["diretrizes", "diretrizes de design", "regras", "regras de marca"] },
  { campo: "locations", termos: ["endereco", "enderecos", "onde estamos", "unidades", "localizacao", "lojas", "contato"] },
  { campo: "sector", termos: ["setor", "segmento", "area de atuacao", "atuacao"] },
]

const porRotulo = new Map<string, CampoDerivavel>()
for (const { campo, termos } of ROTULOS) for (const termo of termos) porRotulo.set(termo, campo)

type SecaoLida = { campo: CampoDerivavel; texto: string; ref: string; nome: string }

function lerSecoes(fonte: string, ref: string, nome: string): SecaoLida[] {
  const linhas = fonte.split("\n")
  const saidas: SecaoLida[] = []
  let atual: { campo: CampoDerivavel; partes: string[] } | null = null
  let guarda = 0

  const fechar = () => {
    if (!atual) return
    const texto = atual.partes.join("\n").trim()
    if (texto) saidas.push({ campo: atual.campo, texto, ref, nome })
    atual = null
  }

  for (const bruta of linhas) {
    const linha = limparLinha(bruta)
    if (!linha) continue
    // A heading that is not a known label ends the section it interrupts: "Diretrizes" does
    // not swallow the "## Nossa história" that comes after it.
    if (/^\s*#{1,6}\s+/.test(bruta)) {
      fechar()
      continue
    }
    const chave = semAcento(linha).replace(/[:：]\s*$/, "").trim()

    // "Produtos: pão, bolo" on one line — value inline, no section body.
    const inline = /^([^:：]{2,40})[:：]\s*(.+)$/.exec(linha)
    if (inline) {
      const rotulo = semAcento(inline[1]).trim()
      const campo = porRotulo.get(rotulo)
      if (campo) {
        fechar()
        saidas.push({ campo, texto: inline[2].trim(), ref, nome })
        continue
      }
    }

    // A short label alone on its line opens a section.
    if (chave.length <= 40 && porRotulo.has(chave)) {
      fechar()
      atual = { campo: porRotulo.get(chave)!, partes: [] }
      continue
    }

    if (atual) {
      // A section is a handful of lines, not the rest of the document.
      if (++guarda > 600) { fechar(); continue }
      atual.partes.push(linha)
      if (atual.partes.length >= 10) fechar()
    }
  }
  fechar()
  return saidas
}

/** Longest section wins when two documents answer the same field: more text, more context. */
function melhoresSecoes(secoes: SecaoLida[]): Map<CampoDerivavel, SecaoLida> {
  const mapa = new Map<CampoDerivavel, SecaoLida>()
  for (const s of secoes) {
    const atual = mapa.get(s.campo)
    if (!atual || s.texto.length > atual.texto.length) mapa.set(s.campo, s)
  }
  return mapa
}

// ── sector ────────────────────────────────────────────────────────────────────────────────

type Setor = {
  id: string
  termos: string[]
  tom: string
  personalidade: string
  estilo: string
  cores: Cores
  palavras: string
}

/** Palettes are paint, not taste: one per sector, readable on white and on the dark canvas. */
const SETORES: Setor[] = [
  { id: "padaria", termos: ["padaria", "pao", "fermentacao", "confeitaria", "bolo", "doce", "cafe", "confeitaria"], tom: "próxima e calorosa", personalidade: "o vizinho que conhece o bairro", estilo: "fotografia editorial de comida", cores: { primary: "#2B1B12", secondary: "#C97B3C", accent: "#F2D7B6" }, palavras: "fresco, forno, madrugada, bairro" },
  { id: "restaurante", termos: ["restaurante", "bistro", "cozinha", "prato", "almoco", "jantar", "chef", "delivery de comida"], tom: "direta e apetitosa", personalidade: "o anfitrião que sabe o que serve", estilo: "fotografia de prato com luz lateral", cores: { primary: "#1E1A17", secondary: "#8C3B2E", accent: "#E8C9A0" }, palavras: "ingrediente, casa, receita, temporada" },
  { id: "moda", termos: ["moda", "roupa", "colecao", "boutique", "vestuario", "look", "atacado de moda"], tom: "confiante e minimalista", personalidade: "quem entende de caimento", estilo: "editorial de moda com fundo neutro", cores: { primary: "#111111", secondary: "#8A7C6B", accent: "#E7E1D6" }, palavras: "caimento, tecido, coleção, atemporal" },
  { id: "beleza", termos: ["salao", "beleza", "estetica", "cabelo", "unha", "maquiagem", "barbearia", "skincare"], tom: "cuidadosa e próxima", personalidade: "a profissional que explica cada passo", estilo: "close de textura e pele", cores: { primary: "#2A1E24", secondary: "#B96A7A", accent: "#F0D9DC" }, palavras: "cuidado, pele, rotina, resultado" },
  { id: "saude", termos: ["clinica", "saude", "medico", "consulta", "paciente", "odontologia", "dentista", "fisioterapia", "nutricao"], tom: "clara e acolhedora", personalidade: "quem explica sem assustar", estilo: "fotografia limpa, luz natural difusa", cores: { primary: "#0E2A3A", secondary: "#2E8C9E", accent: "#DCEFF2" }, palavras: "cuidado, acompanhamento, rotina, bem-estar" },
  { id: "psicologia", termos: ["psicolog", "terapia", "psicanalise", "saude mental", "ansiedade", "sessao"], tom: "calma e sem julgamento", personalidade: "quem escuta antes de responder", estilo: "luz suave, ambiente doméstico", cores: { primary: "#1F2A2E", secondary: "#6E8C7A", accent: "#E6EFE6" }, palavras: "escuta, processo, tempo, acolhimento" },
  { id: "advocacia", termos: ["advocacia", "advogado", "juridico", "escritorio de advocacia", "processo", "contrato", "direito"], tom: "sóbria e técnica", personalidade: "quem lê a cláusula inteira", estilo: "arquitetura e detalhe, preto e branco", cores: { primary: "#0F1A2B", secondary: "#5A6B85", accent: "#E3E7EE" }, palavras: "segurança, análise, prazo, respaldo" },
  { id: "contabilidade", termos: ["contabilidade", "contador", "fiscal", "imposto", "folha de pagamento", "mei", "simples nacional"], tom: "objetiva e tranquilizadora", personalidade: "quem resolve antes do prazo", estilo: "documento e detalhe tipográfico", cores: { primary: "#10241F", secondary: "#3E7A63", accent: "#E2EEE8" }, palavras: "prazo, conformidade, economia, rotina" },
  { id: "imobiliaria", termos: ["imobiliaria", "imovel", "apartamento", "aluguel", "corretor", "condominio", "casa"], tom: "direta e próxima", personalidade: "quem conhece cada rua do bairro", estilo: "arquitetura com luz de fim de tarde", cores: { primary: "#1B2419", secondary: "#7B8B5A", accent: "#EDEFD9" }, palavras: "chave, endereço, visita, bairro" },
  { id: "arquitetura", termos: ["arquitetura", "arquiteto", "interiores", "projeto", "obra", "reforma", "design de interiores"], tom: "precisa e sóbria", personalidade: "quem desenha antes de falar", estilo: "fotografia de interiores, luz natural", cores: { primary: "#161616", secondary: "#9A8C7A", accent: "#EFE9E0" }, palavras: "projeto, medida, luz, material" },
  { id: "educacao", termos: ["escola", "curso", "aula", "professor", "aluno", "ensino", "treinamento", "formacao"], tom: "clara e encorajadora", personalidade: "o professor que faz a pergunta certa", estilo: "luz de sala, fundo limpo", cores: { primary: "#12233A", secondary: "#E08A2E", accent: "#FBEBD3" }, palavras: "aula, prática, dúvida, passo" },
  { id: "pet", termos: ["pet", "veterinario", "banho e tosa", "cachorro", "gato", "racao", "petshop"], tom: "alegre e cuidadosa", personalidade: "quem fala com o animal primeiro", estilo: "fotografia de animal em ambiente natural", cores: { primary: "#20302B", secondary: "#D98B4A", accent: "#F3E6CE" }, palavras: "cuidado, ração, passeio, vacina" },
  { id: "fitness", termos: ["academia", "fitness", "treino", "personal", "musculacao", "crossfit", "yoga", "pilates"], tom: "direta e motivadora", personalidade: "o treinador que corrige a postura", estilo: "fotografia de movimento, luz dura", cores: { primary: "#101418", secondary: "#3FA36B", accent: "#DDF2E4" }, palavras: "treino, constância, carga, evolução" },
  { id: "tecnologia", termos: ["software", "tecnologia", "startup", "saas", "app", "plataforma", "desenvolvedor", "api"], tom: "objetiva e técnica", personalidade: "quem mostra o código antes do slide", estilo: "produto em fundo escuro com luz fria", cores: { primary: "#0B1020", secondary: "#3D5BF5", accent: "#F58A3C" }, palavras: "fluxo, integração, tempo, automação" },
  { id: "marketing", termos: ["agencia", "marketing", "publicidade", "social media", "campanha", "trafego", "branding"], tom: "confiante e direta", personalidade: "quem mede antes de opinar", estilo: "composição gráfica forte, tipografia grande", cores: { primary: "#141414", secondary: "#E4572E", accent: "#F7E1D7" }, palavras: "ideia, teste, resultado, marca" },
  { id: "fotografia", termos: ["fotografia", "fotografo", "ensaio", "casamento", "book", "estudio fotografico"], tom: "calma e observadora", personalidade: "quem espera a luz certa", estilo: "fotografia autoral, contraste alto", cores: { primary: "#1A1A1A", secondary: "#8C7B6B", accent: "#EDE7DF" }, palavras: "luz, ensaio, instante, memória" },
  { id: "floricultura", termos: ["floricultura", "flor", "arranjo", "buque", "planta", "paisagismo", "jardim"], tom: "delicada e calorosa", personalidade: "quem escolhe a flor pela estação", estilo: "natureza morta com luz de janela", cores: { primary: "#23301F", secondary: "#C0667A", accent: "#F0E4D8" }, palavras: "flor, estação, arranjo, presente" },
  { id: "loja", termos: ["loja", "varejo", "papelaria", "presente", "produto", "estoque", "ecommerce"], tom: "direta e simpática", personalidade: "quem conhece cada prateleira", estilo: "produto em fundo chapado", cores: { primary: "#1C1C1C", secondary: "#C94F3D", accent: "#F4E6D4" }, palavras: "produto, pronta-entrega, presente, troca" },
  { id: "turismo", termos: ["turismo", "viagem", "pousada", "hotel", "roteiro", "passeio", "hospedagem", "agencia de viagens"], tom: "calorosa e convidativa", personalidade: "quem já andou o caminho", estilo: "paisagem ampla, hora dourada", cores: { primary: "#12303B", secondary: "#D99A45", accent: "#EFE3CF" }, palavras: "destino, roteiro, temporada, reserva" },
  { id: "servicos", termos: ["servico", "manutencao", "reforma", "instalacao", "assistencia tecnica", "orcamento", "obra"], tom: "direta e confiável", personalidade: "quem chega na hora marcada", estilo: "fotografia de processo, mãos em ação", cores: { primary: "#1B1F24", secondary: "#D97A29", accent: "#EFE6D9" }, palavras: "orçamento, prazo, garantia, visita" },
]

/** Counts a keyword once per occurrence, at word level, so "pao" does not match "padoca". */
function contar(texto: string, termo: string): number {
  const alvo = semAcento(termo)
  if (!alvo) return 0
  const padrao = new RegExp(`(^|[^a-z0-9])${alvo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "g")
  return (texto.match(padrao) ?? []).length
}

function acharSetor(corpus: string, nome: string): { setor: Setor; nos: number } | null {
  const texto = `${semAcento(nome)} ${semAcento(corpus)}`
  let melhor: { setor: Setor; nos: number } | null = null
  for (const setor of SETORES) {
    // The name counts triple: a bakery called "Padaria do Bairro" is a bakery even when the
    // brief never repeats the word.
    let pontos = 0
    for (const termo of setor.termos) {
      pontos += contar(texto, termo)
      if (semAcento(nome).includes(semAcento(termo))) pontos += 2
    }
    if (pontos > 0 && (!melhor || pontos > melhor.nos)) melhor = { setor, nos: pontos }
  }
  return melhor
}

// ── signals ───────────────────────────────────────────────────────────────────────────────

const VICIOS = "sinergia, disruptivo, líder de mercado, inovador, revolucionário, solução 360, game changer, premium, gourmet"

const PARADAS = new Set(
  ("a o as os um uma uns umas de do da dos das em no na nos nas por para com sem sobre entre e ou mas " +
    "que se como quando onde qual quais quem cujo sua seu suas seus nosso nossa nossos nossas este esta " +
    "esse essa isso isto aquele aquela aquilo mais menos muito pouco todo toda todos todas já não sim " +
    "ser é são foi eram está estão estar tem têm ter havia há vai vão pode podem fazer faz feito pelo pela " +
    "the and for with from your our you are this that").split(" "),
)

function formalityDe(texto: string): number {
  const t = semAcento(texto)
  const mil = Math.max(1, t.length / 1000)
  const informal = (t.match(/\b(vc|vcs|voce|tu|pra|pro|ta|to|bora|gente|aqui|oi|oiw)\b/g) ?? []).length
  const formal = (t.match(/\b(senhor|senhora|prezado|prezada|atenciosamente|cordialmente|solicitamos|informamos|contratante|doravante|vosso)\b/g) ?? []).length
  const exclamacoes = (texto.match(/!/g) ?? []).length
  const emoji = (texto.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) ?? []).length
  const frases = texto.split(/[.!?]+/).filter((f) => f.trim().length > 3).length || 1
  const media = texto.split(/\s+/).length / frases

  let nota = 3
  nota -= Math.min(1.4, informal / (2 * mil))
  nota += Math.min(1.4, formal / (2 * mil))
  nota -= Math.min(0.8, (exclamacoes + emoji) / (6 * mil))
  if (media > 24) nota += 0.5
  if (media < 8) nota -= 0.3
  return Math.min(5, Math.max(1, Math.round(nota)))
}

function tomDe(formalidade: number, texto: string): string {
  const t = semAcento(texto)
  const calor = (t.match(/\b(voce|voces|nos|nosso|nossa|vamos|juntos|aqui|seu|sua)\b/g) ?? []).length
  const quente = calor > Math.max(2, texto.split(/\s+/).length / 400)
  if (formalidade <= 2) return quente ? "próxima e calorosa" : "direta e descontraída"
  if (formalidade === 3) return quente ? "próxima, sem formalidade" : "clara e objetiva"
  return quente ? "cuidadosa e profissional" : "sóbria e técnica"
}

function palavrasUsadas(texto: string, nome: string): string {
  const t = semAcento(texto)
  const doNome = new Set(semAcento(nome).split(/[^a-z0-9]+/).filter(Boolean))
  const contagem = new Map<string, number>()
  for (const bruta of t.split(/[^a-z0-9à-ú]+/)) {
    if (bruta.length < 4 || bruta.length > 18) continue
    if (PARADAS.has(bruta) || doNome.has(bruta)) continue
    if (/^\d+$/.test(bruta)) continue
    contagem.set(bruta, (contagem.get(bruta) ?? 0) + 1)
  }
  return [...contagem.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([p]) => p)
    .join(", ")
}

const LOGRADOUROS = /\b(rua|r\.|av\.?|avenida|alameda|al\.|travessa|tv\.|estrada|rodovia|praca|largo|beco|viela)\s+[^\n,;|]{3,60},?\s*(?:n[o°º.]?\s*)?\d{1,5}(?:[^\n;|]{0,70})/gi
const CEPS = /\bcep[\s:]*\d{5}-?\d{3}\b/gi

/**
 * "Matriz — Rua X, 12" carries a name; "Rua X, 12" does not. Only a prefix already separated
 * from the address by a dash, pipe or colon counts, and it never contains a digit: a number
 * before the street is the street's own number, not a branch label.
 */
function rotuloDe(texto: string, inicio: number): string {
  const linhaInicio = texto.lastIndexOf("\n", inicio - 1) + 1
  const antes = texto.slice(linhaInicio, inicio)
  const m = /(?:^|[\n•*\-–—])\s*([^\n|:–—]{2,34})\s*[|:–—-]\s*$/.exec(antes)
  if (!m) return ""
  const rotulo = m[1].replace(/[*_`#]/g, "").replace(/\s+/g, " ").trim()
  if (rotulo.length < 2 || rotulo.length > 34) return ""
  if (/\d/.test(rotulo)) return ""
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1)
}

function enderecosDe(texto: string): Local[] {
  const vistos = new Set<string>()
  const saida: Local[] = []
  const push = (endereco: string, inicio: number) => {
    const limpo = endereco.replace(/\s+/g, " ").replace(/[.,;]$/, "").trim().slice(0, 180)
    const chave = semAcento(limpo)
    if (limpo.length < 8 || vistos.has(chave)) return
    vistos.add(chave)
    saida.push({ label: rotuloDe(texto, inicio), address: limpo })
  }
  for (const m of texto.matchAll(LOGRADOUROS)) push(m[0], m.index ?? 0)
  for (const m of texto.matchAll(CEPS)) push(m[0], m.index ?? 0)
  return saida.slice(0, 5)
}

/** The first paragraph that actually describes the business, not a title or a menu. */
function paragrafoDe(texto: string): string | null {
  for (const bloco of texto.split(/\n{2,}/)) {
    const limpo = bloco.replace(/\s+/g, " ").trim()
    if (limpo.length < 60 || limpo.length > 700) continue
    if (/^(#|\||-{2,})/.test(limpo)) continue
    const frases = limpo.split(/(?<=[.!?])\s+/).length
    if (frases < 1) continue
    // A paragraph with mostly numbers and prices is a price table.
    const digitos = (limpo.match(/\d/g) ?? []).length / limpo.length
    if (digitos > 0.12) continue
    return limpo.slice(0, 1200)
  }
  return null
}

// ── the pass ──────────────────────────────────────────────────────────────────────────────

/** The first markdown heading is the name the client gave the document. */
function tituloDe(textos: Corpus[]): string | null {
  for (const c of textos) {
    for (const linha of c.texto.split("\n").slice(0, 40)) {
      const m = /^\s*#\s+(.{3,80})$/.exec(linha)
      if (!m) continue
      const titulo = m[1].replace(/[*_`]/g, "").trim()
      // "Briefing", "Marca", "Documento" are file titles, not brand names.
      if (!titulo || /^(briefing|marca|documento|manual|deck|apresenta[çc][ãa]o)$/i.test(titulo)) continue
      return titulo.slice(0, 80)
    }
  }
  return null
}

export function derivarMarca(corpus: Corpus[], opcoes: { nome?: string; coresDoLogo?: Cores | null } = {}): Derivacao {
  const nome = (opcoes.nome ?? "").trim()
  const textos = corpus
    .map((c) => ({ ...c, texto: c.texto.slice(0, CORPUS_MAX) }))
    .filter((c) => c.texto.trim().length > 0)
  const nomeSugerido = nome ? null : tituloDe(textos)
  const tudo = textos.map((c) => c.texto).join("\n\n")
  const caracteres = tudo.length

  const campos: Derivacao["campos"] = {}
  const origem: Proveniencia = {}
  const põe = (campo: CampoDerivavel, valor: string | number | Local[] | Cores, o: Origem) => {
    if (valor === undefined || valor === null || valor === "") return
    campos[campo] = valor
    origem[campo] = o
  }

  if (!textos.length) {
    return { campos, origem, nomeSugerido: null, leitura: { arquivos: 0, caracteres: 0, trechos: 0 } }
  }

  const secoes = textos.flatMap((c) => lerSecoes(c.texto, c.id, c.nome))
  const melhores = melhoresSecoes(secoes)
  const daSecao = (campo: CampoDerivavel) => melhores.get(campo)

  // Sector first: its palette and voice are the floor every other field falls back to.
  const achado = acharSetor(tudo, nome)
  const setor = achado?.setor ?? null
  // The voice signals are read once: the tone and the formality answer from the same pass.
  const formalidade = formalityDe(tudo)

  // Sections the brief named. `.slice` because the fields have different ceilings downstream.
  const secaoTexto = (campo: CampoDerivavel, max: number) => {
    const s = daSecao(campo)
    if (!s) return null
    return s.texto.replace(/\n+/g, campo === "designDirectives" ? "\n" : ", ").slice(0, max)
  }

  const descricao = secaoTexto("description", 1200) ?? paragrafoDe(textos[0]?.texto ?? "")
  if (descricao) {
    const s = daSecao("description")
    põe("description", descricao, s ? { fonte: "arquivo", ref: s.ref, nota: s.nome } : { fonte: "heuristica", nota: "primeiro parágrafo do arquivo" })
  }

  if (setor) {
    const s = daSecao("sector")
    põe("sector", setor.id, s ? { fonte: "arquivo", ref: s.ref, nota: s.nome } : { fonte: "setor", nota: `reconhecido por ${achado?.nos ?? 0} menções` })
  }

  for (const campo of ["products", "idealCustomer", "painPoints", "desires", "objections", "uniqueValue", "personality", "visualDescription"] as const) {
    const s = daSecao(campo)
    if (!s) continue
    põe(campo, s.texto.replace(/\n+/g, ", ").slice(0, 600), { fonte: "arquivo", ref: s.ref, nota: s.nome })
  }

  const tom = daSecao("tone")
  if (tom) põe("tone", tom.texto.replace(/\n+/g, " ").slice(0, 200), { fonte: "arquivo", ref: tom.ref, nota: tom.nome })
  // The text outranks the sector: a bakery that writes like a lawyer does not sound like a
  // bakery. The sector phrase is the floor for a corpus too small to have a voice.
  else if (caracteres >= 200) põe("tone", tomDe(formalidade, tudo), { fonte: "heuristica", nota: "marcas de tratamento no texto" })
  else if (setor) põe("tone", setor.tom, { fonte: "setor", nota: setor.id })

  const personalidade = daSecao("personality")
  if (personalidade) {
    põe("personality", personalidade.texto.replace(/\n+/g, " ").slice(0, 600), { fonte: "arquivo", ref: personalidade.ref, nota: personalidade.nome })
  } else if (setor) {
    põe("personality", setor.personalidade, { fonte: "setor", nota: setor.id })
  }

  põe("formality", formalidade, { fonte: "heuristica", nota: "marcas de tratamento no texto" })

  const palavras = daSecao("wordsUse")
  if (palavras) {
    põe("wordsUse", palavras.texto.replace(/\n+/g, ", ").slice(0, 400), { fonte: "arquivo", ref: palavras.ref, nota: palavras.nome })
  } else {
    const frequentes = palavrasUsadas(tudo, nome)
    if (frequentes) põe("wordsUse", frequentes, { fonte: "heuristica", nota: "palavras mais repetidas" })
  }

  const evitar = daSecao("wordsAvoid")
  põe(
    "wordsAvoid",
    evitar ? evitar.texto.replace(/\n+/g, ", ").slice(0, 400) : VICIOS,
    evitar ? { fonte: "arquivo", ref: evitar.ref, nota: evitar.nome } : { fonte: "heuristica", nota: "clichês de mercado" },
  )

  const estilo = daSecao("visualStyle")
  if (estilo) põe("visualStyle", estilo.texto.replace(/\n+/g, " ").slice(0, 200), { fonte: "arquivo", ref: estilo.ref, nota: estilo.nome })
  else if (setor) põe("visualStyle", setor.estilo, { fonte: "setor", nota: setor.id })

  const diretrizes = daSecao("designDirectives")
  if (diretrizes) {
    const linhas = diretrizes.texto.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8)
    if (linhas.length) põe("designDirectives", linhas.join("\n"), { fonte: "arquivo", ref: diretrizes.ref, nota: diretrizes.nome })
  }

  const secaoEnderecos = daSecao("locations")
  const enderecos = enderecosDe(secaoEnderecos?.texto ?? tudo)
  if (enderecos.length) {
    põe("locations", enderecos, secaoEnderecos
      ? { fonte: "arquivo", ref: secaoEnderecos.ref, nota: secaoEnderecos.nome }
      : { fonte: "heuristica", nota: "logradouro reconhecido no texto" })
  }

  // Colours: the logo decides; the sector paints when there is no logo.
  if (opcoes.coresDoLogo) põe("colors", opcoes.coresDoLogo, { fonte: "logo" })
  else if (setor) põe("colors", setor.cores, { fonte: "setor", nota: setor.id })

  return {
    campos,
    origem,
    nomeSugerido,
    leitura: { arquivos: textos.length, caracteres, trechos: secoes.length },
  }
}

/** Fields the pass may overwrite. A manual answer is never replaced by an automatic one. */
export type Fundido = {
  campos: Record<string, string | number | Local[] | Cores>
  origem: Proveniencia
  preenchidos: CampoDerivavel[]
}

export function fundirMarca(
  atual: Partial<Record<CampoDerivavel, string | number | Local[] | Cores | null>>,
  derivado: Derivacao,
  editados: readonly string[] = [],
): Fundido {
  const campos: Fundido["campos"] = {}
  const origem: Proveniencia = {}
  const preenchidos: CampoDerivavel[] = []
  const manual = new Set(editados)

  for (const campo of CAMPOS_DERIVAVEIS) {
    const sugerido = derivado.campos[campo]
    if (sugerido === undefined) continue
    const origemSugerida = derivado.origem[campo]
    if (!origemSugerida) continue

    if (manual.has(campo)) {
      origem[campo] = { fonte: "manual" }
      continue
    }

    const valorAtual = atual[campo]
    const vazio = valorAtual === undefined || valorAtual === null || valorAtual === "" ||
      (Array.isArray(valorAtual) && valorAtual.length === 0) ||
      (typeof valorAtual === "string" && !valorAtual.trim())

    if (!vazio) {
      // Already answered — by the owner or an earlier pass. Keep it, keep its reason.
      campos[campo] = valorAtual as string | number | Local[] | Cores
      continue
    }

    campos[campo] = sugerido
    origem[campo] = origemSugerida
    preenchidos.push(campo)
  }

  return { campos, origem, preenchidos }
}
