#!/usr/bin/env node
// generate-mockup.mjs — compõe um mockup (identidade + frase + figura) num PNG.
//
// Pipeline, in order:
//   1. validate the JSON with AJV against `schemas/config.json`;
//   2. paint the background (solid, gradient or a photo with overlay);
//   3. rasterise the figure, the copy and the logo as transparent layers;
//   4. build each layer's drop shadow from its own alpha channel;
//   5. composite everything once and encode an optimised PNG.
//
// Text is laid out by measurement, not by guesswork: every candidate line is rendered by the
// same rasteriser (sharp → librsvg → installed fonts) and trimmed, so the wrap matches the
// pixels that end up in the file. `sharp` already ships with fchat and `imagemin` is optional —
// when it is installed, its pngquant pass runs after sharp's own quantiser; when it is not, the
// sharp output is the output.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, extname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import Ajv from 'ajv'

const AQUI = dirname(fileURLToPath(import.meta.url))
const ARQUIVO_SCHEMA = resolve(AQUI, 'schemas', 'config.json')

// librsvg puts the baseline at `y`; 0.82 of the size is the ascent of the fonts we ship with.
const RAZAO_ASCENDENTE = 0.82
const RAZAO_DESCENDENTE = 0.24

class ErroDeUso extends Error {}
class ErroDeConfig extends Error {
  constructor(mensagem, detalhes = []) {
    super(mensagem)
    this.detalhes = detalhes
  }
}

// ---------------------------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------------------------

const USO = `generate-mockup — compõe um PNG a partir de um JSON validado

Uso:
  node tools/mockup/generate-mockup.mjs --config mockup.json
  node tools/mockup/generate-mockup.mjs --config - < mockup.json
  node tools/mockup/generate-mockup.mjs mockup.json --out out/peca.png

Flags:
  --config <arquivo|->    JSON de entrada (posicional também serve; "-" lê a stdin)
  --out <arquivo>         sobrescreve output.path
  --width, --height <n>   dimensões em pixels
  --headline <texto>      frase principal
  --subhead <texto>       frase de apoio
  --bg <cor>              fundo sólido (#hex ou @paleta)
  --font <família>        família tipográfica da frase
  --logo <arquivo>        logotipo (SVG ou PNG transparente)
  --figure <arquivo>      figura (SVG, ícone ou PNG recortado)
  --padding <n>           padding seguro uniforme
  --shadow / --no-shadow  liga ou desliga a profundidade
  --optimize/--no-optimize
  --set a.b=c             sobrescreve qualquer campo aninhado (repetível)
  --check                 valida e imprime o plano, sem renderizar
  --print-schema          imprime o caminho do schema e do exemplo
  --quiet                 não imprime o resumo JSON
  -h, --help              esta ajuda

Saída: PNG otimizado + resumo JSON em stdout. Códigos: 0 ok, 1 uso, 2 config, 3 render.
`

function lerArgs(argv) {
  const opcoes = { flags: {}, overrides: [], config: null }
  const booleanas = new Set([
    'shadow', 'no-shadow', 'optimize', 'no-optimize', 'quiet', 'help', 'print-schema', 'check',
  ])
  const conhecidas = new Set([
    ...booleanas, 'config', 'set', 'out', 'width', 'height', 'headline', 'subhead', 'font',
    'bg', 'logo', 'figure', 'padding',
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
      if (embutido !== undefined) throw new ErroDeUso(`--${nome} não aceita valor`)
      opcoes.flags[nome] = true
      continue
    }
    const valor = embutido ?? argv[++i]
    if (valor === undefined) throw new ErroDeUso(`--${nome} precisa de um valor`)

    if (nome === 'config') opcoes.config = valor
    else if (nome === 'set') opcoes.overrides.push(valor)
    else opcoes.flags[nome] = valor
  }
  return opcoes
}

function aplicarOverride(config, caminho, valorBruto) {
  const partes = caminho.split('.').filter(Boolean)
  if (!partes.length) throw new ErroDeUso(`--set vazio`)
  let alvo = config
  for (const parte of partes.slice(0, -1)) {
    if (typeof alvo[parte] !== 'object' || alvo[parte] === null) alvo[parte] = {}
    alvo = alvo[parte]
  }
  let valor = valorBruto
  if (/^-?\d+(\.\d+)?$/.test(valorBruto)) valor = Number(valorBruto)
  else if (valorBruto === 'true' || valorBruto === 'false') valor = valorBruto === 'true'
  else if (valorBruto === 'null') valor = null
  alvo[partes.at(-1)] = valor
}

