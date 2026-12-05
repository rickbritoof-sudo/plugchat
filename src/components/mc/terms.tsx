import type { Locale } from "@/lib/i18n/locale"
import { TERMS } from "@/lib/terms"
import { cn } from "@/lib/utils"

// A licença exige manter o aviso: aqui fica a origem do código que ainda não foi substituído.
const ORIGIN: Record<Locale, string> = {
  en: "Part of this code still derives from an upstream project distributed under the MIT license with the Commons Clause condition. See NOTICE.md in the repository.",
  es: "Parte de este código todavía deriva de un proyecto de origen distribuido con la licencia MIT junto con la condición Commons Clause. Ver NOTICE.md en el repositorio.",
  pt: "Parte deste código ainda deriva de um projeto de origem distribuído com a licença MIT junto com a condição Commons Clause. Ver NOTICE.md no repositório.",
}

/** Full text of the terms, numbered, in the page language. */
export function TermsBody({ locale, className }: { locale: Locale; className?: string }) {
  const terms = TERMS[locale]
  return (
    <div className={cn("grid gap-5", className)}>
      <p className="text-xs text-muted-foreground">
        {terms.updated} {terms.date}
      </p>
      {terms.sections.map((s, i) => (
        <section key={s.title} className="grid gap-1.5">
          <h2 className="text-sm font-semibold">
            {i + 1}. {s.title}
          </h2>
          {s.body.map((p) => (
            <p key={p.slice(0, 40)} className="text-sm leading-relaxed text-muted-foreground">
              {p}
            </p>
          ))}
        </section>
      ))}
      <p className="border-t pt-3 text-xs text-muted-foreground">{ORIGIN[locale]}</p>
    </div>
  )
}
