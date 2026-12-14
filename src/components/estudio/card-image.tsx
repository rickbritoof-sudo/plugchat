"use client"

// The picture on a catalogue card, with a placeholder that never jumps and never blocks.
//
// The card is a server component, so this is the client island that talks to the route. It asks
// for the image only when it enters the viewport (IntersectionObserver, 200 px of head start)
// and keeps the previous surface while it loads. When the door fails, the fallback — usually the
// card's lucide glyph — stays put; the card never renders a broken image.

import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import type { ItemId } from "@/lib/estudio/catalogo"
import type { TipoCartao } from "@/lib/estudio/card-images"
import { useCardImage } from "@/hooks/use-card-image"

export function CardImage({
  item,
  tipo = "thumb",
  alt,
  initialSrc,
  fallback,
  className,
}: {
  item: ItemId
  tipo?: TipoCartao
  /** Describes the scene; the card's own label is next to it, so this is a detail. */
  alt: string
  /** A URL the page already knows, so the picture is present on first paint. */
  initialSrc?: string
  /** Shown while idle, loading or after a failure. */
  fallback: ReactNode
  className?: string
}) {
  const [visivel, setVisivel] = useState(false)
  const alvo = useRef<HTMLDivElement>(null)
  const { src, estado, falhar } = useCardImage({ item, tipo, initialSrc, enabled: visivel })

  useEffect(() => {
    const el = alvo.current
    if (!el || visivel) return
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada?.isIntersecting) {
          setVisivel(true)
          observador.disconnect()
        }
      },
      { rootMargin: "200px" },
    )
    observador.observe(el)
    return () => observador.disconnect()
  }, [visivel])

  const carregando = estado === "loading" || (!src && estado !== "error")

  return (
    <div
      ref={alvo}
      className={cn(
        "relative isolate grid place-items-center overflow-hidden rounded-lg bg-muted",
        tipo === "thumb" ? "aspect-[4/3]" : "aspect-[21/9]",
        className,
      )}
    >
      {carregando && (
        <span
          aria-hidden
          className="absolute inset-0 animate-pulse bg-gradient-to-br from-muted via-muted/60 to-muted"
        />
      )}

      {src ? (
        // The source is a redirect to the provider's storage and its size is chosen by the model.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onError={falhar}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span className="relative z-10 grid place-items-center p-3 text-muted-foreground">{fallback}</span>
      )}

      {/* A faint bottom shade keeps the label above the picture readable whatever the model drew. */}
      {src && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/25 to-transparent"
        />
      )}
    </div>
  )
}
