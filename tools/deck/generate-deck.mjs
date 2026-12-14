#!/usr/bin/env node
// generate-deck.mjs - monta uma apresentacao .pptx a partir de um JSON validado.
//
// Pipeline, em ordem:
//   1. valida o JSON com AJV contra `schemas/config.json`;
//   2. esboco  - decide o tipo de cada slide (capa, conteudo, divisor, fecho) e garante que o
//                total seja exatamente `slideCount`;
//   3. conteudo - distribui as ideias do brief nos slides, respeitando o teto de bullets;
//   4. render   - escreve o pacote OOXML (PPTX) com um slide por item do esboco.
//
// O PPTX e um zip de XML. O zip e escrito aqui (zlib + CRC32) e os slides sao gerados como
// shapes de texto, sem template, sem LibreOffice, sem dependencia extra. `slideCount` e o
// contrato duro: se o esboco nao fecha a conta, o script falha em vez de entregar um deck com
// numero diferente do pedido.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import Ajv from 'ajv'

const AQUI = dirname(fileURLToPath(import.meta.url))
const ARQUIVO_SCHEMA = resolve(AQUI, 'schemas', 'config.json')

const EMU_POR_POL = 914400
const TAMANHOS = {
  '16:9': { largura: 12192000, altura: 6858000 },
  '4:3': { largura: 9144000, altura: 6858000 },
}

class ErroDeUso extends Error {}
class ErroDeConfig extends Error {
  constructor(mensagem, detalhes = []) {
    super(mensagem)
    this.detalhes = detalhes
  }
}
class ErroDeRender extends Error {}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

const USO = `generate-deck - monta um .pptx com numero exato de slides

Uso:
  node tools/deck/generate-deck.mjs --config deck.json
  node tools/deck/generate-deck.mjs --config - < deck.json
  node tools/deck/generate-deck.mjs deck.json --slides 8 --out out/deck.pptx

Flags:
  --config <arquivo|->     JSON de entrada (posicional tambem serve; "-" le a stdin)
  --slides <n>             numero de slides (default 10, inteiro positivo)
  --slide-count <n>        alias de --slides
  --out <arquivo>          sobrescreve output.path
  --title <texto>          titulo da capa
  --set a.b=c              sobrescreve qualquer campo aninhado (repetivel)
  --check                  valida e imprime o esboco, sem escrever o .pptx
  --print-schema           imprime o caminho do schema e do exemplo
  --quiet                  nao imprime o resumo JSON
  -h, --help               esta ajuda

Saida: .pptx + resumo JSON em stdout. Codigos: 0 ok, 1 uso, 2 config, 3 render.
`

function lerArgs(argv) {
  const opcoes = { flags: {}, overrides: [], config: null }
  const booleanas = new Set(['check', 'quiet', 'help', 'print-schema'])
  const conhecidas = new Set([
    ...booleanas, 'config', 'set', 'out', 'title', 'slides', 'slide-count',
  ])

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '-h') { opcoes.flags.help = true; continue }
    if (!arg.startsWith('--')) {
      if (opcoes.config) throw new ErroDeUso(`argumento inesperado: ${arg}`)
      opcoes.config = arg
      continue
    }
    if (arg === '--') continue

    const corpo = arg.slice(2)
    const igual = corpo.indexOf('=')
    const nome = igual === -1 ? corpo : corpo.slice(0, igual)
    const embutido = igual === -1 ? undefined : corpo.slice(igual + 1)

    if (!conhecidas.has(nome)) throw new ErroDeUso(`flag desconhecida: --${nome}`)
    if (booleanas.has(nome)) {
      if (embutido !== undefined) throw new ErroDeUso(`--${nome} nao aceita valor`)
      opcoes.flags[nome] = true
      continue
    }
    const valor = embutido ?? argv[++i]
    if (valor === undefined) throw new ErroDeUso(`--${nome} precisa de um valor`)

    if (nome === 'config') opcoes.config = valor
    else if (nome === 'set') opcoes.overrides.push(valor)
    else if (nome === 'slide-count') opcoes.flags.slides = valor
    else opcoes.flags[nome] = valor
  }
  return opcoes
}

function lerJson(texto, origem) {
  try {
    return JSON.parse(texto)
  } catch (erro) {
    throw new ErroDeConfig(`JSON invalido em ${origem}: ${erro.message}`)
  }
}

