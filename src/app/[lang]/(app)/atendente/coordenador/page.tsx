import Link from "next/link"
import { Suspense } from "react"
import { ArrowLeftIcon, CircleCheckIcon, CircleSlashIcon, StickyNoteIcon } from "lucide-react"
import { Banner } from "@/components/mc/feedback"
import { OpsEmpty, OpsPanel, OpsRow, OpsStat, OpsStats } from "@/components/mc/ops"
import { Page, PageHeader } from "@/components/mc/page-header"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { fmt, intlLocale } from "@/lib/i18n/locale"
import { getDb } from "@/server/db"
import { env } from "@/server/env"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { listAgents } from "@/server/ai/agents"
import { userTimezone } from "@/server/ai/dm"
import { coordinatorOverview } from "@/server/coordinator-panel"
import { Drafts } from "./drafts"
import { Keys } from "./keys"

export const generateMetadata = pageTitle((t) => t.ai.coordTitle)

const usd = (n: number) => (n < 0.01 ? n.toFixed(3) : n.toFixed(2))

async function Content() {
  const [user, { t, locale }] = await Promise.all([requireUser(), getT()])
  const a = t.ai
  const db = await getDb()
  const [o, agents, tz] = await Promise.all([
    coordinatorOverview(db, user.id, !!env.coordinatorSecret()),
    listAgents(db, user.id),
    userTimezone(db, user.id),
  ])
  const when = (d: Date) => {
    try {
      return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(d)
    } catch {
      return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "short", timeStyle: "short" }).format(d)
    }
  }

  const l = o.learning
  const discarded = Object.values(l.discarded).reduce((x, y) => x + y, 0)
  const learnLines = [
    l.activated.length && fmt(a.coordLearnActivated, { n: l.activated.length }),
    l.drafts && fmt(a.coordLearnDrafts, { n: l.drafts }),
    discarded && fmt(a.coordLearnDiscarded, { n: discarded }),
    l.consolidated && fmt(a.coordLearnConsolidated, { n: l.consolidated, max: 60 }),
    l.undone && fmt(a.coordLearnUndone, { n: l.undone }),
    ...l.overflow.map((x) => fmt(a.coordLearnOverflow, { agent: x.agent, n: x.lessons })),
  ].filter(Boolean) as string[]

  return (
    <div className="grid grid-cols-1 gap-5 wrap-anywhere max-sm:[&_[data-slot=button]]:min-h-11">
      {!o.configured && (
        <Banner tone="warning" title={a.coordOff}>
          {a.coordOffText}
        </Banner>
      )}

      <OpsStats>
        <OpsStat
          label={a.coordTitle}
          tone={o.configured ? "green" : "red"}
          value={
            <span className="inline-flex items-center gap-1.5">
              {o.configured ? <CircleCheckIcon className="size-3.5" aria-hidden /> : <CircleSlashIcon className="size-3.5" aria-hidden />}
              {o.configured ? a.coordOn : a.coordOff}
            </span>
          }
        />
        <OpsStat label={`${a.coordSpendTitle} · ${t.common.navGroupToday}`} value={`US$ ${usd(o.spendTodayUsd)}`} />
        <OpsStat label={a.coordKeysTitle} value={o.keys.length} tone={o.keys.length === 0 ? "amber" : undefined} />
      </OpsStats>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid grid-cols-1 gap-5">
          <OpsPanel id="coord-keys" title={a.coordKeysTitle} meta={o.keys.length > 0 ? o.keys.length : undefined}>
            <p className="mb-4 max-w-[68ch] text-sm text-muted-foreground">{a.coordKeysText}</p>
            <Keys
              apiUrl={`${env.publicUrl()}/api/coordinator/v1`}
              keys={o.keys.map((k) => ({ id: k.id, name: k.name, hint: k.hint, scope: k.scope, created: when(k.createdAt), lastUsed: k.lastUsedAt ? when(k.lastUsedAt) : null }))}
            />
          </OpsPanel>

          <OpsPanel id="coord-drafts" title={fmt(a.coordDraftsTitle, { n: o.drafts.length })} tone={o.drafts.length > 0 ? "amber" : undefined}>
            <p className="mb-4 max-w-[68ch] text-sm text-muted-foreground">{a.coordDraftsText}</p>
            <Drafts
              showAgent={agents.length > 1}
              drafts={o.drafts.map((d) => ({ id: d.id, kind: d.kind, question: d.question, answer: d.answer, when: when(d.createdAt), agent: d.agent }))}
            />
          </OpsPanel>

          <OpsPanel id="coord-notes" title={a.coordNotesTitle} meta={o.notes.length > 0 ? o.notes.length : undefined}>
            {o.notes.length === 0 ? (
              <OpsEmpty>{a.coordNotesEmpty}</OpsEmpty>
            ) : (
              <ul className="grid">
                {o.notes.map((n) => (
                  <OpsRow key={n.id}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <StickyNoteIcon className="size-3.5" aria-hidden />
                      <Link href={`/inbox?c=${n.contactId}`} className="font-medium text-link underline-offset-4 hover:underline">
                        {n.contact ?? a.coordContactFallback}
                      </Link>
                      <span>· {when(n.at)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-foreground">{n.text}</p>
                  </OpsRow>
                ))}
              </ul>
            )}
          </OpsPanel>
        </div>

        <div className="grid grid-cols-1 gap-5">
          <OpsPanel id="coord-spend" title={a.coordSpendTitle} tone={o.monthlyBudgetUsd > 0 && o.spendMonthUsd >= o.monthlyBudgetUsd ? "red" : undefined}>
            <p className="text-sm font-medium tabular-nums">
              {o.monthlyBudgetUsd > 0
                ? fmt(a.spend, { spent: o.spendMonthUsd.toFixed(2), budget: o.monthlyBudgetUsd.toFixed(2) })
                : fmt(a.spendNoLimit, { spent: o.spendMonthUsd.toFixed(2) })}
            </p>
            {o.monthlyBudgetUsd > 0 && (
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden>
                <div
                  className={o.spendMonthUsd >= o.monthlyBudgetUsd ? "h-full rounded-full bg-destructive" : "h-full rounded-full bg-brand"}
                  style={{ width: `${Math.min(100, Math.round((o.spendMonthUsd / o.monthlyBudgetUsd) * 100))}%` }}
                />
              </div>
            )}
          </OpsPanel>

          <OpsPanel id="coord-learn" title={a.coordLearnTitle}>
            {learnLines.length === 0 ? (
              <OpsEmpty>{a.coordLearnEmpty}</OpsEmpty>
            ) : (
              <ul className="grid gap-1.5 text-sm">
                {learnLines.map((x) => (
                  <li key={x} className="text-foreground">
                    {x}
                  </li>
                ))}
              </ul>
            )}
            {l.activated.length > 0 && (
              <ul className="mt-3 grid gap-1.5 border-t border-border pt-3 text-sm text-muted-foreground">
                {l.activated.map((x) => (
                  <li key={x.id} className="whitespace-pre-wrap">
                    • {x.text}
                  </li>
                ))}
              </ul>
            )}
          </OpsPanel>
        </div>
      </div>
    </div>
  )
}

export default async function CoordinatorPage() {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader
        title={t.ai.coordTitle}
        description={t.ai.coordDescription}
        action={
          <Link href="/atendente" className={buttonVariants({ variant: "ghost" })}>
            <ArrowLeftIcon aria-hidden /> {t.ai.title}
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Content />
      </Suspense>
    </Page>
  )
}
