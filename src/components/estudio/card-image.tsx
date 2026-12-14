"use client"

// The picture on a catalogue card, with a placeholder that never jumps and never blocks.
//
// A card with an animated preview (scraped from the studio catalogue and built by
// tools/cards/build-cards.mjs) plays it straight from /public: `<picture>` prefers the animated
// WebP and falls back to the GIF, both lazy. A card without one keeps the generated still, which
// is the client island that talks to the route: it asks for the image only when it enters the
// viewport (IntersectionObserver, 200 px of head start) and keeps the previous surface while it
// loads. When the door fails, the fallback — usually the card's lucide glyph — stays put; the card
// never renders a broken image.

import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "@/lib/utils"
import type { ArteAnimada, ItemId } from "@/lib/estudio/catalogo"
import type { TipoCartao } from "@/lib/estudio/card-images"
import { useCardImage } from "@/hooks/use-card-image"

export function CardImage({
  item,
  tipo = "thumb",
  alt,
  initialSrc,
  fallback,
  animacao,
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
  /** Animated preview on disk. Skips the route, the cache and the provider entirely. */
  animacao?: ArteAnimada
  className?: string
}) {
  const [visivel, setVisivel] = useState(false)
  const alvo = useRef<HTMLDivElement>(null)
  const { src, estado, falhar } = useCardImage({
    item,
    tipo,
    initialSrc,
    enabled: visivel && !animacao,
  })

  useEffect(() => {
    const el = alvo.current
    if (!el || visivel || animacao) return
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
  }, [visivel, animacao])

  const carregando = !animacao && (estado === "loading" || (!src && estado !== "error"))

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

      {animacao ? (
        <picture>
          <source srcSet={animacao.webp} type="image/webp" />
          <img
            src={animacao.gif}
            alt={alt}
            loading="lazy"
            decoding="async"
            fetchPriority="low"
            className="absolute inset-0 size-full object-cover"
          />
        </picture>
      ) : src ? (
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
      {(animacao || src) && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/25 to-transparent"
        />
      )}
    </div>
  )
}