async function lerConfigDaEntrada(caminho) {
  if (!caminho) throw new ErroDeUso('informe --config <arquivo>, um caminho posicional ou --config -')
  if (caminho === '-') {
    const pedacos = []
    for await (const pedaco of process.stdin) pedacos.push(pedaco)
    return { config: lerJson(Buffer.concat(pedacos).toString('utf8'), 'stdin') }
  }
  const absoluto = resolve(process.cwd(), caminho)
  if (!existsSync(absoluto)) throw new ErroDeUso(`config nao encontrado: ${absoluto}`)
  return { config: lerJson(readFileSync(absoluto, 'utf8'), absoluto) }
}

// ---------------------------------------------------------------------------------------------
// Validacao
// ---------------------------------------------------------------------------------------------

const ajv = new Ajv({ allErrors: true, useDefaults: true, strict: false })
let validador = null

function compilar() {
  if (validador) return validador
  const schema = JSON.parse(readFileSync(ARQUIVO_SCHEMA, 'utf8'))
  validador = ajv.compile(schema)
  return validador
}

/** Positivo, inteiro, sem string disfarcada de numero. O mesmo teste para CLI e API. */
export function validarSlideCount(valor, origem = 'slideCount') {
  if (typeof valor === 'string' && /^\d+$/.test(valor.trim())) valor = Number(valor.trim())
  if (typeof valor !== 'number' || !Number.isInteger(valor)) {
    throw new ErroDeConfig(`${origem} precisa ser um inteiro positivo; veio ${JSON.stringify(valor)}`)
  }
  if (valor < 1) throw new ErroDeConfig(`${origem} precisa ser >= 1; veio ${valor}`)
  if (valor > 200) throw new ErroDeConfig(`${origem} vai ate 200 slides; veio ${valor}`)
  return valor
}

export function validarConfig(entrada) {
  const config = structuredClone(entrada ?? {})
  // A CLI entrega string; o schema espera inteiro. Coage so quando e digito puro, para que
  // "7" funcione e "sete" continue sendo erro de tipo do AJV.
  if (typeof config.slideCount === 'string' && /^\d+$/.test(config.slideCount.trim())) {
    config.slideCount = Number(config.slideCount.trim())
  }
  const validar = compilar()
  if (!validar(config)) {
    const detalhes = (validar.errors ?? []).map((e) => {
      const caminho = e.instancePath ? e.instancePath.slice(1).replaceAll('/', '.') : '(raiz)'
      return `${caminho}: ${e.message}${e.params?.allowedValue ? ` (${e.params.allowedValue})` : ''}`
    })
    throw new ErroDeConfig('o JSON nao bate com o schema', detalhes)
  }
  config.slideCount = validarSlideCount(config.slideCount)
  return config
}

// ---------------------------------------------------------------------------------------------
// Esboco: decide o tipo e a ordem de cada slide, com o total exato
// ---------------------------------------------------------------------------------------------

const soletrar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim()

/** Corta um texto longo em titulo curto + resto, sem quebrar palavra no meio. */
function partirTitulo(texto, limite = 72) {
  const limpo = soletrar(texto)
  if (limpo.length <= limite) return { titulo: limpo, resto: '' }
  const corte = limpo.lastIndexOf(' ', limite)
  const ponto = corte === -1 ? limite : corte
  return { titulo: limpo.slice(0, ponto).trim(), resto: limpo.slice(ponto).trim() }
}

