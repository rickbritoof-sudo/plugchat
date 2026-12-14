"use client"

// Three questions, one sentence. The answers are assembled in the page's language and handed to
// the piece as the same `ideia` the owner could have typed: nothing here calls a model, so it
// costs neither a piece of the monthly ceiling nor a request.

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeftIcon, ArrowRightIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import {
  OBJETIVOS,
  RESPOSTAS_VAZIAS,
  TONS,
  ideiaDoAssistente,
  podeSeguir,
  type Frases,
  type Objetivo,
  type Respostas,
  type Tom,
} from "@/lib/estudio/assistente"

export function Assistente({ brandId, formato, slides }: {
  brandId: string
  /** Format and slide count already chosen in the piece; the assistant only supplies the idea. */
  formato: string
  slides: number
}) {
  const { t } = useT()
  const router = useRouter()
  const [passo, setPasso] = useState(0)
  const [respostas, setRespostas] = useState<Respostas>(RESPOSTAS_VAZIAS)

  const frases: Frases = {
    objetivo: {
      vender: t.estudio.ideiaGoalSell,
      novidade: t.estudio.ideiaGoalNews,
      lembrar: t.estudio.ideiaGoalRemember,
      ensinar: t.estudio.ideiaGoalTeach,
    },
    tom: { marca: "", direto: t.estudio.ideiaToneDireto, caloroso: t.estudio.ideiaToneCaloroso },
    vazio: t.estudio.ideiaEmpty,
  }
  const ideia = ideiaDoAssistente(respostas, frases)

  const validos = [
    respostas.objetivo !== "",
    respostas.assunto.trim().length >= 3,
    podeSeguir(respostas),
  ]
  const podeAvancar = validos[passo]

  const mudar = <C extends keyof Respostas>(campo: C, valor: Respostas[C]) =>
    setRespostas((r) => ({ ...r, [campo]: valor }))

  const criar = () => {
    const q = new URLSearchParams({ formato, slides: String(slides), ideia })
    router.push(`/estudio/${brandId}?${q.toString()}`)
  }

  return (
    <div className="grid w-full max-w-xl gap-5">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase" aria-live="polite">
        {fmt(t.estudio.assistStep, { n: passo + 1 })}
      </p>

      {passo === 0 && (
        <fieldset className="grid gap-3">
          <legend className="text-base font-bold">{t.estudio.assistGoal}</legend>
          <div className="flex flex-wrap gap-2">
            {OBJETIVOS.map((o: Objetivo) => (
              <button
                key={o}
                type="button"
                onClick={() => mudar("objetivo", o)}
                aria-pressed={respostas.objetivo === o}
                className="min-h-11 rounded-full border border-input bg-card px-4 text-sm font-medium data-[on=true]:border-primary data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"
                data-on={respostas.objetivo === o}
              >
                {{
                  vender: t.estudio.assistGoalSell,
                  novidade: t.estudio.assistGoalNews,
                  lembrar: t.estudio.assistGoalRemember,
                  ensinar: t.estudio.assistGoalTeach,
                }[o]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {passo === 1 && (
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="assist-assunto">{t.estudio.assistSubject}</Label>
            <Input
              id="assist-assunto"
              value={respostas.assunto}
              maxLength={140}
              placeholder={t.estudio.assistSubjectPlaceholder}
              onChange={(e) => mudar("assunto", e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="assist-oferta">{t.estudio.assistOffer}</Label>
            <Textarea
              id="assist-oferta"
              value={respostas.oferta}
              maxLength={100}
              placeholder={t.estudio.assistOfferPlaceholder}
              onChange={(e) => mudar("oferta", e.target.value)}
              className="min-h-16"
            />
            <p className="text-xs text-muted-foreground">{t.estudio.assistOfferHint}</p>
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="grid gap-4">
          <fieldset className="grid gap-3">
            <legend className="text-base font-bold">{t.estudio.assistTone}</legend>
            <div className="flex flex-wrap gap-2">
              {TONS.map((tom: Tom) => (
                <button
                  key={tom}
                  type="button"
                  onClick={() => mudar("tom", tom)}
                  aria-pressed={respostas.tom === tom}
                  className="min-h-11 rounded-full border border-input bg-card px-4 text-sm font-medium data-[on=true]:border-primary data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"
                  data-on={respostas.tom === tom}
                >
                  {{ marca: t.estudio.assistToneBrand, direto: t.estudio.assistToneDirect, caloroso: t.estudio.assistToneWarm }[tom]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-1.5">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <SparklesIcon className="size-4 text-muted-foreground" aria-hidden />
              {t.estudio.assistPreview}
            </p>
            <p className="workspace-surface p-3 text-sm">{ideia}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="outline" disabled={passo === 0} onClick={() => setPasso((p) => p - 1)}>
          <ArrowLeftIcon />
          {t.estudio.assistBack}
        </Button>
        {passo < 2 ? (
          <Button type="button" size="sm" disabled={!podeAvancar} onClick={() => setPasso((p) => p + 1)}>
            {t.estudio.assistNext}
            <ArrowRightIcon />
          </Button>
        ) : (
          <Button type="button" size="sm" disabled={!podeAvancar} onClick={criar}>
            <SparklesIcon />
            {t.estudio.assistCreate}
          </Button>
        )}
      </div>
    </div>
  )
}