function flagsParaConfig(config, flags) {
  const numero = (nome, campo, alvo = config) => {
    if (flags[nome] === undefined) return
    const n = Number(flags[nome])
    if (!Number.isFinite(n)) throw new ErroDeUso(`--${nome} espera um número`)
    alvo[campo] = n
  }

  numero('width', 'width')
  numero('height', 'height')
  if (flags.out) config.output = { ...(config.output ?? {}), path: flags.out }
  if (flags.headline) config.headline = { ...(config.headline ?? {}), text: flags.headline }
  if (flags.subhead) config.subhead = { ...(config.subhead ?? {}), text: flags.subhead }
  if (flags.font && config.headline) config.headline.font = flags.font
  if (flags.bg) config.background = { ...(config.background ?? {}), type: 'solid', color: flags.bg }
  if (flags.logo) config.logo = { ...(config.logo ?? {}), src: flags.logo }
  if (flags.figure) config.figure = { ...(config.figure ?? {}), src: flags.figure }
  if (flags.padding !== undefined) {
    const n = Number(flags.padding)
    if (!Number.isFinite(n) || n < 0) throw new ErroDeUso('--padding espera um inteiro >= 0')
    config.padding = Math.round(n)
  }
  if (flags.shadow) config.shadow = { ...(config.shadow ?? {}), enabled: true }
  if (flags['no-shadow']) config.shadow = { ...(config.shadow ?? {}), enabled: false }
  if (flags.optimize) config.output = { ...(config.output ?? {}), optimize: true }
  if (flags['no-optimize']) config.output = { ...(config.output ?? {}), optimize: false }
}

// ---------------------------------------------------------------------------------------------
// Validação e normalização
// ---------------------------------------------------------------------------------------------

function validarComSchema(bruto) {
  const schema = JSON.parse(readFileSync(ARQUIVO_SCHEMA, 'utf8'))
  const ajv = new Ajv({ allErrors: true, useDefaults: true, jsonPointers: true })
  const valida = ajv.compile(schema)
  const copia = structuredClone(bruto)

  if (!valida(copia)) {
    const detalhes = (valida.errors ?? []).map((e) => `${e.dataPath || '(raiz)'} ${e.message}`)
    throw new ErroDeConfig('config inválido', detalhes)
  }
  return copia
}

function paddingDe(valor) {
  if (typeof valor === 'number') return { top: valor, right: valor, bottom: valor, left: valor }
  return {
    top: valor?.top ?? 64,
    right: valor?.right ?? 64,
    bottom: valor?.bottom ?? 64,
    left: valor?.left ?? 64,
  }
}

function normalizar(config) {
  const saida = { ...config }
  if (!saida.palette) {
    saida.palette = { ink: '#111111', surface: '#ffffff', accent: '#666666' }
  }
  saida.padding = paddingDe(saida.padding)
  saida.copy = {
    anchor: saida.copy?.anchor ?? 'left',
    vertical: saida.copy?.vertical ?? 'middle',
    width: saida.copy?.width ?? 'auto',
    gap: saida.copy?.gap ?? 24,
  }
  saida.background = saida.background ?? { type: 'solid' }
  saida.output = {
    path: saida.output?.path ?? 'out/mockup.png',
    optimize: saida.output?.optimize ?? true,
    quality: saida.output?.quality ?? 90,
    colours: saida.output?.colours ?? 256,
  }
  if (saida.shadow) {
    saida.shadow = {
      enabled: saida.shadow.enabled ?? true,
      color: saida.shadow.color ?? '#000000',
      opacity: saida.shadow.opacity ?? 0.18,
      blur: saida.shadow.blur ?? 16,
      offsetX: saida.shadow.offsetX ?? 0,
      offsetY: saida.shadow.offsetY ?? 12,
    }
  }
  return saida
}

