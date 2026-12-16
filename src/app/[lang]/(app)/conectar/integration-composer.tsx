"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { CheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { keepValues } from "@/lib/keep-values"
import { cn } from "@/lib/utils"
import { fmt } from "@/lib/i18n/locale"
import type { IntegrationPostLabels } from "@/lib/i18n/messages/integration-posts"
import { publishIntegrationPostAction, type PublishIntegrationState } from "./actions"

/**
 * Publishes straight through the stored token of one LinkedIn profile or Google Business
 * Profile location. The text is controlled so the counter follows it; on success the
 * form clears and the server-rendered list above picks up the new post.
 */
export function IntegrationComposer({
  accountId,
  provider,
  maxChars,
  allowImage = false,
  labels,
}: {
  accountId: string
  provider: "linkedin" | "gmb"
  maxChars: number
  allowImage?: boolean
  labels: IntegrationPostLabels
}) {
  const [state, action, pending] = useActionState<PublishIntegrationState, FormData>(publishIntegrationPostAction, {})
  const [text, setText] = useState("")
  const [seen, setSeen] = useState(state)
  const form = useRef<HTMLFormElement>(null)
  const bodyId = `integration-body-${accountId}`
  const over = text.length > maxChars

  // Clearing on success happens while rendering the new state, not in an effect, so the
  // empty textarea and the counter land in the same frame the server list refreshes in.
  if (seen !== state) {
    setSeen(state)
    if (state.ok) setText("")
  }
  useEffect(() => {
    if (state.ok) form.current?.reset()
  }, [state])

  return (
    <form ref={form} onSubmit={keepValues(action)} className="grid gap-3 rounded-lg border border-border bg-subtle/30 p-3" noValidate>
      <input type="hidden" name="provider" value={provider} />
      <input type="hidden" name="accountId" value={accountId} />
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor={bodyId} className="text-sm font-medium">
            {labels.bodyLabel}
          </label>
          <span className={cn("font-mono text-xs", over ? "text-destructive" : "text-muted-foreground")}>
            {fmt(labels.charCount, { n: text.length, max: maxChars })}
          </span>
        </div>
        <Textarea
          id={bodyId}
          name="body"
          rows={4}
          maxLength={maxChars}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={labels.bodyPlaceholder}
        />
      </div>
      <label className="grid gap-1.5 text-sm font-medium">
        {labels.linkLabel}
        <Input name="linkUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://" />
        <span className="text-xs font-normal text-muted-foreground">{labels.linkHint}</span>
      </label>
      {allowImage && (
        <label className="grid gap-1.5 text-sm font-medium">
          {labels.imageLabel}
          <Input name="mediaUrl" type="url" inputMode="url" autoComplete="off" placeholder="https://" />
          <span className="text-xs font-normal text-muted-foreground">{labels.imageHint}</span>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" className="min-h-11" disabled={pending || !text.trim() || over}>
          {pending ? labels.publishing : labels.publish}
        </Button>
        {state.error && (
          <p role="alert" className="min-w-0 text-sm text-destructive wrap-anywhere">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CheckIcon className="size-4" aria-hidden />
            {labels.publishedOk}
          </p>
        )}
      </div>
    </form>
  )
}
