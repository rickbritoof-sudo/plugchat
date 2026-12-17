"use client"

// The inspiration wall between the hub table and the shortcuts. Four columns of ~284px,
// search and type filter on top, each idea opens a modal with its details, the save toggle
// and the idea photo (generated through the image door, cached on the row), and "use in the
// idea" hands the title to the hub textarea.

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { ImageIcon, Loader2Icon, RefreshCwIcon, SearchIcon } from "lucide-react"
import { useT } from "@/components/i18n"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  gerarFotoIdeiaAction,
  listarIdeiasAction,
  recarregarIdeiasAction,
  salvarIdeiaAction,
} from "@/app/[lang]/(app)/estudio/acoes"
import type { IdeiaView } from "@/server/estudio/ideias"
import type { KitView } from "@/server/brand-kits"
import type { ContaLigavel } from "@/app/[lang]/(app)/estudio/marca-dialogo"
import { TIPOS_IDEIA, type TipoIdeia } from "@/lib/estudio/prompts"
import type { Messages } from "@/lib/i18n"

export type MuralProps = {
  marca: KitView | null
  conta: ContaLigavel | null
  /** Ideas loaded by the page for the initial brand; null when the door failed. */
  ideiasIniciais: IdeiaView[] | null
  marcaDasIdeias: string | null
  erroIdeiasInicial: string | null
  onUsarIdeia: (ideia: IdeiaView) => void
}

const TIPO_TODOS = "todos"

function rotuloTipo(t: Messages, kind: TipoIdeia): string {
  switch (kind) {
    case "date":
      return t.estudio.muralTipoDate
    case "trend":
      return t.estudio.muralTipoTrend
    case "offer":
      return t.estudio.muralTipoOffer
    default:
      return t.estudio.muralTipoOpportunity
  }
}