function checarLimites(config) {
  const { width, height, padding: p } = config
  const erros = []

  if (p.left + p.right >= width) erros.push(`padding horizontal (${p.left}+${p.right}) consome a largura ${width}`)
  if (p.top + p.bottom >= height) erros.push(`padding vertical (${p.top}+${p.bottom}) consome a altura ${height}`)

  const confereTexto = (bloco, nome) => {
    if (!bloco) return
    if (bloco.size > height / 2) erros.push(`${nome}.size ${bloco.size} é maior que metade da altura`)
    if (bloco.maxLines < 1) erros.push(`${nome}.maxLines precisa ser >= 1`)
  }
  confereTexto(config.headline, 'headline')
  confereTexto(config.subhead, 'subhead')

  if (config.logo && (config.logo.width ?? 180) > width - p.left - p.right) {
    erros.push(`logo.width maior que a área segura`)
  }
  if (config.figure && (config.figure.width ?? 0) > width) {
    erros.push(`figure.width maior que a largura do canvas`)
  }
  if (erros.length) throw new ErroDeConfig('config inválido para estas dimensões', erros)
}

// ---------------------------------------------------------------------------------------------
// Cores e caminhos
// ---------------------------------------------------------------------------------------------

function corParaRgba(hex) {
  let h = String(hex).replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (h.length === 8) {
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      alpha: parseInt(h.slice(6, 8), 16) / 255,
    }
  }
  if (h.length !== 6) throw new ErroDeConfig(`cor inválida: ${hex}`)
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
    alpha: 1,
  }
}

function resolverCor(valor, palette) {
  if (!valor) throw new ErroDeConfig('cor ausente')
  if (!valor.startsWith('@')) return valor
  const nome = valor.slice(1)
  const achado = Array.isArray(palette) ? palette[Number(nome)] : palette?.[nome]
  if (!achado) throw new ErroDeConfig(`cor ${valor} não existe na paleta`)
  return achado
}

function resolverCaminho(src, baseDir) {
  if (isAbsolute(src)) return src
  const noConfig = resolve(baseDir, src)
  if (existsSync(noConfig)) return noConfig
  const noCwd = resolve(process.cwd(), src)
  if (existsSync(noCwd)) return noCwd
  return noConfig
}

const escaparXml = (texto) =>
  String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// ---------------------------------------------------------------------------------------------
// Tipografia: estilo, medida e quebra de linha
// ---------------------------------------------------------------------------------------------

function estiloDe(bloco, palette, padrao = {}) {
  return {
    family: bloco.font ?? padrao.font ?? 'Segoe UI, Arial, sans-serif',
    size: bloco.size ?? padrao.size ?? 72,
    weight: bloco.weight ?? padrao.weight ?? 700,
    italic: Boolean(bloco.italic),
    letterSpacing: bloco.letterSpacing ?? 0,
    lineHeight: Math.max(0.9, bloco.lineHeight ?? 1.1),
    align: bloco.align ?? padrao.align ?? 'left',
    uppercase: Boolean(bloco.uppercase),
    maxLines: bloco.maxLines ?? 3,
    color: resolverCor(bloco.color ?? padrao.color ?? '#111111', palette),
  }
}

const CACHE_MEDIDA = new Map()

function svgDeLinha(texto, estilo, x, y, anchor) {
  const familia = escaparXml(estilo.family)
  const italico = estilo.italic ? ' font-style="italic"' : ''
  const espaco = estilo.letterSpacing ? ` letter-spacing="${estilo.letterSpacing}"` : ''
  return (
    `<text x="${x}" y="${y}" text-anchor="${anchor}"` +
    ` font-family="${familia}" font-size="${estilo.size}" font-weight="${estilo.weight}"${italico}${espaco}` +
    ` fill="${estilo.color}">${escaparXml(texto)}</text>`
  )
}

/** Width of a rendered line in pixels, measured by the same renderer that draws it. */
async function medirTexto(texto, estilo) {
  if (!texto) return 0
  const chave = [estilo.family, estilo.weight, estilo.italic, estilo.size, estilo.letterSpacing, texto].join('\u0000')
  const guardada = CACHE_MEDIDA.get(chave)
  if (guardada !== undefined) return guardada

  const largura = Math.max(
    8,
    Math.ceil(texto.length * (estilo.size * 0.75 + Math.max(0, estilo.letterSpacing)) + estilo.size * 2),
  )
  const altura = Math.ceil(estilo.size * 3)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}">` +
    svgDeLinha(texto, estilo, 4, Math.ceil(estilo.size * 2), 'start') +
    `</svg>`

  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true })
  const medida = info.width
  CACHE_MEDIDA.set(chave, medida)
  return medida
}

/** Breaks a word that cannot fit, so a long URL never overflows the copy box. */
async function fatiarPalavra(palavra, limite, estilo) {
  const pedacos = []
  let atual = ''
  for (const caractere of palavra) {
    const tentativa = atual + caractere
    if (atual && (await medirTexto(tentativa, estilo)) > limite) {
      pedacos.push(atual)
      atual = caractere
    } else {
      atual = tentativa
    }
  }
  if (atual) pedacos.push(atual)
  return pedacos
}

