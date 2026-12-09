"use client"

import { useState } from "react"
import { ImageOffIcon } from "lucide-react"
import { useT } from "@/components/i18n"
import { fmt } from "@/lib/i18n/locale"
import { isManagedMedia, mediaHost } from "@/lib/post-upload"

/** One media item of a post preview. A URL that no longer answers shows a clear
 *  "media unavailable" state instead of the browser's broken-image icon, and a
 *  video seeks to its first frame so the card is not a blank rectangle. */
export function PostMedia({ url, video, label }: { url: string; video: boolean; label: string }) {
  const { t } = useT()
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="grid size-full place-items-center gap-1 bg-muted p-2 text-center text-xs text-muted-foreground">
        <ImageOffIcon className="size-5" aria-hidden />
        {isManagedMedia(url) ? t.posts.mediaUnavailable : fmt(t.posts.mediaSourceGone, { host: mediaHost(url) })}
      </div>
    )
  }
  return video ? (
    <video
      src={`${url}#t=0.1`}
      muted
      playsInline
      preload="metadata"
      aria-label={label}
      onError={() => setFailed(true)}
      className="size-full object-contain"
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={label} loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
  )
}
