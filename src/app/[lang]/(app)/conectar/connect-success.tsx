import Link from "next/link"
import { ArrowRightIcon, CalendarClockIcon, CheckIcon, InboxIcon, WorkflowIcon } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { StatusBadge, type Status } from "@/components/mc/status-badge"
import type { Messages } from "@/lib/i18n"
import type { AccountRow } from "@/server/queries"
import { TimezoneForm } from "./timezone-form"

type Platform = "instagram" | "facebook"

function statusOf(account: AccountRow, t: Messages["conectar"]): { status: Status; label: string } {
  if (account.status === "disconnected") return { status: "draft", label: t.notConnected }
  if (account.status === "expired") return { status: "error", label: t.statusExpired }
  if (account.status === "missing_perms") return { status: "stopped", label: t.statusMissing }
  if (!account.webhooks_subscribed) return { status: "stopped", label: t.webhooksOff }
  return { status: "live", label: t.statusConnected }
}

/**
 * What the person sees the moment Meta sends them back: which account connected,
 * the time zone used by schedules, and the three things worth doing next.
 */
export function ConnectSuccess({
  platform,
  accounts,
  timezone,
  all,
}: {
  platform: Platform
  accounts: AccountRow[]
  timezone: string
  all: Messages
}) {
  const t = all.conectar
  const facebook = platform === "facebook"
  const shortcuts = [
    {
      href: "/automations/plantillas?bienvenida=1",
      icon: WorkflowIcon,
      title: t.nextAutomation,
      text: t.nextAutomationText,
    },
    { href: "/inbox", icon: InboxIcon, title: t.nextInbox, text: t.nextInboxText },
    { href: "/posts", icon: CalendarClockIcon, title: t.nextPosts, text: t.nextPostsText },
  ]

  return (
    <section
      aria-labelledby="connected-title"
      className="grid gap-4 rounded-xl border border-success/40 bg-success-subtle/50 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success text-white" aria-hidden>
          <CheckIcon className="size-5" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 id="connected-title" className="text-lg font-semibold">
            {facebook ? all.facebook.connectedTitle : t.connectedTitle}
          </h2>
          <p className="text-sm text-foreground/80">
            {facebook ? all.facebook.connectedText : t.connectedText}
          </p>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className="grid gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{accounts.length === 1 ? t.connectedAccount : t.connectedAccounts}</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {accounts.map((account) => {
              const status = statusOf(account, t)
              return (
                <li key={account.id} className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2">
                  <Avatar size="sm">
                    {account.profile_pic_url && <AvatarImage src={account.profile_pic_url} alt="" />}
                    <AvatarFallback>{account.username.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">@{account.username}</span>
                  <StatusBadge status={status.status} label={status.label} />
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <div className="grid content-start gap-2 rounded-lg border border-border bg-card p-3.5">
          <h3 className="text-sm font-semibold">{t.tzTitle}</h3>
          <p className="text-xs text-muted-foreground">{t.tzText}</p>
          <TimezoneForm current={timezone} />
        </div>
        <div className="grid content-start gap-1 rounded-lg border border-border bg-card p-3.5">
          <h3 className="pb-1 text-sm font-semibold">{t.nextTitle}</h3>
          <ul className="grid gap-0.5">
            {shortcuts.map(({ href, icon: Icon, title, text }) => (
              <li key={href}>
                <Link href={href} className="group flex items-start gap-2.5 rounded-md px-2 py-2 hover:bg-subtle">
                  <Icon className="mt-0.5 size-4 shrink-0 text-link" aria-hidden />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-sm font-semibold">{title}</span>
                    <span className="text-xs text-muted-foreground">{text}</span>
                  </span>
                  <ArrowRightIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