async function tokensDe(texto, limite, estilo) {
  const tokens = []
  const palavras = String(texto).split(/\s+/).filter(Boolean)

  for (const palavra of palavras) {
    if ((await medirTexto(palavra, estilo)) <= limite) {
      tokens.push({ texto: palavra, colado: false })
      continue
    }
    const pedacos = await fatiarPalavra(palavra, limite, estilo)
    pedacos.forEach((pedaco, i) => tokens.push({ texto: pedaco, colado: i > 0 }))
  }
  return tokens
}

function juntarTokens(tokens) {
  return tokens.map((t, i) => (i === 0 || t.colado ? t.texto : ` ${t.texto}`)).join('')
}

async function quebrarLinhas(texto, limite, estilo) {
  const tokens = await tokensDe(texto, limite, estilo)
  const linhas = []
  let atual = []

  for (const token of tokens) {
    const candidato = [...atual, token]
    if (!atual.length || (await medirTexto(juntarTokens(candidato), estilo)) <= limite) {
      atual = candidato
    } else {
      linhas.push(juntarTokens(atual))
      atual = [token]
    }
  }
  if (atual.length) linhas.push(juntarTokens(atual))
  return linhas
}

/** Cuts the overflow into an ellipsis, using binary search instead of one render per character. */
async function encurtarComReticencias(texto, limite, estilo) {
  if ((await medirTexto(`${texto}…`, estilo)) <= limite) return `${texto}…`

  let baixo = 0
  let alto = texto.length
  while (baixo < alto) {
    const meio = Math.ceil((baixo + alto) / 2)
    const recorte = texto.slice(0, meio).trimEnd()
    if (recorte && (await medirTexto(`${recorte}…`, estilo)) <= limite) baixo = meio
    else alto = meio - 1
  }
  return `${texto.slice(0, baixo).trimEnd()}…`
}

// ---------------------------------------------------------------------------------------------
// Camadas de texto
// ---------------------------------------------------------------------------------------------

async function montarBlocoTexto(bloco, largura, palette) {
  const estilo = estiloDe(bloco, palette)
  const texto = estilo.uppercase ? bloco.text.toUpperCase() : bloco.text
  let linhas = await quebrarLinhas(texto, largura, estilo)
  const avisos = []

  if (linhas.length > estilo.maxLines) {
    avisos.push(`"${bloco.text.slice(0, 40)}" cortado em ${estilo.maxLines} linha(s)`)
    const mantidas = linhas.slice(0, estilo.maxLines - 1)
    const resto = linhas.slice(estilo.maxLines - 1).join(' ')
    linhas = [...mantidas, await encurtarComReticencias(resto, largura, estilo)]
  }

  const passo = Math.round(estilo.size * estilo.lineHeight)
  const altura = Math.ceil(passo * linhas.length + estilo.size * RAZAO_DESCENDENTE)
  const anchor = estilo.align === 'center' ? 'middle' : estilo.align === 'right' ? 'end' : 'start'
  const x = estilo.align === 'center' ? largura / 2 : estilo.align === 'right' ? largura : 0

  const corpo = linhas
    .map((linha, i) => svgDeLinha(linha, estilo, x, Math.round(estilo.size * RAZAO_ASCENDENTE + i * passo), anchor))
    .join('')

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}">${corpo}</svg>`

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer()
  return { buffer, largura, altura, linhas, estilo, avisos }
}

// ---------------------------------------------------------------------------------------------
// Assets, sombras e composição
// ---------------------------------------------------------------------------------------------

