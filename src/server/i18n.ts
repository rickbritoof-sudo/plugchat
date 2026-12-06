import type { Metadata } from "next"
import { cookies, headers } from "next/headers"
import { lang } from "next/root-params"
import { getMessages, type Messages } from "@/lib/i18n"
import { isLocale, LOCALE_COOKIE, pickLocale, type Locale } from "@/lib/i18n/locale"

/**
 * Idioma da página que está sendo renderizada, lido do segmento /[lang] que o proxy
 * acrescenta. Para Server Components, layouts e generateMetadata.
 */
export async function pageLocale(): Promise<Locale> {
  const current = await lang()
  return isLocale(current) ? current : "en"
}

/** Textos da página que está sendo renderizada. */
export async function getT() {
  const locale = await pageLocale()
  return { locale, t: getMessages(locale) }
}

/**
 * Idioma da requisição, para Server Actions e Route Handlers, que não enxergam o
 * segmento /[lang]: vale a mesma regra do proxy, cookie primeiro e depois o navegador.
 */
export async function requestLocale(): Promise<Locale> {
  const jar = await cookies()
  const requestHeaders = await headers()
  return pickLocale(jar.get(LOCALE_COOKIE)?.value, requestHeaders.get("accept-language"))
}

/** Textos para uma Server Action ou Route Handler. */
export async function getActionT() {
  const locale = await requestLocale()
  return { locale, t: getMessages(locale) }
}

/** generateMetadata que só define o título da aba: export const generateMetadata = pageTitle((t) => t.settings.title) */
export function pageTitle(pick: (t: Messages) => string) {
  return async function generateMetadata(): Promise<Metadata> {
    return { title: pick((await getT()).t) }
  }
}
