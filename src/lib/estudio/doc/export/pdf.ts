// Minimal PDF 1.4 writer: one page per slide, each slide JPEG embedded as a DCTDecode image
// XObject. No text layer, no fonts, no external dependency — the bytes are already on the
// owner's machine and the PDF only has to place one image per page at the right size.

import { infoJpeg } from "./jpg"

export type SlideJpeg = {
  jpeg: Uint8Array
  /** Optional expected size; the JPEG's own SOF header is the source of truth. */
  width?: number
  height?: number
}

export type PdfOpts = {
  /** Pixels per inch used to convert the image size into page points. Default 96. */
  dpi?: number
}

const encoder = new TextEncoder()

function ppt(pixels: number, dpi: number): string {
  const pontos = (pixels * 72) / dpi
  return (Math.round(pontos * 100) / 100).toString()
}

function espacoCor(componentes: number): string {
  if (componentes === 1) return "/DeviceGray"
  if (componentes === 3) return "/DeviceRGB"
  if (componentes === 4) return "/DeviceCMYK"
  throw new Error(`JPEG com ${componentes} componentes não suportado`)
}

function ascii(texto: string): Uint8Array {
  return encoder.encode(texto)
}

/**
 * Builds a PDF with one page per JPEG. Page points are `pixel * 72 / dpi`; the image fills the
 * page edge to edge. Every object offset is recorded as it is written and the xref table is
 * emitted from those offsets, so viewers open the file without a repair pass.
 */
export function criarPdfDeJpegs(slides: readonly SlideJpeg[], opts: PdfOpts = {}): Uint8Array {
  if (!slides.length) throw new Error("pdf sem slides")
  if (slides.length > 500) throw new Error("slides demais no pdf")
  const dpi = Number.isFinite(opts.dpi) && (opts.dpi ?? 0) > 0 ? (opts.dpi as number) : 96

  const partes: Uint8Array[] = []
  let tamanho = 0
  const escrever = (dados: Uint8Array | string) => {
    const bytes = typeof dados === "string" ? ascii(dados) : dados
    partes.push(bytes)
    tamanho += bytes.length
  }

  const offsets: number[] = []
  const objeto = (corpo: string | (() => Uint8Array[])) => {
    offsets.push(tamanho)
    escrever(`${offsets.length} 0 obj\n`)
    if (typeof corpo === "string") {
      escrever(corpo)
    } else {
      for (const parte of corpo()) escrever(parte)
    }
    escrever("\nendobj\n")
  }

  // Header: four bytes above PDF 1.4 plus the binary comment line that marks the file as binary.
  escrever("%PDF-1.4\n")
  escrever(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  // 1 = Catalog, 2 = Pages, then page/content/image triples starting at 3.
  const totalObjetos = 2 + slides.length * 3
  const kids = slides.map((_, i) => `${3 + i * 3} 0 R`).join(" ")

  objeto("<< /Type /Catalog /Pages 2 0 R >>")
  objeto(`<< /Type /Pages /Kids [${kids}] /Count ${slides.length} >>`)

  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i]
    const info = infoJpeg(slide.jpeg)
    if (!info) throw new Error(`slide ${i + 1}: JPEG inválido`)
    const larguraPt = ppt(info.width, dpi)
    const alturaPt = ppt(info.height, dpi)
    const numConteudo = 4 + i * 3
    const numImagem = 5 + i * 3

    objeto(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${larguraPt} ${alturaPt}] ` +
        `/Resources << /XObject << /Im0 ${numImagem} 0 R >> >> /Contents ${numConteudo} 0 R >>`,
    )

    const conteudo = `q\n${larguraPt} 0 0 ${alturaPt} 0 0 cm\n/Im0 Do\nQ\n`
    objeto(() => [
      ascii(`<< /Length ${ascii(conteudo).length} >>\nstream\n`),
      ascii(conteudo),
      ascii("endstream"),
    ])

    const cor = espacoCor(info.componentes)
    objeto(() => [
      ascii(
        `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} ` +
          `/ColorSpace ${cor} /BitsPerComponent ${info.bits} /Filter /DCTDecode /Length ${slide.jpeg.length} >>\nstream\n`,
      ),
      slide.jpeg,
      ascii("\nendstream"),
    ])
  }

  const inicioXref = tamanho
  escrever(`xref\n0 ${totalObjetos + 1}\n`)
  escrever("0000000000 65535 f \n")
  for (const offset of offsets) {
    escrever(`${String(offset).padStart(10, "0")} 00000 n \n`)
  }
  escrever(`trailer\n<< /Size ${totalObjetos + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`)

  const saida = new Uint8Array(tamanho)
  let pos = 0
  for (const parte of partes) {
    saida.set(parte, pos)
    pos += parte.length
  }
  return saida
}

/** Page sizes in PDF points, in slide order; useful for tests and previews. */
export function tamanhosDasPaginas(
  slides: readonly SlideJpeg[],
  opts: PdfOpts = {},
): { larguraPt: number; alturaPt: number }[] {
  const dpi = Number.isFinite(opts.dpi) && (opts.dpi ?? 0) > 0 ? (opts.dpi as number) : 96
  return slides.map((s) => {
    const info = infoJpeg(s.jpeg)
    if (!info) throw new Error("JPEG inválido")
    return { larguraPt: (info.width * 72) / dpi, alturaPt: (info.height * 72) / dpi }
  })
}