async function prepararAsset(src, { width, height, fit = 'contain', tint, opacity = 1, palette }) {
  const caminho = src
  const dados = readFileSync(caminho)
  const svg = extname(caminho).toLowerCase() === '.svg'

  let img = sharp(dados, svg ? { density: 384 } : undefined)
  const meta = await img.metadata()
  const proporcao = (meta.width ?? 1) / (meta.height ?? 1)

  let alvoW = width
  let alvoH = height
  if (!alvoW && !alvoH) alvoW = 360
  if (!alvoW) alvoW = Math.round(alvoH * proporcao)
  if (!alvoH) alvoH = Math.round(alvoW / proporcao)

  let escala
  if (fit === 'cover') {
    // Cover: fill the box, then crop the excess from the centre.
    escala = Math.max(alvoW / meta.width, alvoH / meta.height)
    img = img.resize({ width: Math.round(meta.width * escala), height: Math.round(meta.height * escala), fit: 'fill' })
    const fim = await img.png().toBuffer({ resolveWithObject: true })
    const corteW = Math.min(fim.info.width, alvoW)
    const corteH = Math.min(fim.info.height, alvoH)
    img = sharp(fim.data).extract({
      left: Math.floor((fim.info.width - corteW) / 2),
      top: Math.floor((fim.info.height - corteH) / 2),
      width: corteW,
      height: corteH,
    })
  } else {
    img = img.resize({ width: alvoW, height: alvoH, fit: 'inside', withoutEnlargement: false })
  }

  if (tint) img = img.tint(resolverCor(tint, palette))
  let buffer = await img.png().toBuffer()
  if (opacity < 1) {
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * opacity)
    buffer = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
  }

  const final = await sharp(buffer).metadata()
  return { buffer, largura: final.width, altura: final.height }
}

async function sombraDaCamada(buffer, cfg, palette) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const cor = corParaRgba(resolverCor(cfg.color ?? '#000000', palette))
  const opacidade = cfg.opacity ?? 0.18
  const sigma = Math.max(0.3, (cfg.blur ?? 16) / 2)
  const deslocX = Math.round(cfg.offsetX ?? 0)
  const deslocY = Math.round(cfg.offsetY ?? 0)
  const margem = Math.ceil(sigma * 3 + Math.max(Math.abs(deslocX), Math.abs(deslocY)) + 2)

  const largura = info.width + margem * 2
  const altura = info.height + margem * 2
  const rgba = Buffer.alloc(largura * altura * 4)

  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const origem = (y * info.width + x) * 4
      const alpha = data[origem + 3]
      if (!alpha) continue
      const destino = ((y + margem) * largura + (x + margem)) * 4
      rgba[destino] = cor.r
      rgba[destino + 1] = cor.g
      rgba[destino + 2] = cor.b
      rgba[destino + 3] = Math.round(alpha * opacidade * cor.alpha)
    }
  }

  const borrada = await sharp(rgba, { raw: { width: largura, height: altura, channels: 4 } })
    .blur(sigma)
    .raw()
    .toBuffer()
  const png = await sharp(borrada, { raw: { width: largura, height: altura, channels: 4 } }).png().toBuffer()

  return { buffer: png, largura, altura, margem, deslocX, deslocY }
}

/** Crops a composite input that falls outside the canvas instead of failing. */
async function encaixar(entrada, largura, altura, esquerda, topo, canvasW, canvasH) {
  const x0 = Math.max(0, esquerda)
  const y0 = Math.max(0, topo)
  const x1 = Math.min(canvasW, esquerda + largura)
  const y1 = Math.min(canvasH, topo + altura)
  if (x1 <= x0 || y1 <= y0) return null

  if (x0 === esquerda && y0 === topo && x1 === esquerda + largura && y1 === topo + altura) {
    return { input: entrada, left: esquerda, top: topo }
  }
  const recorte = await sharp(entrada)
    .extract({ left: x0 - esquerda, top: y0 - topo, width: x1 - x0, height: y1 - y0 })
    .png()
    .toBuffer()
  return { input: recorte, left: x0, top: y0 }
}

function sombraResolvida(camada, global) {
  const local = typeof camada?.shadow === 'object' && camada.shadow !== null ? camada.shadow : null
  if (camada?.shadow === false) return null

  const base = global && global.enabled !== false ? global : null
  const cfg = local ? { ...base, ...local, enabled: true } : base
  return cfg && cfg.enabled !== false ? cfg : null
}

function posicionar(anchor, area, largura, altura) {
  const partes = String(anchor ?? 'center').split('-')
  const horizontal = partes.find((p) => p === 'left' || p === 'right') ?? 'center'
  const vertical = partes.find((p) => p === 'top' || p === 'bottom') ?? 'middle'

  const x =
    horizontal === 'left' ? area.x0 : horizontal === 'right' ? area.x1 - largura : area.x0 + (area.x1 - area.x0 - largura) / 2
  const y =
    vertical === 'top' ? area.y0 : vertical === 'bottom' ? area.y1 - altura : area.y0 + (area.y1 - area.y0 - altura) / 2

  return { x: Math.round(x), y: Math.round(y) }
}

