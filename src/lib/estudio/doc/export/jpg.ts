// JPEG header reader: walks the marker segments up to the first SOF (Start Of Frame) and
// returns the pixel size and colour layout. The PDF embeds JPEGs by these numbers — a wrong
// MediaBox or colour space makes the page render blank or inverted.

export type InfoJpeg = {
  width: number
  height: number
  /** 1 = grayscale, 3 = RGB, 4 = CMYK. */
  componentes: number
  bits: number
}

export function infoJpeg(bytes: Uint8Array): InfoJpeg | null {
  if (!bytes || bytes.length < 4) return null
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let i = 2
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++
      continue
    }
    let marcador = bytes[i + 1]
    // Fill bytes: any number of 0xFF may precede the marker code.
    while (marcador === 0xff && i + 2 < bytes.length) {
      i++
      marcador = bytes[i + 1]
    }
    // Standalone markers with no payload.
    if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      i += 2
      continue
    }
    // End of image or start of scan before any frame header: nothing to read.
    if (marcador === 0xd9 || marcador === 0xda) return null
    if (i + 3 >= bytes.length) return null
    const comprimento = (bytes[i + 2] << 8) | bytes[i + 3]
    if (comprimento < 2) return null
    const ehSof = marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc
    if (ehSof) {
      if (i + 9 >= bytes.length) return null
      const bits = bytes[i + 4]
      const height = (bytes[i + 5] << 8) | bytes[i + 6]
      const width = (bytes[i + 7] << 8) | bytes[i + 8]
      const componentes = bytes[i + 9]
      if (width <= 0 || height <= 0 || componentes <= 0) return null
      return { width, height, componentes, bits }
    }
    i += 2 + comprimento
  }
  return null
}

/** The two fields the export flow needs, or null for non-JPEG bytes. */
export function dimensoesJpeg(bytes: Uint8Array): { width: number; height: number } | null {
  const info = infoJpeg(bytes)
  return info ? { width: info.width, height: info.height } : null
}
