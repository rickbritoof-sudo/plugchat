"use client"

// Fetch + cache for the hub card pictures.
//
// The hard part is not the request, it is not making it. Three caches, cheapest first:
//   1. module Map — same tab, survives a client-side navigation back to the hub;
//   2. sessionStorage — reload, same tab; the provider URL is public, so storing it is safe;
//   3. the route — asks the server, which consults the database and only calls the image door
//      when the card has never been generated.
//
// The component decides *when*: it mounts the hook with `enabled` false and flips it on when the
// card enters the viewport. Until then no request exists at all.

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ItemId } from "@/lib/estudio/catalogo"
import type { TipoCartao } from "@/lib/estudio/card-images"
import { urlDoCartao } from "@/lib/estudio/card-images"

type Estado = "idle" | "loading" | "ready" | "error"

const memoria = new Map<string, string>()
const CHAVE_SESSAO = "estudio:cards:v1"

const chave = (item: ItemId, tipo: TipoCartao) => `${item}:${tipo}`

function lerSessao(): Record<string, string> {
  if (typeof window === "undefined") return {}
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_SESSAO)
    return bruto ? (JSON.parse(bruto) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function gravarSessao(chaveCartao: string, url: string): void {
  if (typeof window === "undefined") return
  try {
    const atual = lerSessao()
    atual[chaveCartao] = url
    window.sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(atual))
  } catch {
    // Storage cheio or blocked in private mode: the module Map still holds this tab.
  }
}

/** A URL already known for a card, without touching the network. */
export function cartaoEmCache(item: ItemId, tipo: TipoCartao = "thumb"): string | null {
  return memoria.get(chave(item, tipo)) ?? lerSessao()[chave(item, tipo)] ?? null
}

/** Forgets one card everywhere. `?regen=1` on the route is the server half. */
export function esquecerCartao(item: ItemId, tipo: TipoCartao = "thumb"): void {
  const k = chave(item, tipo)
  memoria.delete(k)
  if (typeof window === "undefined") return
  try {
    const atual = lerSessao()
    delete atual[k]
    window.sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify(atual))
  } catch {
    // Nothing to forget.
  }
}

export function useCardImage({
  item,
  tipo = "thumb",
  initialSrc,
  enabled = true,
}: {
  item: ItemId
  tipo?: TipoCartao
  /** A URL the server already knows; skips the request and the placeholder flash. */
  initialSrc?: string
  /** False until the card is visible. The hook makes no request while false. */
  enabled?: boolean
}) {
  const k = chave(item, tipo)
  const [src, setSrc] = useState<string | null>(() => initialSrc ?? cartaoEmCache(item, tipo))
  const [estado, setEstado] = useState<Estado>(() => (src ? "ready" : "idle"))
  const vivo = useRef(true)

  useEffect(() => {
    vivo.current = true
    return () => {
      vivo.current = false
    }
  }, [])

  useEffect(() => {
    if (initialSrc) memoria.set(k, initialSrc)
  }, [initialSrc, k])

  const carregar = useCallback(async () => {
    if (src) return
    const conhecido = cartaoEmCache(item, tipo)
    if (conhecido) {
      setSrc(conhecido)
      setEstado("ready")
      return
    }

    setEstado("loading")
    const rota = urlDoCartao(item, tipo)
    try {
      // `redirect: "follow"` — the route answers 307 to the provider's public storage.
      const r = await fetch(rota, { redirect: "follow", cache: "no-store" })
      if (!r.ok) throw new Error(`card ${k}: ${r.status}`)
      // `r.url` is the final storage URL; the route URL would also work but costs a hop.
      const url = r.url || rota
      memoria.set(k, url)
      gravarSessao(k, url)
      if (vivo.current) {
        setSrc(url)
        setEstado("ready")
      }
    } catch {
      // The fetch can fail on CORS while the plain <img> would still load. Hand the browser the
      // route URL and let it decide; only `onError` in the component flips to the fallback.
      if (vivo.current) {
        setSrc(rota)
        setEstado("ready")
      }
    }
  }, [item, k, src, tipo])

  useEffect(() => {
    if (!enabled || src) return
    // Deferred by a microtask: the load is an external fetch, and the first paint should settle
    // before the card asks. It also keeps the React compiler lint honest about setState in effects.
    queueMicrotask(() => {
      void carregar()
    })
  }, [enabled, src, carregar])

  const falhar = useCallback(() => {
    if (!vivo.current) return
    setSrc(null)
    setEstado("error")
  }, [])

  return useMemo(
    () => ({ src, estado, falhar, carregar }),
    [src, estado, falhar, carregar],
  )
}