// ---------------------------------------------------------------------------------------------
// Fundo
// ---------------------------------------------------------------------------------------------

async function pintarFundo(config, palette, baseDir) {
  const { width, height } = config
  const fundo = config.background

  if (fundo.type === 'image') {
    const caminho = resolverCaminho(fundo.src, baseDir)
    let img = sharp(readFileSync(caminho)).resize(width, height, {
      fit: fundo.fit ?? 'cover',
      position: fundo.position ?? 'center',
    })
    if (fundo.blur) img = img.blur(fundo.blur)
    let buffer = await img.png().toBuffer()

    if (fundo.overlay) {
      const cor = corParaRgba(resolverCor(fundo.overlay, palette))
      const camada = { create: { width, height, channels: 4, background: cor } }
      buffer = await sharp(buffer).composite([{ input: camada, blend: 'over' }]).png().toBuffer()
    }
    return buffer
  }

  if (fundo.type === 'gradient') {
    const de = corParaRgba(resolverCor(fundo.from, palette))
    const para = corParaRgba(resolverCor(fundo.to, palette))
    const angulo = ((fundo.angle ?? 135) * Math.PI) / 180
    // CSS convention: 0° points up, 90° points right. The projection is normalised by the
    // canvas support so the two stops land exactly on the corners the angle implies.
    const dx = Math.sin(angulo)
    const dy = -Math.cos(angulo)
    const suporte = Math.abs(width * dx) + Math.abs(height * dy)
    const cx = width / 2
    const cy = height / 2
    const bayer = [
      [0, 8, 2, 10],
      [12, 4, 14, 6],
      [3, 11, 1, 9],
      [15, 7, 13, 5],
    ]
    const dados = Buffer.alloc(width * height * 4)
    let i = 0

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const projecao = ((x - cx) * dx + (y - cy) * dy) / suporte + 0.5
        const t = Math.min(1, Math.max(0, projecao))
        // One LSB of ordered dither: an 8-bit gradient across 1000 px otherwise bands.
        const ruido = bayer[y & 3][x & 3] / 16 - 0.5
        dados[i++] = Math.min(255, Math.max(0, Math.round(de.r + (para.r - de.r) * t + ruido)))
        dados[i++] = Math.min(255, Math.max(0, Math.round(de.g + (para.g - de.g) * t + ruido)))
        dados[i++] = Math.min(255, Math.max(0, Math.round(de.b + (para.b - de.b) * t + ruido)))
        dados[i++] = 255
      }
    }

    return sharp(dados, { raw: { width, height, channels: 4 } }).png().toBuffer()
  }

  const padrao = Array.isArray(palette) ? palette[0] : palette.surface
  const cor = resolverCor(fundo.color ?? padrao ?? '#ffffff', palette)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${cor}"/></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

// ---------------------------------------------------------------------------------------------
// Otimização
// ---------------------------------------------------------------------------------------------

async function tentarImagemin(buffer) {
  try {
    const { default: imagemin } = await import('imagemin')
    const { default: pngquant } = await import('imagemin-pngquant')
    return await imagemin.buffer(buffer, { plugins: [pngquant({ quality: [0.7, 0.95] })] })
  } catch {
    return null
  }
}

async function otimizarPng(buffer, config) {
  const { quality, colours } = config.output
  let atual = buffer

  if (config.output.optimize) {
    // sharp's palette encoder is pngquant's job done in-process. Full dithering matters: with
    // less than 1, a smooth gradient turns into visible diagonal bands.
    atual = await sharp(buffer)
      .png({ compressionLevel: 9, effort: 10, palette: true, quality, colours, dither: 1 })
      .toBuffer()
  }

  const viaImagemin = await tentarImagemin(atual)
  return viaImagemin && viaImagemin.length < atual.length ? viaImagemin : atual
}

// ---------------------------------------------------------------------------------------------
// Orquestração
// ---------------------------------------------------------------------------------------------

export function validarConfig(configBruto) {
  const validado = validarComSchema(configBruto)
  const config = normalizar(validado)
  checarLimites(config)
  return config
}