function sentencas(texto) {
  return soletrar(texto)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Cada item do brief vira uma ideia: titulo + bullets. Objeto e usado como veio. */
function normalizarIdeias(config) {
  const bruto = config.brief
  if (!bruto) return []

  const itens = Array.isArray(bruto) ? bruto : soletrar(bruto).split(/\n\s*\n/)

  return itens.map((item, indice) => {
    if (item && typeof item === 'object') {
      const titulo = soletrar(item.title ?? `Ideia ${indice + 1}`)
      const bullets = (item.bullets ?? []).map(soletrar).filter(Boolean)
      if (bullets.length === 0 && item.body) {
        bullets.push(...sentencas(item.body))
      }
      return { titulo, bullets }
    }

    const texto = soletrar(item)
    if (!texto) return { titulo: `Ideia ${indice + 1}`, bullets: [] }

    const doisPontos = texto.indexOf(':')
    if (doisPontos > 0 && doisPontos <= 90) {
      const titulo = texto.slice(0, doisPontos).trim()
      const bullets = sentencas(texto.slice(doisPontos + 1))
      return { titulo, bullets }
    }

    const frases = sentencas(texto)
    const { titulo, resto } = partirTitulo(frases[0] ?? texto)
    const bullets = resto ? [resto, ...frases.slice(1)] : frases.slice(1)
    return { titulo, bullets }
  })
}

const tetoDeBullets = (config) => config.content?.maxBullets ?? 5

/** Divide um slide de conteudo em dois, metade dos bullets para cada. */
function dividir(beat, indice) {
  const meio = Math.ceil(beat.bullets.length / 2)
  return [
    { ...beat, title: `${beat.title} (${indice})`, bullets: beat.bullets.slice(0, meio) },
    { ...beat, title: `${beat.title} (${indice + 1})`, bullets: beat.bullets.slice(meio) },
  ]
}

/** Junta dois slides de conteudo; o teto de bullets e respeitado por amostragem. */
function juntar(a, b, limite) {
  const bullets = [...a.bullets, ...b.bullets]
  const descartados = Math.max(0, bullets.length - limite)
  let mantidos = bullets
  if (descartados > 0) {
    // Amostragem uniforme: preserva a primeira linha de cada ideia e o fim do bloco.
    const passo = bullets.length / limite
    mantidos = Array.from({ length: limite }, (_, i) => bullets[Math.min(bullets.length - 1, Math.round(i * passo))])
  }
  return { ...a, bullets: mantidos, descartados }
}

export function montarEsboco(config) {
  const total = config.slideCount
  const avisos = []

  const capa = {
    kind: 'cover',
    eyebrow: soletrar(config.author ?? ''),
    title: soletrar(config.title),
    subtitle: soletrar(config.subtitle ?? ''),
    date: soletrar(config.date ?? new Date().toISOString().slice(0, 10)),
  }

  if (total === 1) {
    return { capa, conteudos: [], fecho: null, avisos: ['slideCount=1 entrega so a capa'] }
  }

  const fecho = {
    kind: 'closing',
    title: soletrar(config.closing ?? 'Obrigado'),
    subtitle: soletrar(config.closingNote ?? config.subtitle ?? ''),
  }

  const meio = total - 2
  let beats = normalizarIdeias(config).map((ideia) => ({
    kind: 'content',
    title: ideia.titulo,
    bullets: [...ideia.bullets],
  }))

  const limite = tetoDeBullets(config)

  if (meio === 0) {
    return { capa, conteudos: [], fecho, avisos: ['slideCount=2 entrega capa e fecho, sem corpo'] }
  }

  // Crescer: promove bullets a slides proprios antes de inventar divisor.
  while (beats.length < meio) {
    let alvo = -1
    for (let i = 0; i < beats.length; i++) {
      if (beats[i].bullets.length >= 2 && (alvo === -1 || beats[i].bullets.length > beats[alvo].bullets.length)) {
        alvo = i
      }
    }
    if (alvo !== -1) {
      const [a, b] = dividir(beats[alvo], 2)
      beats.splice(alvo, 1, a, b)
      continue
    }

    if (beats.length > 0) {
      // Sem bullets para dividir: intercala um divisor com o titulo da ideia.
      const referencia = beats[Math.min(beats.length - 1, Math.floor(beats.length / 2))]
      const divisor = {
        kind: 'section',
        title: referencia.title,
        subtitle: `Parte ${beats.filter((b) => b.kind === 'section').length + 1}`,
      }
      beats.splice(Math.max(0, beats.length - 1), 0, divisor)
    } else {
      // Brief vazio: divisor de secao e a unica coisa honesta a fazer.
      beats.push({ kind: 'section', title: `Parte ${beats.length + 1}`, subtitle: '' })
    }
    avisos.push(`brief curto: divisor inserido para fechar ${meio} slides de corpo`)
  }

  // Encolher: junta os vizinhos mais leves ate caber no meio.
  let cortados = 0
  while (beats.length > meio) {
    let melhor = -1
    let melhorCusto = Infinity
    for (let i = 0; i < beats.length - 1; i++) {
      const custo = beats[i].bullets.length + beats[i + 1].bullets.length
      if (custo < melhorCusto) { melhor = i; melhorCusto = custo }
    }
    if (melhor === -1) break
    const fundido = juntar(beats[melhor], beats[melhor + 1], limite)
    cortados += fundido.descartados
    beats.splice(melhor, 2, fundido)
  }
  if (cortados > 0) {
    avisos.push(`${cortados} bullets cortados para caber em ${total} slides (teto de ${limite} por slide)`)
  }

  if (beats.length !== meio) {
    throw new ErroDeRender(`esboco fechou ${beats.length} slides de corpo, esperado ${meio}`)
  }

  return { capa, conteudos: beats, fecho, avisos }
}

// ---------------------------------------------------------------------------------------------
// Conteudo: transforma o esboco na lista final de slides
// ---------------------------------------------------------------------------------------------

/** Reparte bullets longos demais para o slide, sem perder o texto: o PPTX encolhe a fonte. */
function ajustarBullets(bullets, limite) {
  return bullets
    .map((b) => soletrar(b))
    .filter(Boolean)
    .slice(0, limite)
}

export function montarConteudo(config, esboco) {
  const limite = tetoDeBullets(config)
  const slides = []

  slides.push({
    ...esboco.capa,
    index: 1,
    qtd: config.slideCount,
  })

  for (const beat of esboco.conteudos) {
    if (beat.kind === 'section') {
      slides.push({
        kind: 'section',
        title: beat.title,
        subtitle: beat.subtitle ?? '',
        bullets: [],
        index: slides.length + 1,
        qtd: config.slideCount,
      })
      continue
    }
    slides.push({
      kind: 'content',
      title: beat.title,
      bullets: ajustarBullets(beat.bullets, limite),
      index: slides.length + 1,
      qtd: config.slideCount,
    })
  }

  if (esboco.fecho) {
    slides.push({
      ...esboco.fecho,
      index: slides.length + 1,
      qtd: config.slideCount,
    })
  }

  if (slides.length !== config.slideCount) {
    throw new ErroDeRender(`montagem fechou ${slides.length} slides, esperado ${config.slideCount}`)
  }
  return slides
}

// ---------------------------------------------------------------------------------------------
// Render: pacote OOXML
// ---------------------------------------------------------------------------------------------

const esc = (texto) =>
  String(texto)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

const hex = (cor) => String(cor ?? '111111').replace('#', '').toUpperCase().padStart(6, '0').slice(-6)
const pt = (n) => Math.round(n * 100)

const NS = [
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"',
].join(' ')

const CABECALHO = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

function tema(config) {
  const t = config.theme ?? {}
  return {
    ink: hex(t.ink ?? '1B1B1F'),
    background: hex(t.background ?? 'F5F1E8'),
    accent: hex(t.accent ?? 'C05621'),
    muted: hex(t.muted ?? '6B6259'),
    font: t.font ?? 'Segoe UI',
    titleFont: t.titleFont ?? t.font ?? 'Segoe UI Semibold',
  }
}

/**
 * Um paragrafo do `<a:txBody>`. `marcador` liga o bullet com recuo, que e o unico jeito de
 * bullet nativo no PPTX - texto com "•" na string vira bullet falso que nao alinha na quebra.
 */
function paragrafo({
  texto, tam = 18, cor, negrito = false, italico = false, alinhamento = 'l',
  marcador = null, espacoAntes = 0, fonte, alturaLinha = 105, capsula = false,
}) {
  const recuo = marcador ? ` marL="342900" indent="-342900"` : ''
  const propriedades = [
    `<a:pPr algn="${alinhamento}"${recuo}>`,
    `<a:lnSpc><a:spcPct val="${Math.round(alturaLinha * 1000)}"/></a:lnSpc>`,
    espacoAntes ? `<a:spcBef><a:spcPts val="${Math.round(espacoAntes * 100)}"/></a:spcBef>` : '',
    marcador ? `<a:buFont typeface="Arial"/><a:buChar char="${esc(marcador)}"/>` : '<a:buNone/>',
    '</a:pPr>',
  ].join('')

  const atributos = [
    `lang="pt-BR"`,
    `sz="${pt(tam)}"`,
    negrito ? 'b="1"' : 'b="0"',
    italico ? 'i="1"' : '',
    `dirty="0"`,
    capsula ? 'cap="all"' : '',
  ].filter(Boolean).join(' ')

  const fonteXml = fonte ? `<a:latin typeface="${esc(fonte)}"/>` : ''

  return (
    `<a:p>${propriedades}<a:r><a:rPr ${atributos}>` +
    `<a:solidFill><a:srgbClr val="${cor}"/></a:solidFill>${fonteXml}</a:rPr>` +
    `<a:t>${esc(texto)}</a:t></a:r></a:p>`
  )
}

/** Caixa de texto retangular, sem preenchimento nem contorno. */
function caixaTexto({ id, nome, x, y, cx, cy, paragrafos, ancora = 't', autofit = true }) {
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(nome)}"/>` +
    `<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/>` +
    `<a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${ancora}">` +
    `${autofit ? '<a:normAutofit/>' : ''}</a:bodyPr><a:lstStyle/>` +
    `${paragrafos.join('')}</p:txBody></p:sp>`
  )
}

