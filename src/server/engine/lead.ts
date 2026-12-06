// Extracts lead data from whatever the person typed.
//
// The rules are deliberately simple and predictable, because a wrong guess is worse than
// asking again: an e-mail must look like one, a phone must have between 10 and 13 digits,
// and a name is what remains after the data and the small talk around it are removed.

import type { LeadField } from "@/lib/wizard"

export type Lead = Partial<Record<LeadField, string>>

/** Where each piece of data lives in the account's custom fields. */
export const LEAD_FIELD_KEY: Record<LeadField, { key: string; label: string }> = {
  name: { key: "nome", label: "Nome" },
  phone: { key: "telefone", label: "Telefone" },
  email: { key: "email", label: "E-mail" },
}

const MAIL = /[\p{Letter}\p{Number}._%+-]+@[\p{Letter}\p{Number}-]+(?:\.[\p{Letter}\p{Number}-]+)+/u
const PHONE_SHAPE = /\+?\d[\d\s().-]{8,}\d/

// Words that introduce the data ("meu nome é", "segue meu whats") and can never be a name.
const INTRO = new Set(
  [
    "meu", "minha", "nome", "e", "é", "eh", "sou", "o", "a", "me", "chamo", "aqui", "ta", "tá",
    "segue", "seguem", "whats", "whatsapp", "zap", "wpp", "telefone", "tel", "celular", "fone",
    "numero", "número", "email", "e-mail", "my", "name", "is", "i'm", "im", "mi", "es", "soy",
    "llamo", "correo", "y", "and", "oi", "olá", "ola", "bom", "dia", "boa", "tarde", "noite",
  ].filter(Boolean),
)

const onlyDigits = (value: string) => value.replace(/\D/g, "")

/** Title-cases a name the way the dashboard shows it. */
function properCase(word: string): string {
  const lower = word.slice(1).toLowerCase()
  return word.charAt(0).toUpperCase() + lower
}

/**
 * Reads the first e-mail and the first phone from the text and treats the leftover words as
 * a possible name. Only the fields the flow asked for are returned.
 */
export function parseLead(text: string, fields: LeadField[]): Lead {
  let remaining = ` ${text} `
  const lead: Lead = {}

  const mail = remaining.match(MAIL)
  if (mail) {
    if (fields.includes("email")) lead.email = mail[0].toLowerCase()
    remaining = remaining.replace(mail[0], " ")
  }

  const phone = remaining.match(PHONE_SHAPE)
  if (phone) {
    const digits = onlyDigits(phone[0])
    const looksValid = digits.length >= 10 && digits.length <= 13
    if (looksValid && fields.includes("phone")) lead.phone = phone[0].trim().startsWith("+") ? `+${digits}` : digits
    remaining = remaining.replace(phone[0], " ")
  }

  if (!fields.includes("name")) return lead

  const words = remaining
    .replace(/[^\p{Letter}\s'-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !INTRO.has(w.toLowerCase()))

  if (words.length < 1 || words.length > 5) return lead
  const name = words.map(properCase).join(" ")
  if (name.length >= 2 && name.length <= 60) lead.name = name
  return lead
}
