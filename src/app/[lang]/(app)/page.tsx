import Link from "next/link"
import { Suspense } from "react"
import { ArrowRightIcon, ImageIcon, InboxIcon, WorkflowIcon } from "lucide-react"
import { Banner } from "@/components/mc/feedback"
import { Page } from "@/components/mc/page-header"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { daysLeft, num } from "@/lib/format"
import { fmt } from "@/lib/i18n/locale"
import { rich } from "@/lib/i18n/rich"
import { getT, pageTitle } from "@/server/i18n"
import { funnel, homeSummary, listAccounts, unreadTotal } from "@/server/queries"
import { requireUser } from "@/server/session"

export const generateMetadata = pageTitle((t) => t.home.title)

async function Overview() {
  const [user, { locale, t: all }] = await Promise.all([requireUser(), getT()])
  const [summary, accounts, activity, unread] = await Promise.all([
    homeSummary(user.id), listAccounts(user.id), funnel(user.id), unreadTotal(user.id),
  ])
  const t = all.home
  const firstName = user.name?.trim().split(/\s+/)[0] || accounts[0]?.username || user.email.split("@")[0]
  const attention = accounts.filter((account) => account.status !== "ok" || daysLeft(account.token_expires_at) <= 7).length
  const metric = (count: number) => num(count, locale)
  const steps = [
    { done: summary.accounts > 0, title: t.stepInstagram, text: t.stepInstagramText, href: "/conectar", action: t.connect },
    { done: summary.automations > 0, title: t.stepFirst, text: t.stepFirstText, href: "/automations/plantillas", action: t.stepFirstCta },
    { done: summary.live > 0, title: t.activateAutomation, text: t.stepLiveText, href: "/automations", action: t.stepLiveCta },
    { done: summary.comments > 0, title: t.stepComment, text: t.stepCommentText },
    { done: summary.humanReplies > 0, title: t.stepInbox, text: t.stepInboxText, href: "/inbox", action: t.stepInboxCta },
  ]
  const next = steps.find((step) => !step.done)
  const shortcuts = [
    { href: "/inbox", title: all.common.navInbox, icon: InboxIcon, count: unread },
    { href: "/posts", title: all.common.navPosts, icon: ImageIcon },
    { href: "/automations", title: all.common.navAutomations, icon: WorkflowIcon },
  ]
  const stats = [
    { label: t.statTriggered, count: activity.triggered },
    { label: t.statDmSent, count: activity.dm_sent },
    { label: t.statOpened, count: activity.opened },
    { label: t.statLinkSent, count: activity.link_sent },
  ]

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-display min-w-0 leading-tight wrap-anywhere">
          {rich(fmt(t.hello, { name: firstName }), { name: (name) => <span className="fc-accent">{name}</span> })}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
          <Link href="/conectar" className="inline-flex min-h-11 items-center hover:text-foreground hover:underline">
            {fmt(summary.accounts === 1 ? t.channelsOne : t.channelsOther, { n: metric(summary.accounts) })}
          </Link>
          <Link href="/contacts" className="inline-flex min-h-11 items-center hover:text-foreground hover:underline">
            {fmt(summary.contacts === 1 ? t.contactsOne : t.contactsOther, { n: metric(summary.contacts) })}
          </Link>
        </div>
      </header>

      <nav aria-label={t.shortcuts} className="grid gap-2 sm:grid-cols-3">
        {shortcuts.map(({ href, title, icon: Icon, count }) => (
          <Link key={href} href={href} className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold hover:border-brand/40 hover:bg-brand-subtle/25 sm:px-4">
            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">{title}</span>
            {!!count && <span className="rounded-pill bg-brand-subtle px-2 py-0.5 text-xs tabular-nums">{metric(count)}<span className="sr-only">{all.common.unreadSr}</span></span>}
            <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        ))}
      </nav>

      {attention > 0 && (
        <Banner
          tone="warning"
          title={fmt(attention === 1 ? t.accountAttentionOne : t.accountAttentionMany, { n: metric(attention) })}
          action={<Link href="/conectar" className={buttonVariants({ variant: "outline" })}>{t.review}</Link>}
        />
      )}

      <section aria-labelledby="home-week" className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="home-week" className="text-lg font-semibold">{t.weekTitle}</h2>
          <Link href="/painel" className="inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">{t.openDashboard}</Link>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
          {stats.map(({ label, count }) => (
            <div key={label} className="flex min-w-0 flex-col gap-1 bg-card px-4 py-3.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-heading text-xl font-semibold tabular-nums">{metric(count ?? 0)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {next && (
        <section aria-labelledby="home-next" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="grid gap-1">
            <h2 id="home-next" className="text-sm font-semibold">{next.title}</h2>
            <p className="text-sm text-muted-foreground">{next.text}</p>
          </div>
          {next.href && <Link href={next.href} className={buttonVariants()}>{next.action}<ArrowRightIcon aria-hidden /></Link>}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border">
        <Link href="/automations/plantillas" className="inline-flex min-h-11 items-center text-sm font-semibold text-link hover:underline">{t.allTemplates}</Link>
        <Link href="/automations/new" className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground hover:underline">{t.fromScratch}</Link>
      </div>
    </>
  )
}

export default function HomePage() {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-64 bg-muted/60" />}>
        <Overview />
      </Suspense>
    </Page>
  )
}