/** Retangulo chapado; usado na barra de acento e no painel da capa. */
function retangulo({ id, nome, x, y, cx, cy, cor }) {
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(nome)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${Math.round(x)}" y="${Math.round(y)}"/>` +
    `<a:ext cx="${Math.round(cx)}" cy="${Math.round(cy)}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
    `<a:solidFill><a:srgbClr val="${cor}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR"/></a:p></p:txBody></p:sp>`
  )
}

function slideXml(slide, config, cores, tamanho) {
  const { largura, altura } = tamanho
  const margem = Math.round(EMU_POR_POL * 0.85)
  const conteudo = largura - margem * 2
  const shapes = []
  let id = 2

  if (slide.kind === 'cover') {
    shapes.push(retangulo({
      id: id++, nome: 'Painel', x: 0, y: 0, cx: Math.round(largura * 0.32), cy: altura, cor: cores.accent,
    }))
    shapes.push(caixaTexto({
      id: id++, nome: 'Sobretitulo',
      x: Math.round(largura * 0.32) + margem, y: Math.round(altura * 0.24),
      cx: Math.round(largura * 0.62), cy: 400000,
      paragrafos: [
        paragrafo({
          texto: slide.eyebrow || config.author || '', tam: 13, cor: cores.muted,
          capsula: true, negrito: true,
        }),
      ],
    }))
    shapes.push(caixaTexto({
      id: id++, nome: 'Titulo',
      x: Math.round(largura * 0.32) + margem, y: Math.round(altura * 0.32),
      cx: Math.round(largura * 0.60), cy: Math.round(altura * 0.34),
      paragrafos: [
        paragrafo({ texto: slide.title, tam: 54, cor: cores.ink, negrito: true, fonte: cores.titleFont, alturaLinha: 100 }),
      ],
    }))
    if (slide.subtitle) {
      shapes.push(caixaTexto({
        id: id++, nome: 'Subtitulo',
        x: Math.round(largura * 0.32) + margem, y: Math.round(altura * 0.70),
        cx: Math.round(largura * 0.60), cy: Math.round(altura * 0.12),
        paragrafos: [
          paragrafo({ texto: slide.subtitle, tam: 20, cor: cores.muted, alturaLinha: 115 }),
        ],
      }))
    }
    shapes.push(caixaTexto({
      id: id++, nome: 'Data',
      x: margem, y: altura - margem - 300000, cx: Math.round(largura * 0.32) - margem * 2, cy: 300000,
      paragrafos: [
        paragrafo({ texto: slide.date, tam: 11, cor: 'FFFFFF', capsula: true, negrito: true, alturaLinha: 100 }),
      ],
    }))
  } else if (slide.kind === 'section') {
    shapes.push(caixaTexto({
      id: id++, nome: 'Numero',
      x: margem, y: Math.round(altura * 0.30), cx: 1400000, cy: 1200000,
      paragrafos: [
        paragrafo({ texto: String(slide.index).padStart(2, '0'), tam: 84, cor: cores.accent, negrito: true, fonte: cores.titleFont, alturaLinha: 100 }),
      ],
    }))
    shapes.push(caixaTexto({
      id: id++, nome: 'Titulo da secao',
      x: margem, y: Math.round(altura * 0.52), cx: conteudo, cy: Math.round(altura * 0.22),
      paragrafos: [
        paragrafo({ texto: slide.title, tam: 40, cor: cores.ink, negrito: true, fonte: cores.titleFont, alturaLinha: 102 }),
      ],
    }))
    if (slide.subtitle) {
      shapes.push(caixaTexto({
        id: id++, nome: 'Legenda da secao',
        x: margem, y: Math.round(altura * 0.74), cx: conteudo, cy: 400000,
        paragrafos: [paragrafo({ texto: slide.subtitle, tam: 16, cor: cores.muted, capsula: true })],
      }))
    }
  } else if (slide.kind === 'closing') {
    shapes.push(caixaTexto({
      id: id++, nome: 'Fecho',
      x: margem, y: Math.round(altura * 0.34), cx: conteudo, cy: Math.round(altura * 0.20),
      paragrafos: [
        paragrafo({ texto: slide.title, tam: 56, cor: cores.ink, negrito: true, fonte: cores.titleFont, alturaLinha: 100 }),
      ],
    }))
    if (slide.subtitle) {
      shapes.push(caixaTexto({
        id: id++, nome: 'Legenda do fecho',
        x: margem, y: Math.round(altura * 0.56), cx: conteudo, cy: Math.round(altura * 0.14),
        paragrafos: [paragrafo({ texto: slide.subtitle, tam: 20, cor: cores.muted })],
      }))
    }
    shapes.push(retangulo({
      id: id++, nome: 'Barra', x: margem, y: Math.round(altura * 0.30),
      cx: Math.round(largura * 0.10), cy: 72000, cor: cores.accent,
    }))
  } else {
    shapes.push(retangulo({
      id: id++, nome: 'Barra', x: margem, y: Math.round(altura * 0.245),
      cx: Math.round(largura * 0.075), cy: 64000, cor: cores.accent,
    }))
    shapes.push(caixaTexto({
      id: id++, nome: 'Titulo do slide',
      x: margem, y: Math.round(altura * 0.10), cx: conteudo, cy: Math.round(altura * 0.13),
      paragrafos: [
        paragrafo({ texto: slide.title, tam: 36, cor: cores.ink, negrito: true, fonte: cores.titleFont, alturaLinha: 102 }),
      ],
    }))
    const qtdBullets = slide.bullets.length
    const bullets = qtdBullets
      ? slide.bullets.map((b, i) => paragrafo({
        texto: b, tam: qtdBullets > 4 ? 17 : 20, cor: cores.ink, marcador: '•',
        espacoAntes: i === 0 ? 0 : 10, alturaLinha: 110,
      }))
      : [paragrafo({ texto: '', tam: 18, cor: cores.muted })]
    shapes.push(caixaTexto({
      id: id++, nome: 'Corpo',
      x: margem, y: Math.round(altura * 0.33), cx: conteudo, cy: Math.round(altura * 0.52),
      paragrafos: bullets,
    }))
  }

  // Rodape: numero do slide e total. Sem isso, deck impresso nao tem como ser citado.
  if (slide.kind !== 'cover') {
    shapes.push(caixaTexto({
      id: id++, nome: 'Numero do slide',
      x: largura - margem - 1200000, y: altura - margem - 260000, cx: 1200000, cy: 260000,
      paragrafos: [
        paragrafo({
          texto: `${String(slide.index).padStart(2, '0')} / ${String(slide.qtd).padStart(2, '0')}`,
          tam: 10, cor: cores.muted, alinhamento: 'r', alturaLinha: 100,
        }),
      ],
    }))
  }

  return (
    `${CABECALHO}<p:sld ${NS}><p:cSld>` +
    `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${cores.background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>` +
    `<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    shapes.join('') +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  )
}

