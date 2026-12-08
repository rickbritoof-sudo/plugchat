"use client"

import { Maximize2Icon } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useT } from "@/components/i18n"

export function FeedPreview({ image, caption, kind }: { image: string; caption: string; kind: string }) {
  const { t } = useT()
  return (
    <Dialog>
      <DialogTrigger aria-label={`${t.posts.previewTitle} · ${caption || kind}`} className="group relative block size-full cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" className="size-full object-contain" loading="lazy" referrerPolicy="no-referrer" />
        <span className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full border border-border bg-card text-muted-foreground group-hover:text-foreground" aria-hidden>
          <Maximize2Icon className="size-3.5" />
        </span>
      </DialogTrigger>
      <DialogContent className="max-h-[88svh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle className="pr-10">{t.posts.previewTitle}</DialogTitle>
        <div className="grid min-w-0 place-items-center overflow-hidden rounded-lg bg-subtle/50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" className="max-h-[58svh] max-w-full object-contain" referrerPolicy="no-referrer" />
        </div>
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">{caption || t.posts.feedNoCaption}</p>
      </DialogContent>
    </Dialog>
  )
}