export async function gerarMockup(configBruto, { baseDir = process.cwd() } = {}) {
  const inicio = Date.now()
  const config = validarConfig(configBruto)

  const { width, height, padding: p, palette } = config
  const area = { x0: p.left, y0: p.top, x1: width - p.right, y1: height - p.bottom }
  const areaTotal = { x0: 0, y0: 0, x1: width, y1: height }
  const avisos = []
  const camadas = []

  const fundo = await pintarFundo(config, palette, baseDir)

  // Figure first: its width decides how much of the safe area the copy can use.
  let figura = null
  if (config.figure) {
    const src = resolverCaminho(config.figure.src, baseDir)
    const larguraAlvo = config.figure.width ?? Math.round(width * 0.3)
    const alturaAlvo = config.figure.height
    figura = await prepararAsset(src, {
      width: larguraAlvo,
      height: alturaAlvo,
      fit: config.figure.fit ?? 'contain',
      tint: config.figure.tint,
      opacity: config.figure.opacity ?? 1,
      palette,
    })
    figura.anchor = config.figure.anchor ?? 'bottom-right'
    figura.bleed = Boolean(config.figure.bleed)
    figura.pos = posicionar(figura.anchor, figura.bleed ? areaTotal : area, figura.largura, figura.altura)
  }

  // Copy box: safe area minus the figure column when the figure sits on a side.
  const figNaDireita = figura && figura.anchor.includes('right')
  const figNaEsquerda = figura && figura.anchor.includes('left')
  const colunaFigura = figura ? figura.largura + config.copy.gap : 0
  const larguraDisponivel = area.x1 - area.x0
  const larguraAuto = Math.max(
    40,
    larguraDisponivel -
      (figNaDireita || figNaEsquerda ? colunaFigura : 0),
  )
  const larguraCaixa = Math.min(
    larguraDisponivel,
    config.copy.width === 'auto' ? larguraAuto : config.copy.width,
  )
  const caixaX =
    config.copy.anchor === 'left'
      ? area.x0 + (figNaEsquerda ? colunaFigura : 0)
      : config.copy.anchor === 'right'
        ? area.x1 - larguraCaixa
        : area.x0 + (larguraDisponivel - larguraCaixa) / 2

  if (larguraCaixa < 120) avisos.push(`caixa de texto com ${Math.round(larguraCaixa)} px: a figura domina a área segura`)

  const blocos = []
  if (config.headline) {
    const bloco = await montarBlocoTexto(
      { ...config.headline, align: config.headline.align ?? config.copy.anchor },
      Math.round(larguraCaixa),
      palette,
    )
    blocos.push(bloco)
    avisos.push(...bloco.avisos)
  }
  if (config.subhead) {
    const bloco = await montarBlocoTexto(
      { ...config.subhead, align: config.subhead.align ?? config.copy.anchor },
      Math.round(larguraCaixa),
      palette,
    )
    blocos.push(bloco)
    avisos.push(...bloco.avisos)
  }

  const alturaBlocos = blocos.reduce((soma, b) => soma + b.altura, 0) + config.copy.gap * Math.max(0, blocos.length - 1)
  const blocoY =
    config.copy.vertical === 'top'
      ? area.y0
      : config.copy.vertical === 'bottom'
        ? area.y1 - alturaBlocos
        : area.y0 + (area.y1 - area.y0 - alturaBlocos) / 2

  let cursor = blocoY
  for (const bloco of blocos) {
    bloco.pos = { x: Math.round(caixaX), y: Math.round(cursor) }
    cursor += bloco.altura + config.copy.gap
  }

  // Z-order: a figure marked "below" sits under the copy; everything else keeps the classic
  // order logo → copy → figure, because the illustration is the top layer in the reference.
  const figuraAbaixo = figura && config.figure.layer === 'below'
  const figuraAcima = figura && !figuraAbaixo

  const empilhar = (camada, nome) => {
    const sombra = sombraResolvida(camada.shadowConfig, config.shadow)
    camadas.push({ ...camada, sombra, nome })
  }

  if (figuraAbaixo) empilhar({ buffer: figura.buffer, largura: figura.largura, altura: figura.altura, pos: figura.pos, shadowConfig: config.figure }, 'figure')

  let logo = null
  if (config.logo) {
    const src = resolverCaminho(config.logo.src, baseDir)
    logo = await prepararAsset(src, {
      width: config.logo.width ?? Math.round(width * 0.16),
      height: config.logo.height,
      fit: 'contain',
      tint: config.logo.tint,
      opacity: config.logo.opacity ?? 1,
      palette,
    })
    logo.pos = posicionar(config.logo.anchor ?? 'top-left', config.logo.bleed ? areaTotal : area, logo.largura, logo.altura)
  }
  if (logo) empilhar({ buffer: logo.buffer, largura: logo.largura, altura: logo.altura, pos: logo.pos, shadowConfig: config.logo }, 'logo')

  for (const [i, bloco] of blocos.entries()) {
    const chave = i === 0 ? config.headline : config.subhead
    empilhar({ buffer: bloco.buffer, largura: bloco.largura, altura: bloco.altura, pos: bloco.pos, shadowConfig: chave }, i === 0 ? 'headline' : 'subhead')
  }

  if (figuraAcima) empilhar({ buffer: figura.buffer, largura: figura.largura, altura: figura.altura, pos: figura.pos, shadowConfig: config.figure }, 'figure')

  const composicoes = []
  for (const camada of camadas) {
    if (camada.sombra) {
      const sombra = await sombraDaCamada(camada.buffer, camada.sombra, palette)
      const entrada = await encaixar(
        sombra.buffer,
        sombra.largura,
        sombra.altura,
        camada.pos.x + sombra.deslocX - sombra.margem,
        camada.pos.y + sombra.deslocY - sombra.margem,
        width,
        height,
      )
      if (entrada) composicoes.push(entrada)
    }
    const entrada = await encaixar(camada.buffer, camada.largura, camada.altura, camada.pos.x, camada.pos.y, width, height)
    if (entrada) composicoes.push(entrada)
  }

  const composto = await sharp(fundo).composite(composicoes).png().toBuffer()
  const final = await otimizarPng(composto, config)

  const destino = resolve(process.cwd(), config.output.path)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, final)

  const meta = await sharp(final).metadata()
  return {
    ok: true,
    out: destino,
    width: meta.width,
    height: meta.height,
    bytes: final.length,
    ms: Date.now() - inicio,
    layers: camadas.map((c) => ({ name: c.nome, x: c.pos.x, y: c.pos.y, width: c.largura, height: c.altura })),
    warnings: avisos,
  }
}

