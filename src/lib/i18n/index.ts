import type { Locale } from "./locale"
import { common } from "./messages/common"
import { settings } from "./messages/settings"
import { home } from "./messages/home"
import { automations, wizard } from "./messages/automations"
import { conectar } from "./messages/conectar"
import { facebook } from "./messages/facebook"
import { contacts } from "./messages/contacts"
import { inbox } from "./messages/inbox"
import { auth } from "./messages/auth"
import { legal } from "./messages/legal"
import { ui } from "./messages/ui"
import { ai } from "./messages/ai"
import { crm } from "./messages/crm"
import { panel } from "./messages/panel"
import { ads } from "./messages/ads"
import { whatsapp } from "./messages/whatsapp"
import { threads } from "./messages/threads"
import { posts } from "./messages/posts"
import { flow } from "./messages/flow"
import { email } from "./messages/email"
import { product } from "./messages/product"
import { estudio } from "./messages/estudio"
import { linkedin } from "./messages/linkedin"
import { gmb } from "./messages/gmb"

/**
 * Todos os textos do painel, por namespace. Cada namespace tem as mesmas chaves em
 * "es" e "en", o que defineMessages confere. Texto novo entra sempre nos dois idiomas.
 */
const namespaces = { common, settings, home, automations, wizard, conectar, facebook, contacts, inbox, auth, legal, ui, ai, crm, panel, ads, whatsapp, threads, posts, flow, email, product, estudio, linkedin, gmb }

export type Messages = { [K in keyof typeof namespaces]: (typeof namespaces)[K]["es"] }

const cache = new Map<Locale, Messages>()

/** Todos os textos em um idioma. Strings simples, para poderem ir ao provider do cliente. */
export function getMessages(locale: Locale): Messages {
  const remembered = cache.get(locale)
  if (remembered) return remembered

  const translated = {} as Messages
  for (const namespace of Object.keys(namespaces) as (keyof typeof namespaces)[]) {
    ;(translated as Record<string, unknown>)[namespace] = namespaces[namespace][locale]
  }

  cache.set(locale, translated)
  return translated
}