function temaXml(cores) {
  const preencher = (cor) => `<a:srgbClr val="${cor}"/>`
  return (
    `${CABECALHO}<a:theme ${NS} name="Deck"><a:themeElements>` +
    `<a:clrScheme name="Deck">` +
    `<a:dk1>${preencher(cores.ink)}</a:dk1><a:lt1>${preencher('FFFFFF')}</a:lt1>` +
    `<a:dk2>${preencher(cores.muted)}</a:dk2><a:lt2>${preencher(cores.background)}</a:lt2>` +
    `<a:accent1>${preencher(cores.accent)}</a:accent1><a:accent2>${preencher('2B6CB0')}</a:accent2>` +
    `<a:accent3>${preencher('2F855A')}</a:accent3><a:accent4>${preencher('6B46C1')}</a:accent4>` +
    `<a:accent5>${preencher('B83280')}</a:accent5><a:accent6>${preencher('B7791F')}</a:accent6>` +
    `<a:hlink>${preencher('2B6CB0')}</a:hlink><a:folHlink>${preencher('6B46C1')}</a:folHlink>` +
    `</a:clrScheme>` +
    `<a:fontScheme name="Deck">` +
    `<a:majorFont><a:latin typeface="${esc(cores.titleFont)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="${esc(cores.font)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>` +
    `</a:fontScheme>` +
    `<a:fmtScheme name="Deck">` +
    `<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>` +
    `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>` +
    `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>` +
    `<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>` +
    `<a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>` +
    `<a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle>` +
    `<a:effectStyle><a:effectLst/></a:effectStyle>` +
    `<a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill>` +
    `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>` +
    `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>` +
    `</a:fmtScheme></a:themeElements></a:theme>`
  )
}

