// The photo the owner uploads for one slide. The ceiling is 1 MB per slide, checked before
// compressing and again on the compressed result; the canvas pass runs in the browser so the
// stored bytes stay under it without asking the owner to resize anything by hand.

export const FOTO_SLIDE_MAX_BYTES = 1024 * 1024
/** Longest side before the quality passes; a 4K phone photo lands around 1600 px. */
export const FOTO_SLIDE_LADO = 1600
const QUALIDADES = [0.85, 0.75, 0.65] as const

/** Cheap pre-check: empty or already over the ceiling never reaches the canvas. */
export function fotoCabe(file: { size: number; type?: string }, limite = FOTO_SLIDE_MAX_BYTES): boolean {
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > limite) return false
  if (file.type && !file.type.startsWith("image/")) return false
  return true
}

/** Next longest side when a pass still exceeds the ceiling: 10% smaller, never under 320 px. */
export function proximoLado(lado: number): number {
  return Math.max(320, Math.round(lado * 0.9))
}

function emBlob(canvas: HTMLCanvasElement, tipo: string, qualidade: number): Promise<Blob | null> {
  return new Promise((ok) => canvas.toBlob(ok, tipo, qualidade))
}

/**
 * Draws to canvas and returns a JPEG at or under `limite` bytes. Shrinks the longest side
 * and drops quality until it fits; throws `too_large` when even the smallest pass does not,
 * so the caller shows a message instead of uploading something the route refuses.
 */
export async function comprimirFotoSlide(
  file: File,
  limite = FOTO_SLIDE_MAX_BYTES,
): Promise<File> {
  if (!fotoCabe(file, Number.POSITIVE_INFINITY)) throw new Error("not_an_image")
  const bitmap = await createImageBitmap(file)
  try {
    let lado = FOTO_SLIDE_LADO
    for (let volta = 0; volta < 8; volta++) {
      const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement("canvas")
      canvas.width = Math.max(1, Math.round(bitmap.width * escala))
      canvas.height = Math.max(1, Math.round(bitmap.height * escala))
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("sem canvas")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const q of QUALIDADES) {
        const blob = await emBlob(canvas, "image/jpeg", q)
        if (!blob) continue
        if (blob.size <= limite) {
          const base = file.name.replace(/\.[^.]+$/, "") || "foto"
          return new File([blob], `${base}.jpg`, { type: "image/jpeg" })
        }
      }
      const proximo = proximoLado(lado)
      if (proximo === lado) break
      lado = proximo
    }
  } finally {
    bitmap.close()
  }
  throw new Error("too_large")
}
