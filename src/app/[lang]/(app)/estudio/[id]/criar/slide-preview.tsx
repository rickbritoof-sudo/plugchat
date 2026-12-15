"use client"

// A slide document rendered in a sandboxed frame and scaled to the column width.
// The markup and CSS were sanitised by the server; the frame carries no scripts and only
// same-origin images (the private image route needs the session cookie).

import { useEffect, useRef, useState } from "react"
import { htmlDoSlide } from "@/lib/estudio/doc/render"
import type { DocSlideJson } from "@/lib/estudio/doc/tipos"

export function SlidePreview({ slide, title }: { slide: DocSlideJson; title: string }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [escala, setEscala] = useState(0.25)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const medir = () => {
      const largura = el.clientWidth
      if (largura > 0 && slide.width > 0) setEscala(largura / slide.width)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [slide.width])

  const html = htmlDoSlide({ markup: slide.markup, css: slide.css, sharedCss: slide.sharedCss ?? "" })

  return (
    <div
      ref={wrapRef}
      className="relative w-full overflow-hidden rounded-xl bg-subtle ring-1 ring-border"
      style={{ aspectRatio: `${slide.width} / ${slide.height}` }}
    >
      <iframe
        title={title}
        sandbox="allow-same-origin"
        srcDoc={html}
        tabIndex={-1}
        scrolling="no"
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        style={{
          width: slide.width,
          height: slide.height,
          transform: `scale(${escala})`,
        }}
      />
    </div>
  )
}
