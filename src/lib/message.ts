import { getMessages } from "@/lib/i18n"
import { fmt, type Locale } from "@/lib/i18n/locale"

// Limites da API da Instagram para o modelo com botões e para as respostas rápidas.
export const LIMITS = {
  text: 640,
  buttons: 3,
  buttonTitle: 20,
  quickReplies: 13,
  quickReplyTitle: 20,
} as const

export type MessageButton =
  | { id: string; type: "postback"; title: string }
  | { id: string; type: "url"; title: string; url: string; track: boolean }
  | { id: string; type: "profile"; title: string }

export type Message = {
  text: string
  privateReply: boolean
  buttons: MessageButton[]
  quickReplies: { id: string; title: string }[]
}

const WEB_PROTOCOLS = new Set(["http:", "https:"])

export function isValidUrl(url: string): boolean {
  try {
    return WEB_PROTOCOLS.has(new URL(url).protocol)
  } catch {
    return false
  }
}

/** Problemas que bloqueiam a publicação ou merecem aviso, na ordem em que aparecem. */
export function messageIssues(m: Message, { isFirst, locale = "es" }: { isFirst: boolean; locale?: Locale }) {
  const text = getMessages(locale).ui
  const errors: string[] = []
  const warnings: string[] = []

  if (!m.text.trim()) errors.push(text.errEmpty)
  if (m.text.length > LIMITS.text) errors.push(fmt(text.errTooLong, { n: LIMITS.text }))
  if (m.buttons.length > LIMITS.buttons) errors.push(fmt(text.errMaxButtons, { n: LIMITS.buttons }))

  for (const button of m.buttons) {
    if (!button.title.trim()) errors.push(text.errButtonEmpty)
    if (button.title.length > LIMITS.buttonTitle) warnings.push(fmt(text.warnCut, { title: button.title }))
    if (button.type === "url" && !isValidUrl(button.url)) {
      errors.push(fmt(text.errBadUrl, { title: button.title || text.typeLink }))
    }
  }

  const hasQuickWayOut = m.buttons.some((button) => button.type === "postback") || m.quickReplies.length > 0
  if (isFirst && !hasQuickWayOut) warnings.push(text.warnNoReply)

  return { errors, warnings }
}
