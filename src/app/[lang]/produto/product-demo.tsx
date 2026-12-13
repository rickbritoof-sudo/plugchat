"use client"

import { CalendarDaysIcon, CheckIcon, SendIcon, UserRoundPlusIcon } from "lucide-react"
import { useT } from "@/components/i18n"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { StatusBadge } from "@/components/mc/status-badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { intlLocale } from "@/lib/i18n/locale"

/** A sample automation, kept separate from customer data on all public pages. */
export function SampleFlow() {
  const { t: { product: t } } = useT()
  const steps = [
    { label: t.trigger, detail: t.exampleComment, mark: <ChannelBadge channel="instagram" /> },
    { label: t.reply, detail: t.exampleDm, mark: <span className="grid size-8 place-items-center rounded-sm bg-brand text-white"><SendIcon className="size-4" /></span> },
    { label: t.capture, detail: t.personA, mark: <span className="grid size-8 place-items-center rounded-sm bg-success-subtle text-success"><UserRoundPlusIcon className="size-4" /></span> },
  ]
  return (
    <ol className="mx-auto grid w-full max-w-md gap-6">
      {steps.map(({ label, detail, mark }, index) => (
        <li key={label} className="sample-node relative flex items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-card sm:p-4 sm:odd:mr-12 sm:even:ml-12" style={{ animationDelay: `${index * 100}ms` }}>
          <span aria-hidden className="shrink-0">{mark}</span>
          <div className="grid min-w-0 flex-1 gap-1">
            <span className="text-xs leading-snug text-muted-foreground">{label}</span>
            <span className="text-sm font-semibold text-pretty">{detail}</span>
          </div>
          {index === 2 && <CheckIcon className="size-4 text-success" aria-hidden />}
        </li>
      ))}
    </ol>
  )
}

export function ProductDemo() {
  const { locale, t: { product: t } } = useT()
  const date = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "numeric", timeZone: "UTC" })
  const contacts = [
    { name: t.personA, label: t.newLead, status: "new" },
    { name: t.personB, label: t.inProgress, status: "draft" },
    { name: t.personC, label: t.qualified, status: "live" },
  ] as const
  const posts = [
    { title: t.postA, day: 10, status: "live" },
    { title: t.postB, day: 12, status: "live" },
    { title: t.postC, day: 15, status: "draft" },
  ] as const

  return (
    <section id="demonstracao" aria-labelledby="demo-title" className="min-w-0 scroll-mt-6 rounded-2xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-5 pb-3 sm:px-6">
        <h2 id="demo-title" className="text-base font-bold">{t.demo}</h2>
        <p className="text-xs text-muted-foreground">{t.sample}</p>
      </div>
      <Tabs defaultValue="automation" className="min-w-0 gap-0">
        <TabsList variant="line" aria-labelledby="demo-title" className="grid w-full grid-cols-[1.4fr_1fr_1fr] gap-0 px-2 group-data-horizontal/tabs:h-auto sm:grid-cols-3 sm:px-4">
          <TabsTrigger value="automation" className="h-auto min-h-11 min-w-0 rounded-md px-1 text-xs whitespace-normal data-active:text-link group-data-horizontal/tabs:after:bottom-0 after:bg-brand sm:text-sm">{t.automation}</TabsTrigger>
          <TabsTrigger value="crm" className="h-auto min-h-11 min-w-0 rounded-md px-1 text-xs whitespace-normal data-active:text-link group-data-horizontal/tabs:after:bottom-0 after:bg-brand sm:text-sm">{t.crm}</TabsTrigger>
          <TabsTrigger value="publishing" className="h-auto min-h-11 min-w-0 rounded-md px-1 text-xs whitespace-normal data-active:text-link group-data-horizontal/tabs:after:bottom-0 after:bg-brand sm:text-sm">{t.publishing}</TabsTrigger>
        </TabsList>

        <TabsContent value="automation" className="sample-canvas grid min-h-96 content-center rounded-b-2xl border-t border-border px-3 py-7 sm:px-7">
          <h3 className="sr-only">{t.flowTitle}</h3>
          <SampleFlow />
        </TabsContent>
        <TabsContent value="crm" className="min-h-96 space-y-5 rounded-b-2xl border-t border-border bg-background p-4 sm:p-7 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1">
          <h3 className="text-base font-semibold">{t.contactTitle}</h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3 shadow-card sm:px-5">
            {contacts.map(({ name, label, status }) => (
              <li key={name} className="flex min-h-20 flex-wrap items-center gap-2 py-2">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-subtle text-on-brand-subtle text-xs font-semibold">{name[0]}</span>
                <span className="min-w-0 flex-1 text-sm font-medium">{name}</span>
                <StatusBadge status={status} label={label} />
              </li>
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="publishing" className="min-h-96 space-y-5 rounded-b-2xl border-t border-border bg-background p-4 sm:p-7 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1">
          <h3 className="text-base font-semibold">{t.scheduleTitle}</h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-3 shadow-card sm:px-5">
            {posts.map(({ title, day, status }) => (
              <li key={day} className="flex min-h-20 flex-wrap items-center gap-2 py-2">
                <span className="flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-semibold tabular-nums">
                  <CalendarDaysIcon className="size-3.5" aria-hidden />{date.format(new Date(Date.UTC(2026, 11, day)))}
                </span>
                <span className="min-w-0 flex-1 text-sm font-medium">{title}</span>
                <StatusBadge status={status} label={status === "live" ? t.scheduled : t.draft} />
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>
    </section>
  )
}
