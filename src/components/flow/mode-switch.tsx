import Link from "next/link"
import { ListChecksIcon, WorkflowIcon } from "lucide-react"
import type { Messages } from "@/lib/i18n"

/** Choose how to edit an automation: the form (wizard) or the visual editor. */
export function ModeSwitch({
  id,
  current,
  t,
  onForm,
}: {
  id?: string
  current: "form" | "visual"
  t: Messages["flow"]
  onForm?: () => void
}) {
  const item = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3 sm:min-h-9"
  const active = `${item} bg-foreground text-background`
  const inactive = `${item} text-muted-foreground hover:bg-card hover:text-foreground`
  const form = <><ListChecksIcon className="size-4" aria-hidden />{t.modeForm}</>
  const visual = <><WorkflowIcon className="size-4" aria-hidden />{t.modeVisual}</>
  return (
    <div role="group" aria-label={t.modeLabel} className="inline-flex w-fit max-w-full gap-1 rounded-full bg-muted p-1 text-sm font-medium">
      {current === "form" ? (
        <span aria-current="page" className={active}>{form}</span>
      ) : onForm ? (
        <button type="button" className={inactive} onClick={onForm}>{form}</button>
      ) : (
        <Link href={id ? `/automations/${id}/edit` : "/automations/new"} className={inactive}>{form}</Link>
      )}
      {current === "visual" ? (
        <span aria-current="page" className={active}>{visual}</span>
      ) : (
        <Link href={id ? `/automations/${id}/flow` : "/automations/new?modo=visual"} className={inactive}>{visual}</Link>
      )}
    </div>
  )
}