export function Mural({
  marca,
  conta,
  ideiasIniciais,
  marcaDasIdeias,
  erroIdeiasInicial,
  onUsarIdeia,
}: MuralProps) {
  const { t } = useT()

  // The initial brand already carries the ideas from the page; other brands load on
  // selection through the action. The initial state seeds the first paint.
  const usaIniciais = Boolean(marca && conta && marca.id === marcaDasIdeias)
  const [ideias, setIdeias] = useState<IdeiaView[] | null>(() =>
    usaIniciais ? (ideiasIniciais ?? null) : null,
  )
  const [erro, setErro] = useState<string | null>(() => (usaIniciais ? erroIdeiasInicial : null))
  const [busca, setBusca] = useState("")
  const [tipo, setTipo] = useState<string>(TIPO_TODOS)
  // Only the id is state; the open idea is derived from the list so a save or a new photo
  // shows inside the modal without reopening it.
  const [abertaId, setAbertaId] = useState<string | null>(null)
  const aberta = ideias?.find((i) => i.id === abertaId) ?? null
  const [gerandoFotoId, setGerandoFotoId] = useState<string | null>(null)

  useEffect(() => {
    if (!marca || !conta || usaIniciais) return
    let cancelado = false
    listarIdeiasAction({ brandKitId: marca.id })
      .then((r) => {
        if (cancelado) return
        if (r.ok) setIdeias(r.ideias)
        else {
          setErro(r.error)
          setIdeias([])
        }
      })
      .catch(() => {
        if (!cancelado) {
          setErro(t.estudio.muralErroText)
          setIdeias([])
        }
      })
    return () => {
      cancelado = true
    }
  }, [marca, conta, usaIniciais, t])

  const visiveis = useMemo(() => {
    let lista = ideias ?? []
    if (tipo !== TIPO_TODOS) lista = lista.filter((i) => i.kind === tipo)
    const q = busca.trim().toLowerCase()
    if (q) {
      lista = lista.filter((i) =>
        [i.title, i.hook, i.reason, i.image_query].join(" ").toLowerCase().includes(q),
      )
    }
    return lista
  }, [ideias, busca, tipo])

  const carregando = Boolean(marca && conta && !usaIniciais && ideias === null)

  const recarregar = () => {
    if (!marca) return
    recarregarIdeiasAction({ brandKitId: marca.id })
      .then((r) => {
        if (r.ok) setIdeias(r.ideias)
        else {
          setErro(r.error)
          setIdeias([])
        }
      })
      .catch(() => {
        setErro(t.estudio.muralErroText)
        setIdeias([])
      })
  }

  const alternarSalvar = (ideia: IdeiaView) => {
    if (!marca) return
    salvarIdeiaAction({ brandKitId: marca.id, ideiaId: ideia.id, salvo: !ideia.is_saved })
      .then((r) => {
        if (r.ok) {
          setIdeias((lista) => lista?.map((i) => (i.id === r.ideia.id ? r.ideia : i)) ?? lista)
        } else {
          toast.error(r.error)
        }
      })
      .catch(() => toast.error(t.estudio.muralErroText))
  }

  const gerarFoto = (ideia: IdeiaView, regerar: boolean) => {
    if (!marca || gerandoFotoId) return
    setGerandoFotoId(ideia.id)
    gerarFotoIdeiaAction({ brandKitId: marca.id, ideiaId: ideia.id, regerar })
      .then((r) => {
        if (r.ok) {
          setIdeias((lista) => lista?.map((i) => (i.id === r.ideia.id ? r.ideia : i)) ?? lista)
        } else {
          toast.error(r.error)
        }
      })
      .catch(() => toast.error(t.estudio.muralFotoErro))
      .finally(() => setGerandoFotoId(null))
  }

  if (!marca || !conta) {
    return (
      <section aria-labelledby="mural-title" className="mx-auto w-full max-w-[1184px]">
        <div className="grid gap-2">
          <h2 id="mural-title" className="text-lg font-semibold tracking-[-0.02em]">
            {t.estudio.muralTitle}
          </h2>
          <p className="text-xs text-muted-foreground">{t.estudio.muralSubtitle}</p>
        </div>
        <div className="mt-3 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center">
          {marca ? (
            <>
              <h3 className="text-base font-semibold">{t.estudio.muralSemContaTitle}</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t.estudio.muralSemContaText}</p>
              <p className="mt-3">
                <Link
                  href={`/estudio/${marca.id}`}
                  className="text-sm font-semibold underline underline-offset-2"
                >
                  {t.estudio.mesaOpenBrand}
                </Link>
              </p>
            </>
          ) : (
            <>
              <h3 className="text-base font-semibold">{t.estudio.muralSemMarcaTitle}</h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t.estudio.muralSemMarcaText}</p>
            </>
          )}
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="mural-title" className="mx-auto w-full max-w-[1184px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="grid gap-0.5">
          <h2 id="mural-title" className="text-lg font-semibold tracking-[-0.02em]">
            {t.estudio.muralTitle}
          </h2>
          <p className="text-xs text-muted-foreground">{t.estudio.muralSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={recarregar}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
        >
          <RefreshCwIcon className="size-4" aria-hidden />
          {t.estudio.muralRecarregar}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="relative inline-flex min-w-0 items-center">
          <SearchIcon className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={t.estudio.muralSearch}
            aria-label={t.estudio.muralSearch}
            className="h-9 w-full min-w-40 rounded-full border border-border bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </span>
        <div role="group" aria-label={t.estudio.muralTitle} className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTipo(TIPO_TODOS)}
            className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              tipo === TIPO_TODOS
                ? "border-foreground/25 bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground"
            }`}
          >
            {t.estudio.muralTipoTodos}
          </button>
          {TIPOS_IDEIA.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTipo(k)}
              className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                tipo === k
                  ? "border-foreground/25 bg-foreground text-background"
                  : "border-border bg-card text-muted-foreground hover:border-foreground/20 hover:text-foreground"
              }`}
            >
              {rotuloTipo(t, k)}
            </button>
          ))}
        </div>
      </div>

      {carregando ? (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl border border-border bg-card/60" />
          ))}
        </div>
      ) : erro ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center">
          <h3 className="text-base font-semibold">{t.estudio.muralErroTitle}</h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">{erro}</p>
          <button
            type="button"
            onClick={recarregar}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/90"
          >
            <RefreshCwIcon className="size-4" aria-hidden />
            {t.estudio.muralRecarregar}
          </button>
        </div>
      ) : visiveis.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-8 text-center">
          <h3 className="text-base font-semibold">{t.estudio.muralEmptyTitle}</h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">{t.estudio.muralEmptyText}</p>
          <button
            type="button"
            onClick={recarregar}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/90"
          >
            <RefreshCwIcon className="size-4" aria-hidden />
            {t.estudio.muralRecarregar}
          </button>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visiveis.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => setAbertaId(i.id)}
              className="workspace-surface flex min-w-0 flex-col gap-1.5 self-start rounded-xl border border-border p-3 text-left transition-colors hover:border-foreground/20 hover:bg-muted/40"
            >
              {i.photo_url && (
                // The provider's URL and the model's shape; the card crop is object-cover.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={i.photo_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="mb-1 aspect-[4/5] w-full rounded-lg object-cover"
                />
              )}
              <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                {rotuloTipo(t, i.kind)}
              </span>
              <span className="text-sm font-semibold leading-snug">{i.title}</span>
              <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">{i.hook}</span>
              <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">{i.reason}</span>
            </button>
          ))}
        </div>
      )}

      {aberta && (
        <Dialog
          open
          onOpenChange={(aberto: boolean) => {
            if (!aberto) setAbertaId(null)
          }}
        >
          <DialogContent className="grid max-h-[92svh] max-w-lg grid-rows-[auto_minmax(0,1fr)]">
            <DialogHeader>
              <DialogTitle>{aberta.title}</DialogTitle>
              <DialogDescription>{rotuloTipo(t, aberta.kind)}</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 overflow-y-auto text-sm">
              {aberta.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={aberta.photo_url}
                  alt=""
                  className="max-h-[46svh] w-full rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/40 text-xs text-muted-foreground">
                  <ImageIcon className="size-5" aria-hidden />
                  <span>{t.estudio.muralFotoVazia}</span>
                </div>
              )}
              <div>
                <span className="text-xs text-muted-foreground">{t.estudio.muralHookLabel}</span>
                <p>{aberta.hook}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{t.estudio.muralReasonLabel}</span>
                <p>{aberta.reason}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{t.estudio.muralImageLabel}</span>
                <p>{aberta.image_query}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => alternarSalvar(aberta)}
                className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/90"
              >
                {aberta.is_saved ? t.estudio.muralSalvo : t.estudio.muralSalvar}
              </button>
              <button
                type="button"
                onClick={() => gerarFoto(aberta, Boolean(aberta.photo_url))}
                disabled={gerandoFotoId !== null}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-semibold transition-colors hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {gerandoFotoId === aberta.id ? (
                  <Loader2Icon className="size-4 animate-spin" aria-hidden />
                ) : (
                  <ImageIcon className="size-4" aria-hidden />
                )}
                {gerandoFotoId === aberta.id
                  ? t.estudio.muralFotoGerando
                  : aberta.photo_url
                    ? t.estudio.muralFotoRegerar
                    : t.estudio.muralFotoGerar}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUsarIdeia(aberta)
                  setAbertaId(null)
                }}
                className="inline-flex h-9 items-center rounded-full border border-border bg-card px-4 text-sm font-semibold transition-colors hover:bg-muted/40"
              >
                {t.estudio.muralUsarIdeia}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
