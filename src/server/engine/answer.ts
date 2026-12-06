// Interprets the answer to one question of a collect step, according to the field type.
// No AI, no guessing: a value that does not fit the type is null and the question is asked
// again, which keeps garbage out of the CRM.

import { matchOption } from "../ai/contact-data"
import { isValidUrl } from "@/lib/message"
import { normalizeKeyword } from "@/lib/keywords"

type FieldDef = { type: string; options?: string[] | null }

const AFFIRMATIVE = new Set(["sim", "s", "yes", "y", "si", "claro", "isso"])
const NEGATIVE = new Set(["nao", "n", "no", "nope"])
const SKIP_WORDS = ["pular", "skip", "saltar", "prefiro nao", "prefiro nao dizer"]

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DECIMAL = /^-?\d+([.,]\d+)?$/
const SHORT_DATE = /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Removes the noise a phone number can carry and keeps the international prefix. */
function phone(value: string): string | null {
  const digits = value.replace(/\D/g, "")
  if (digits.length < 8 || digits.length > 15) return null
  return value.startsWith("+") ? `+${digits}` : digits
}

function boolean(value: string): string | null {
  const word = normalizeKeyword(value)
  if (AFFIRMATIVE.has(word)) return "Sim"
  if (NEGATIVE.has(word)) return "Não"
  return null
}

/**
 * The value to save for `raw`, or null when it does not fit the field's type.
 * Any unknown type behaves as free text.
 */
export function parseAnswer(def: FieldDef, raw: string): string | null {
  const value = raw.replace(/\s+/g, " ").trim().slice(0, 200)
  if (!value) return null

  switch (def.type) {
    case "choice":
      return matchOption(def.options, value)
    case "email":
      return MAIL.test(value) ? value.toLowerCase() : null
    case "number":
      return DECIMAL.test(value) ? value : null
    case "phone":
      return phone(value)
    case "date":
      return SHORT_DATE.test(value) || ISO_DATE.test(value) ? value : null
    case "boolean":
      return boolean(value)
    case "url":
      return isValidUrl(value) ? value : null
    default:
      return value
  }
}

/** Whether the answer means "do not answer this optional question". */
export function isSkip(raw: string, label: string | undefined): boolean {
  const word = normalizeKeyword(raw)
  if (word === normalizeKeyword(label ?? "Pular")) return true
  return SKIP_WORDS.includes(word)
}
