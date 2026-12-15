// Zero mode uses the same copy and art prompts the piece flow already sends. The wrappers
// live here so the editor server asks every door through one module, and a change to the
// prompt contract reaches both flows.

import type { Formato, Marca } from "@/lib/brand-contract"
import { lerCopy, pedidoArte, pedidoCopy, type Copy } from "@/lib/brand-contract"

export function pedidoCopyZero(m: Marca, f: Formato, ideia: string, slides: number): string {
  return pedidoCopy(m, f, ideia, slides)
}

export function lerCopyZero(texto: string, slides: number): Copy | null {
  return lerCopy(texto, slides)
}

export function pedidoArteZero(m: Marca, f: Formato, cena: string, slide: number, total: number): string {
  return pedidoArte(m, f, cena, slide, total)
}
