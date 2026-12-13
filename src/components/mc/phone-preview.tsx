"use client"

import { useState } from "react"
import { ExternalLinkIcon, HeartIcon, ImageIcon, UserIcon } from "lucide-react"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Message } from "@/lib/message"
import { fmt } from "@/lib/i18n/locale"
import { useT } from "@/components/i18n"

type View = "post" | "comments" | "dm"

/**
 * Drawn preview, not an Instagram screenshot. It updates while typing.
 * The drawing is aria-hidden; screen readers read the text summary.
 */
export function PhonePreview({
  username,
  comment,
  messages,
}: {
  username: string
  comment: string
  messages: Message[]
}) {
  const [view, setView] = useState<View>("dm")
  const { t: all } = useT()
  const t = all.ui
  const summary =
    view === "dm"
      ? fmt(t.previewDm, { text: messages.map((m) => m.text).join(" / ") || t.noMessages })
      : view === "comments"
        ? fmt(t.previewComment, { comment })
        : t.previewPost

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[var(--tk-layout-phone-width)] grid-cols-[minmax(0,1fr)] gap-3">
      <Tabs value={view} onValueChange={(v) => setView(v as View)} className="min-w-0">
        <TabsList aria-label={t.previewTabs} className="w-full group-data-horizontal/tabs:h-auto">
          <TabsTrigger value="post" className="min-h-11 text-xs data-active:bg-card sm:min-h-9">{t.tabPost}</TabsTrigger>
          <TabsTrigger value="comments" className="min-h-11 text-xs data-active:bg-card sm:min-h-9">{t.tabComments}</TabsTrigger>
          <TabsTrigger value="dm" className="min-h-11 text-xs data-active:bg-card sm:min-h-9">{t.tabDm}</TabsTrigger>
        </TabsList>
      </Tabs>
      <p className="sr-only" aria-live="polite">
        {summary}
      </p>
      <div
        aria-hidden
        className="flex h-[clamp(22rem,62svh,33rem)] w-full min-w-0 flex-col overflow-hidden rounded-phone border-[5px] border-foreground bg-card text-foreground"
      >
        <div className="mx-auto mt-2 h-1.5 w-16 shrink-0 rounded-pill bg-foreground" />
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
          <div className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-subtle text-on-brand-subtle">
            <UserIcon className="size-4" />
          </div>
          <span className="truncate text-sm font-semibold">{username}</span>
        </div>

        {view === "post" && (
          <div className="grid flex-1 place-content-center justify-items-center gap-2 bg-subtle/60 text-sm text-muted-foreground">
            <ImageIcon className="size-7" />
            {t.yourPost}
          </div>
        )}

        {view === "comments" && (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 text-[13px] wrap-anywhere">
            <div className="flex gap-2">
              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-muted"><UserIcon className="size-4 text-muted-foreground" /></div>
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-semibold">{t.someone}</span> <span className="text-muted-foreground">{t.now}</span>
                </p>
                <p>{comment}</p>
                <p className="mt-1 text-muted-foreground">{t.reply}</p>
              </div>
              <HeartIcon className="size-3.5 shrink-0 text-muted-foreground" />
            </div>
          </div>
        )}

        {view === "dm" && (
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 text-[13px] leading-snug wrap-anywhere">
            <div className="mt-auto" />
            {messages.length === 0 && <p className="m-auto text-xs text-muted-foreground">{t.writeFirst}</p>}
            {messages.map((m, i) => {
              // the person's tap: the first reply button, if a message follows
              const tap = i < messages.length - 1 ? m.buttons.find((b) => b.type === "postback") : undefined
              return (
                <div key={i} className="contents">
                  <div className="grid max-w-[88%] shrink-0 gap-1 self-start">
                    <div className="rounded-2xl rounded-bl-md bg-muted px-3 py-2 whitespace-pre-wrap">
                      {m.text || "…"}
                    </div>
                    {m.buttons.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-center gap-1 rounded-lg bg-brand-subtle px-3 py-2 text-center font-semibold text-on-brand-subtle"
                      >
                        {b.title || t.button}
                        {b.type === "url" && <ExternalLinkIcon className="size-3" />}
                      </div>
                    ))}
                  </div>
                  {tap && (
                    <div className="max-w-[75%] shrink-0 self-end rounded-2xl rounded-br-md bg-bubble-out px-3 py-2 text-on-bubble">
                      {tap.title}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <div className="m-3 shrink-0 rounded-pill border border-border px-4 py-2 text-xs text-muted-foreground">{t.messagePlaceholder}</div>
      </div>
    </div>
  )
}
