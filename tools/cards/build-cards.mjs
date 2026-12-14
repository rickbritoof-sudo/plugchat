#!/usr/bin/env node
// build-cards.mjs - turns one screen recording of the studio catalogue into animated card art.
//
//   node tools/cards/build-cards.mjs                    # all cards in cards.json
//   node tools/cards/build-cards.mjs --only cartaz      # one card
//   node tools/cards/build-cards.mjs --manifest outro.json
//
// The recording is the source of truth: `cards.json` says which rectangle of the viewport belongs
// to each card and which slice of time to keep. The script cuts that rectangle at the recording's
// frame rate, writes an animated WebP (the file the app actually shows) and a GIF (the fallback
// for anything that cannot read WebP), and prints what it measured.
//
// A card whose animation does not loop on its own can set "boomerang": true — the frames run to
// the end and back to the start, so the file closes without a jump.
//
// Requires ffmpeg on PATH. `sharp` reads the frames to decide which ones are holds.

import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import sharp from "sharp"

const args = process.argv.slice(2)
const flag = (nome, padrao) => {
  const i = args.indexOf(nome)
  return i === -1 ? padrao : args[i + 1]
}

const manifesto = resolve(flag("--manifest", "tools/cards/cards.json"))
const config = JSON.parse(readFileSync(manifesto, "utf8"))
const base = dirname(manifesto)
const fonte = resolve(base, config.source)
const destino = resolve(config.output)
const so = flag("--only")

const video = JSON.parse(
  execFileSync("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate",
    "-of", "json",
    fonte,
  ]).toString(),
).streams[0]

const escalaX = video.width / config.viewport.width
const escalaY = video.height / config.viewport.height
const captura = config.capture.fps
const largura = config.capture.width

const raiz = mkdtempSync(join(tmpdir(), "cards-"))
mkdirSync(destino, { recursive: true })

/** Mean absolute difference of two greyscale frames, 0-255. */
function diferenca(a, b) {
  let soma = 0
  for (let i = 0; i < a.length; i++) soma += Math.abs(a[i] - b[i])
  return soma / a.length
}

/** Consecutive frames closer than `limite` become one frame with the combined delay. */
async function grupos(caminhos, limite) {
  const cinza = []
  for (const f of caminhos) cinza.push(await sharp(f).greyscale().raw().toBuffer())

  const lista = [{ quadro: 0, quadros: 1 }]
  for (let i = 1; i < caminhos.length; i++) {
    const atual = lista[lista.length - 1]
    if (diferenca(cinza[atual.quadro], cinza[i]) < limite) atual.quadros += 1
    else lista.push({ quadro: i, quadros: 1 })
  }
  return lista
}

function quadros(pasta) {
  return readdirSync(pasta)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .map((f) => join(pasta, f))
}

/** A concat list at the capture rate; the last file is repeated so its duration is kept. */
function escreverLista(caminhos, arquivo) {
  const linhas = []
  for (const f of caminhos) {
    linhas.push(`file '${f.replace(/'/g, "'\\''")}'`)
    linhas.push(`duration ${(1 / captura).toFixed(4)}`)
  }
  linhas.push(`file '${caminhos[caminhos.length - 1].replace(/'/g, "'\\''")}'`)
  writeFileSync(arquivo, `${linhas.join("\n")}\n`)
  return arquivo
}

const resultado = []
for (const card of config.cards) {
  if (so && card.id !== so) continue

  const [cx, cy, cw, ch] = card.crop
  // ffmpeg wants w:h:x:y, the manifest keeps x,y,w,h because that is how the page reports a box.
  const caixa = [
    Math.round(cw * escalaX),
    Math.round(ch * escalaY),
    Math.round(cx * escalaX),
    Math.round(cy * escalaY),
  ].join(":")

  const pasta = join(raiz, card.id)
  mkdirSync(pasta, { recursive: true })

  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-ss", String(card.start), "-t", String(card.duration),
    "-i", fonte,
    "-vf", `crop=${caixa},fps=${captura},scale=${largura}:-2:flags=lanczos`,
    join(pasta, "%04d.png"),
  ])

  const frames = quadros(pasta)
  if (frames.length < 4) throw new Error(`olliE: ${card.id} saiu com ${frames.length} quadro(s)`)

  const sequencia = card.boomerang ? [...frames, ...frames.slice(1, -1).reverse()] : frames
  const lista = escreverLista(sequencia, join(pasta, "captura.txt"))

  const wp = { ...config.webp, ...card.webp }
  const gf = { ...config.gif, ...card.gif }

  // WebP: the sequence resampled to the WebP rate.
  const alvoWebp = join(destino, `${card.id}.webp`)
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", lista,
    "-vf", `fps=${wp.fps},scale=${wp.width}:-2:flags=lanczos`,
    "-c:v", "libwebp_anim",
    "-lossless", "0", "-q:v", String(wp.quality),
    "-loop", "0",
    alvoWebp,
  ])

  // GIF: resampled to the GIF rate, then holds collapse into one frame with a longer delay.
  const pastaGif = join(pasta, "gif")
  mkdirSync(pastaGif, { recursive: true })
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", lista,
    "-vf", `fps=${gf.fps}`,
    join(pastaGif, "%04d.png"),
  ])

  const framesGif = quadros(pastaGif)
  const retidos = await grupos(framesGif, gf.hold)
  const listaGif = []
  for (const g of retidos) {
    listaGif.push(`file '${framesGif[g.quadro].replace(/'/g, "'\\''")}'`)
    listaGif.push(`duration ${(g.quadros / gf.fps).toFixed(3)}`)
  }
  listaGif.push(`file '${framesGif[retidos[retidos.length - 1].quadro].replace(/'/g, "'\\''")}'`)
  const arquivoGif = join(pasta, "gif.txt")
  writeFileSync(arquivoGif, `${listaGif.join("\n")}\n`)

  const alvoGif = join(destino, `${card.id}.gif`)
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "concat", "-safe", "0", "-i", arquivoGif,
    "-fps_mode", "vfr",
    "-filter_complex",
    `[0:v]scale=${gf.width}:-2:flags=lanczos,split[s0][s1];` +
      `[s0]palettegen=max_colors=${gf.colors}:stats_mode=full[p];` +
      `[s1][p]paletteuse=dither=none[out]`,
    "-map", "[out]",
    "-loop", "0",
    alvoGif,
  ])

  resultado.push({
    id: card.id,
    label: card.label,
    frames: sequencia.length,
    kept: retidos.length,
    durationMs: Math.round((sequencia.length / captura) * 1000),
    webp: statSync(alvoWebp).size,
    gif: statSync(alvoGif).size,
  })
}

rmSync(raiz, { recursive: true, force: true })

for (const r of resultado) {
  console.log(
    `${r.id.padEnd(10)} frames=${String(r.frames).padStart(3)} kept=${String(r.kept).padStart(3)} ` +
      `dur=${r.durationMs}ms webp=${String(r.webp).padStart(7)}B gif=${String(r.gif).padStart(7)}B`,
  )
}