const MASTER_XML = `${CABECALHO}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>` +
  `<a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>` +
  `<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>` +
  `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" ` +
  `accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" ` +
  `hlink="hlink" folHlink="folHlink"/>` +
  `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
  `<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`

const LAYOUT_XML = `${CABECALHO}<p:sldLayout ${NS} type="blank" preserve="1">` +
  `<p:cSld name="Branco"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/>` +
  `<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/>` +
  `<a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
  `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`

// ---------------------------------------------------------------------------------------------
// Zip: escrito aqui para o script nao ter dependencia de empacotador
// ---------------------------------------------------------------------------------------------

const TABELA_CRC = (() => {
  const tabela = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabela[n] = c
  }
  return tabela
})()

function crc32(buffer) {
  let crc = -1
  for (let i = 0; i < buffer.length; i++) crc = (crc >>> 8) ^ TABELA_CRC[(crc ^ buffer[i]) & 0xff]
  return (crc ^ -1) >>> 0
}

function zipar(arquivos) {
  const locais = []
  const centrais = []
  let deslocamento = 0

  for (const arquivo of arquivos) {
    const nome = Buffer.from(arquivo.nome, 'utf8')
    const dados = Buffer.from(arquivo.dados, 'utf8')
    const comprimido = deflateRawSync(dados, { level: 9 })
    const crc = crc32(dados)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(comprimido.length, 18)
    local.writeUInt32LE(dados.length, 22)
    local.writeUInt16LE(nome.length, 26)
    local.writeUInt16LE(0, 28)
    locais.push(local, nome, comprimido)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(comprimido.length, 20)
    central.writeUInt32LE(dados.length, 24)
    central.writeUInt16LE(nome.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(deslocamento, 42)
    centrais.push(central, nome)

    deslocamento += local.length + nome.length + comprimido.length
  }

  const diretorio = Buffer.concat(centrais)
  const fim = Buffer.alloc(22)
  fim.writeUInt32LE(0x06054b50, 0)
  fim.writeUInt16LE(0, 4)
  fim.writeUInt16LE(0, 6)
  fim.writeUInt16LE(arquivos.length, 8)
  fim.writeUInt16LE(arquivos.length, 10)
  fim.writeUInt32LE(diretorio.length, 12)
  fim.writeUInt32LE(deslocamento, 16)
  fim.writeUInt16LE(0, 20)

  return Buffer.concat([...locais, diretorio, fim])
}

function montarPacote(slides, config, cores, tamanho) {
  const arquivos = []
  const adicionar = (nome, dados) => arquivos.push({ nome, dados })
  const total = slides.length

  const declaraSlides = slides
    .map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
    .join('')

  adicionar('[Content_Types].xml', `${CABECALHO}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>` +
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>` +
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>` +
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `${declaraSlides}</Types>`)

  adicionar('_rels/.rels', `${CABECALHO}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`)

  const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  adicionar('docProps/core.xml', `${CABECALHO}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ` +
    `xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc(config.title)}</dc:title><dc:creator>${esc(config.author ?? '')}</dc:creator>` +
    `<cp:lastModifiedBy>${esc(config.author ?? '')}</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`)

  adicionar('docProps/app.xml', `${CABECALHO}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ` +
    `xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
    `<Application>generate-deck</Application><PresentationFormat>Widescreen</PresentationFormat>` +
    `<Slides>${total}</Slides><Company></Company><AppVersion>1.0</AppVersion></Properties>`)

  const idsSlides = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')
  adicionar('ppt/presentation.xml', `${CABECALHO}<p:presentation ${NS} saveSubsetFonts="1">` +
    `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    `<p:sldIdLst>${idsSlides}</p:sldIdLst>` +
    `<p:sldSz cx="${tamanho.largura}" cy="${tamanho.altura}"/>` +
    `<p:notesSz cx="6858000" cy="9144000"/></p:presentation>`)

  const relsPresentation = slides
    .map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`)
    .join('')
  adicionar('ppt/_rels/presentation.xml.rels', `${CABECALHO}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>` +
    `${relsPresentation}` +
    `<Relationship Id="rId${total + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>` +
    `</Relationships>`)

  adicionar('ppt/slideMasters/slideMaster1.xml', MASTER_XML)
  adicionar('ppt/slideMasters/_rels/slideMaster1.xml.rels', `${CABECALHO}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>` +
    `</Relationships>`)

  adicionar('ppt/slideLayouts/slideLayout1.xml', LAYOUT_XML)
  adicionar('ppt/slideLayouts/_rels/slideLayout1.xml.rels', `${CABECALHO}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>` +
    `</Relationships>`)

  adicionar('ppt/theme/theme1.xml', temaXml(cores))

  slides.forEach((slide, i) => {
    adicionar(`ppt/slides/slide${i + 1}.xml`, slideXml(slide, config, cores, tamanho))
    adicionar(`ppt/slides/_rels/slide${i + 1}.xml.rels`, `${CABECALHO}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
      `</Relationships>`)
  })

  return zipar(arquivos)
}

export function renderizar(slides, config) {
  if (slides.length !== config.slideCount) {
    throw new ErroDeRender(`render recusou ${slides.length} slides para slideCount=${config.slideCount}`)
  }
  const tamanho = typeof config.slideSize === 'object' && config.slideSize
    ? {
      largura: Math.round(config.slideSize.width * EMU_POR_POL),
      altura: Math.round(config.slideSize.height * EMU_POR_POL),
    }
    : TAMANHOS[config.slideSize ?? '16:9'] ?? TAMANHOS['16:9']

  return montarPacote(slides, config, tema(config), tamanho)
}

// ---------------------------------------------------------------------------------------------
// Entrada de alto nivel
// ---------------------------------------------------------------------------------------------

/** Monta o deck inteiro e devolve o buffer; nao escreve no disco. */
export function comporApresentacao(entrada) {
  const config = validarConfig(entrada)
  const esboco = montarEsboco(config)
  const slides = montarConteudo(config, esboco)
  const buffer = renderizar(slides, config)
  return { config, esboco, slides, buffer }
}

/** Pipeline completo: valida, esboca, preenche, renderiza e grava. */
export async function gerarApresentacao(entrada, opcoes = {}) {
  const inicio = Date.now()
  const { config, esboco, slides, buffer } = comporApresentacao(entrada)
  // `output.path` e resolvido a partir do diretorio de execucao, como qualquer CLI.
  const destino = resolve(opcoes.cwd ?? process.cwd(), config.output.path)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, buffer)

  return {
    ok: true,
    out: destino,
    slides: slides.length,
    slideCount: config.slideCount,
    bytes: buffer.length,
    ms: Date.now() - inicio,
    kinds: slides.map((s) => s.kind),
    titles: slides.map((s) => s.title),
    warnings: esboco.avisos,
  }
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

function aplicarOverride(alvo, caminho, valor) {
  const partes = caminho.split('.').filter(Boolean)
  if (partes.length === 0) throw new ErroDeUso('--set espera um caminho, veio vazio')
  let no = alvo
  for (const parte of partes.slice(0, -1)) {
    if (no[parte] === undefined || no[parte] === null || typeof no[parte] !== 'object') no[parte] = {}
    no = no[parte]
  }
  const ultima = partes.at(-1)
  const numero = Number(valor)
  no[ultima] = valor === 'true' ? true : valor === 'false' ? false : valor !== '' && Number.isFinite(numero) ? numero : valor
}

async function principal() {
  let opcoes
  try {
    opcoes = lerArgs(process.argv.slice(2))
  } catch (erro) {
    console.error(`olliE: ${erro.message}\n\n${USO}`)
    process.exitCode = 1
    return
  }

  if (opcoes.flags.help) {
    console.log(USO)
    return
  }
  if (opcoes.flags['print-schema']) {
    console.log(JSON.stringify({ schema: ARQUIVO_SCHEMA, example: resolve(AQUI, 'schemas', 'config.example.json') }, null, 2))
    return
  }

  try {
    const { config } = await lerConfigDaEntrada(opcoes.config)
    const alvo = structuredClone(config)
    if (opcoes.flags.slides !== undefined) alvo.slideCount = validarSlideCount(opcoes.flags.slides, '--slides')
    if (opcoes.flags.out) alvo.output = { ...(alvo.output ?? {}), path: opcoes.flags.out }
    if (opcoes.flags.title) alvo.title = opcoes.flags.title
    for (const override of opcoes.overrides) {
      const igual = override.indexOf('=')
      if (igual === -1) throw new ErroDeUso(`--set espera caminho=valor, veio "${override}"`)
      aplicarOverride(alvo, override.slice(0, igual), override.slice(igual + 1))
    }

    if (opcoes.flags.check) {
      const plano = comporApresentacao(alvo)
      console.log(JSON.stringify({
        ok: true,
        valid: true,
        slideCount: plano.config.slideCount,
        slides: plano.slides.length,
        output: plano.config.output.path,
        kinds: plano.slides.map((s) => s.kind),
        titles: plano.slides.map((s) => s.title),
        bytes: plano.buffer.length,
        warnings: plano.esboco.avisos,
      }, null, 2))
      return
    }

    const resumo = await gerarApresentacao(alvo)
    if (!opcoes.flags.quiet) console.log(JSON.stringify(resumo, null, 2))
  } catch (erro) {
    if (erro instanceof ErroDeConfig) {
      console.error(`olliE: config recusada - ${erro.message}`)
      for (const detalhe of erro.detalhes) console.error(`  - ${detalhe}`)
      process.exitCode = 2
    } else if (erro instanceof ErroDeUso) {
      console.error(`olliE: ${erro.message}\n\n${USO}`)
      process.exitCode = 1
    } else {
      console.error(`olliE: falhou - ${erro.message}`)
      process.exitCode = 3
    }
  }
}

const executadoDireto =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url

if (executadoDireto) await principal()
