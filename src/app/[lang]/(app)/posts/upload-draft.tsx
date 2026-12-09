"use client"

import { useState } from "react"
import { ImageOffIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useT } from "@/components/i18n"
import { isManagedMedia, isVideoMedia, mediaHost, uploadTypes } from "@/lib/post-upload"
import { fmt } from "@/lib/i18n/locale"
import { editUploadedDraftAction } from "./actions"

export function CarouselPreview({ mediaUrls }: { mediaUrls: string[] }) {
  const { t } = useT()
  const [active, setActive] = useState(0)
  const [broken, setBroken] = useState<string[]>([])
  const index = Math.min(active, mediaUrls.length - 1)
  const url = mediaUrls[index]
  if (!url) return <p>{t.posts.noMedia}</p>
  const label = fmt(t.posts.carouselPosition, { item: index + 1, total: mediaUrls.length })
  const markBroken = () => setBroken((all) => (all.includes(url) ? all : [...all, url]))
  return (
    <div className="grid size-full grid-rows-[minmax(0,1fr)_auto]">
      {broken.includes(url) ? (
        <div className="grid size-full place-items-center gap-1 bg-muted p-2 text-center text-xs text-muted-foreground">
          <ImageOffIcon className="size-5" aria-hidden />
          {isManagedMedia(url) ? t.posts.mediaUnavailable : fmt(t.posts.mediaSourceGone, { host: mediaHost(url) })}
        </div>
      ) : isVideoMedia(url) ? (
        <video key={url} src={`${url}#t=0.1`} aria-label={label} muted controls playsInline preload="metadata" onError={markBroken} className="size-full object-contain" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} className="size-full object-contain" loading="lazy" onError={markBroken} />
      )}
      <div className="flex items-center justify-between gap-2 bg-background px-2 text-xs">
        <Button size="sm" className="min-h-11" variant="ghost" disabled={index === 0} onClick={() => setActive(index - 1)}>{t.posts.batchPrevious}</Button>
        <span role="status">{label}</span>
        <Button size="sm" className="min-h-11" variant="ghost" disabled={index + 1 === mediaUrls.length} onClick={() => setActive(index + 1)}>{t.posts.batchNext}</Button>
      </div>
    </div>
  )
}

export function UploadedDraftEditor({ accountId, platform, post }: {
  accountId: string; platform: string
  post: { id: string; type: string; mediaUrls: string[]; caption: string; hashtags: string; firstComment: string | null }
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const types = post.type === "carousel" ? (["carousel"] as const) : uploadTypes(post.mediaUrls[0] ?? "", platform)
  if (!open) return <Button className="min-h-11" variant="outline" onClick={() => { setError(""); setOpen(true) }}>{t.posts.uploadEdit}</Button>
  return (
    <form className="grid gap-3 rounded-lg border p-3" onSubmit={async (e) => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      setError("")
      setPending(true)
      try {
        const result = await editUploadedDraftAction(accountId, post.id, String(fields.get("type")), {
          caption: String(fields.get("caption")), hashtags: String(fields.get("hashtags")), firstComment: String(fields.get("firstComment")),
        })
        if (!result.ok) setError(result.message || t.posts[`uploadError_${result.code}`])
        else {
          toast.success(t.posts.draftSaved)
          setOpen(false)
        }
      } catch {
        setError(t.posts.uploadError_failed)
      } finally {
        setPending(false)
      }
    }}>
      <fieldset className="grid min-w-0 gap-3" disabled={pending}>
        <label className="grid gap-1 text-sm">{t.posts.fieldType}
          <select className="h-11 rounded-md border bg-background px-2" name="type" defaultValue={post.type}>
            {types.map((type) => <option key={type} value={type}>{t.posts[`type_${type}`]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">{t.posts.fieldCaption}<Textarea name="caption" rows={3} defaultValue={post.caption} maxLength={platform === "threads" ? 500 : 2200} /></label>
        <label className="grid gap-1 text-sm">{t.posts.fieldHashtags}<Input className="min-h-11" name="hashtags" defaultValue={post.hashtags} /></label>
        <label className="grid gap-1 text-sm">{t.posts.fieldFirstComment}<Input className="min-h-11" name="firstComment" defaultValue={post.firstComment ?? ""} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" type="submit">{t.posts.saveDraft}</Button>
          <Button className="min-h-11" type="button" variant="outline" onClick={() => setOpen(false)}>{t.posts.cancel}</Button>
        </div>
      </fieldset>
    </form>
  )
}
