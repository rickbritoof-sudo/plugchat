// Idiomas que o painel fala. O proxy escolhe um para cada requisição, a partir do
// cookie salvo em Configurações ou, sem ele, do Accept-Language do navegador, e serve
// a página em /en, /es ou /pt sem mudar o endereço.

export const LOCALES = ["en", "es", "pt"] as const
export type Locale = (typeof LOCALES)[number]

/** Usado quando o navegador pede um idioma que o Plugchat não tem. */
export const DEFAULT_LOCALE: Locale = "en"

/** Cookie com o idioma escolhido em Configurações. Sem ele, o navegador decide. */
export const LOCALE_COOKIE = "plugchat_lang"

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v)
}

type Candidate = { language: string; quality: number; position: number }

/** O melhor idioma para um cabeçalho Accept-Language, como "es-AR,es;q=0.9,en;q=0.8". */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return DEFAULT_LOCALE

  const candidates: Candidate[] = []
  header.split(",").forEach((entry, position) => {
    const [tag, ...parameters] = entry.trim().split(";")
    const weight = parameters.map((parameter) => parameter.trim()).find((parameter) => parameter.startsWith("q="))
    const quality = weight ? Number.parseFloat(weight.slice(2)) || 0 : 1
    const language = tag.trim().toLowerCase().split("-")[0]
    if (language && quality > 0) candidates.push({ language, quality, position })
  })

  candidates.sort((a, b) => b.quality - a.quality || a.position - b.position)

  for (const candidate of candidates) {
    if (isLocale(candidate.language)) return candidate.language
  }
  return DEFAULT_LOCALE
}

/** O idioma de uma requisição: a escolha salva primeiro, depois o navegador. */
export function pickLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  return isLocale(cookie) ? cookie : localeFromAcceptLanguage(acceptLanguage)
}

/** Preenche os marcadores {nome}: fmt("Oi {nome}", { nome: "Ana" }). */
export function fmt(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole))
}

/** Escolhe o singular ou o plural para n e preenche {n}: plural(3, "1 post", "{n} posts"). */
export function plural(n: number, one: string, other: string, vars: Record<string, string | number> = {}): string {
  return fmt(n === 1 ? one : other, { n, ...vars })
}

/** Põe aspas na palavra do jeito que cada idioma escreve: «link» em espanhol, “link” em inglês e português. */
export function quote(locale: Locale, text: string): string {
  return locale === "es" ? `«${text}»` : `“${text}”`
}

/** Tag BCP 47 para datas e números do Intl. */
export function intlLocale(locale: Locale): string {
  return locale === "es" ? "es-AR" : locale === "pt" ? "pt-BR" : "en-US"
}
