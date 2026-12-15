// Shared readers for the strict-JSON prompts. The model may wrap its JSON in a fence or a
// sentence; every reader takes the first `{` to the last `}` and fails closed on anything
// that does not parse. Nothing here throws on malformed text.

export const limpar = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : ""

/** Same extraction the brand contract uses for copy: first `{` to the last `}`. */
export function extrairJson(texto: string): Record<string, unknown> | null {
  if (typeof texto !== "string") return null
  const inicio = texto.indexOf("{")
  const fim = texto.lastIndexOf("}")
  if (inicio === -1 || fim <= inicio) return null
  try {
    const bruto: unknown = JSON.parse(texto.slice(inicio, fim + 1))
    return bruto && typeof bruto === "object" && !Array.isArray(bruto)
      ? (bruto as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Hashtags: `#` optional in, normalized with `#`, at most eight, deduplicated. */
export function normalizarHashtags(valor: unknown): string[] {
  if (!Array.isArray(valor)) return []
  const saida = valor
    .filter((h): h is string => typeof h === "string")
    .map((h) => (h.trim().startsWith("#") ? h.trim() : `#${h.trim()}`))
    .filter((h) => /^#[\p{L}\p{N}_]{2,50}$/u.test(h))
    .slice(0, 8)
  return [...new Set(saida)]
}

export function listaStrings(valor: unknown, maxItens: number, maxChars: number): string[] {
  if (!Array.isArray(valor)) return []
  const vistos = new Set<string>()
  const saida: string[] = []
  for (const item of valor) {
    const t = limpar(item, maxChars)
    if (!t || vistos.has(t)) continue
    vistos.add(t)
    saida.push(t)
    if (saida.length >= maxItens) break
  }
  return saida
}