// ---------------------------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------------------------

function lerJson(texto, origem) {
  try {
    return JSON.parse(texto)
  } catch (erro) {
    throw new ErroDeConfig(`JSON inválido em ${origem}: ${erro.message}`)
  }
}

async function lerConfigDaEntrada(caminho) {
  if (!caminho) throw new ErroDeUso('informe --config <arquivo>, um caminho posicional ou --config -')
  if (caminho === '-') {
    const pedacos = []
    for await (const pedaco of process.stdin) pedacos.push(pedaco)
    return { config: lerJson(Buffer.concat(pedacos).toString('utf8'), 'stdin'), baseDir: process.cwd() }
  }
  const absoluto = resolve(process.cwd(), caminho)
  if (!existsSync(absoluto)) throw new ErroDeUso(`config não encontrado: ${absoluto}`)
  return { config: lerJson(readFileSync(absoluto, 'utf8'), absoluto), baseDir: dirname(absoluto) }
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
    const { config, baseDir } = await lerConfigDaEntrada(opcoes.config)
    const alvo = structuredClone(config)
    flagsParaConfig(alvo, opcoes.flags)
    for (const override of opcoes.overrides) {
      const igual = override.indexOf('=')
      if (igual === -1) throw new ErroDeUso(`--set espera caminho=valor, veio "${override}"`)
      aplicarOverride(alvo, override.slice(0, igual), override.slice(igual + 1))
    }

    if (opcoes.flags.check) {
      const config = validarConfig(alvo)
      console.log(JSON.stringify({
        ok: true,
        valid: true,
        width: config.width,
        height: config.height,
        output: config.output.path,
        blocks: [config.headline, config.subhead].filter(Boolean).length,
        layers: [config.logo, config.figure].filter(Boolean).map((c) => c.src),
      }, null, 2))
      return
    }

    const resumo = await gerarMockup(alvo, { baseDir })
    if (!opcoes.flags.quiet) console.log(JSON.stringify(resumo, null, 2))
  } catch (erro) {
    if (erro instanceof ErroDeConfig) {
      console.error(`olliE: config recusada — ${erro.message}`)
      for (const detalhe of erro.detalhes) console.error(`  - ${detalhe}`)
      process.exitCode = 2
    } else if (erro instanceof ErroDeUso) {
      console.error(`olliE: ${erro.message}\n\n${USO}`)
      process.exitCode = 1
    } else {
      console.error(`olliE: falhou — ${erro.message}`)
      process.exitCode = 3
    }
  }
}

const executadoDireto =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url

if (executadoDireto) await principal()
