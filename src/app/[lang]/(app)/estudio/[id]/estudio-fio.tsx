"use client"

// The thread screen. A thread is not an image with N slides: it is N texts that answer each
// other. There is no canvas, no photo and no draft — the Plugchat publishes single posts, so
// a thread ends as text on the clipboard. Saying that on the screen is cheaper than a button
// that promises a thread and posts one tweet.

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { CheckIcon, ClipboardIcon, DownloadIcon, ScrollTextIcon, Wand2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { FIO_MAX, type Copy, type Marca } from "@/lib/brand-contract"
import { fmt } from "@/lib/i18n/locale"
import { criarPecaAction } from "./acoes"

/** A file name a text editor accepts: no accents, no spaces. */
function nomeDoArquivo(marca: string): string {
  const limpo = marca
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${limpo || "peca"}-fio.txt`
}

export function EstudioFio({ kit, contaId, restantesIniciais, inicial }: {
  kit: Marca
  contaId: string
  restantesIniciais: number
  inicial: { partes: number; ideia: string }
}) {
  const { t } = useT()
  const [ideia, setIdeia] = useState(inicial.ideia)
  const [partes, setPartes] = useState(Math.min(8, Math.max(2, inicial.partes)))
  const [copy, setCopy] = useState<Copy | null>(null)
  const [restantes, setRestantes] = useState(restantesIniciais)
  const [copiado, setCopiado] = useState<number | "tudo" | null>(null)
  const [pending, start] = useTransition()

  const textos = copy?.slides.map((s) => s.headline) ?? []
  const longos = textos.filter((p) => p.length > FIO_MAX).length
  const total = textos.reduce((n, p) => n + p.length, 0)

  const gerar = () =>
    start(async () => {
      if (!contaId) return
      const r = await criarPecaAction({
        accountId: contaId,
        brandKitId: kit.id,
        format: "text-fio",
        idea: ideia,
        slideCount: partes,
      })
      if (!r.ok) {
        toast.error(r.code === "limit" ? t.estudio.limitReached : r.error)
        return
      }
      setCopy(r.job.copy)
      setRestantes(r.job.restantes)
      setCopiado(null)
      toast.success(t.estudio.fioReady)
    })

  const copiar = async (texto: string, chave: number | "tudo") => {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(chave)
      // The tick is a receipt, not a state: it goes back to the copy icon after a beat.
      setTimeout(() => setCopiado((c) => (c === chave ? null : c)), 1600)
    } catch {
      toast.error(t.estudio.fioCopyFailed)
    }
  }

  const baixar = () => {
    const texto = textos.join("\n\n")
    const url = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = nomeDoArquivo(kit.name)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  const editar = (i: number, valor: string) =>
    setCopy((c) => {
      if (!c) return c
      const lista = [...c.slides]
      lista[i] = { ...lista[i], headline: valor }
      return { ...c, slides: lista }
    })

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[20rem_minmax(0,1fr)]">
      {/* Brand and order: what the model reads, and how many parts. */}
      <aside className="grid min-w-0 content-start gap-3">
        <div className="workspace-surface grid gap-2 p-4 wrap-anywhere">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t.estudio.brandTitle}</p>
          <p className="text-base font-bold">{kit.name}</p>
          {kit.tone && <p className="text-sm text-muted-foreground">{kit.tone}</p>}
          <div className="flex items-center gap-1.5 pt-1" aria-hidden>
            {[kit.colors.primary, kit.colors.secondary, kit.colors.accent].map((cor, i) => (
              <span key={i} className="size-4 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: cor }} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{fmt(t.estudio.remaining, { n: restantes })}</p>
        </div>

        <div className="workspace-surface grid gap-3 p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="fio-ideia">{t.estudio.idea}</Label>
            <Textarea
              id="fio-ideia"
              value={ideia}
              maxLength={600}
              placeholder={t.estudio.fioIdeaPlaceholder}
              onChange={(e) => setIdeia(e.target.value)}
              className="min-h-24"
            />
          </div>

          <div className="grid gap-1.5">
            <p className="text-sm font-medium">{t.estudio.fioParts}</p>
            <div role="group" aria-label={t.estudio.fioParts} className="flex flex-wrap gap-1">
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <Button
                  key={n}
                  type="button"
                  size="sm"
                  variant={partes === n ? "default" : "outline"}
                  aria-pressed={partes === n}
                  onClick={() => setPartes(n)}
                >
                  {n}
                </Button>
              ))}
            </div>
          </div>

          <Button
            loading={pending}
            disabled={pending || ideia.trim().length < 3 || !contaId}
            onClick={gerar}
          >
            <Wand2Icon />
            {pending ? t.estudio.generating : copy ? t.estudio.fioRegenerate : t.estudio.fioGenerate}
          </Button>
          <p className="text-xs text-muted-foreground">{t.estudio.fioNoPublish}</p>
        </div>
      </aside>

      {/* The parts, editable, each with its own counter. */}
      <section className="grid min-w-0 content-start gap-3">
        {!copy ? (
          <div className="workspace-surface grid justify-items-center gap-2 px-4 py-12 text-center">
            <ScrollTextIcon className="size-7 text-muted-foreground" aria-hidden />
            <p className="text-sm font-medium">{t.estudio.fioEmptyTitle}</p>
            <p className="max-w-[44ch] text-xs text-muted-foreground">{t.estudio.fioEmptyText}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                {fmt(t.estudio.fioCount, { n: textos.length })} · {fmt(t.estudio.fioChars, { n: total })}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={longos > 0}
                  onClick={() => copiar(textos.join("\n\n"), "tudo")}
                >
                  {copiado === "tudo" ? <CheckIcon /> : <ClipboardIcon />}
                  {copiado === "tudo" ? t.estudio.fioCopied : t.estudio.fioCopyAll}
                </Button>
                <Button size="sm" variant="outline" onClick={baixar}>
                  <DownloadIcon />
                  {t.estudio.fioDownload}
                </Button>
              </div>
            </div>

            {longos > 0 && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {fmt(t.estudio.fioTooLong, { n: longos })}
              </p>
            )}

            {textos.map((parte, i) => {
              const excede = parte.length > FIO_MAX
              return (
                <article key={i} className="workspace-surface grid gap-2 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {fmt(t.estudio.fioPart, { n: i + 1 })}
                    </p>
                    <div className="flex items-center gap-2">
                      <span
                        className={excede ? "text-xs font-semibold text-destructive" : "text-xs text-muted-foreground"}
                        aria-live="polite"
                      >
                        {fmt(t.estudio.fioLimit, { n: parte.length })}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={excede || !parte.trim()}
                        onClick={() => copiar(parte, i)}
                      >
                        {copiado === i ? <CheckIcon /> : <ClipboardIcon />}
                        {copiado === i ? t.estudio.fioCopied : t.estudio.fioCopy}
                      </Button>
                    </div>
                  </div>
                  <Textarea
                    value={parte}
                    aria-invalid={excede}
                    onChange={(e) => editar(i, e.target.value)}
                    className="min-h-24 resize-y"
                  />
                </article>
              )
            })}
          </>
        )}
      </section>
    </div>
  )
}
