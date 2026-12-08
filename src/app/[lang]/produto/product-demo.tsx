"use client"

import { CalendarDaysIcon, MessageCircleIcon, SendIcon, UserRoundIcon } from "lucide-react"
import { useT } from "@/components/i18n"
import { StatusBadge } from "@/components/mc/status-badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { intlLocale } from "@/lib/i18n/locale"

export function ProductDemo() {
  const { locale, t: { product: t } } = useT()
  const date = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "numeric", timeZone: "UTC" })
  const steps = [
    { text: t.trigger, icon: MessageCircleIcon },
    { text: t.reply, icon: SendIcon },
    { text: t.capture, icon: UserRoundIcon },
  ]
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
    <section id="demonstracao" aria-labelledby="demo-title" className="min-w-0 scroll-mt-6 rounded-2xl border border-border bg-background p-3 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="demo-title" className="text-sm font-semibold">{t.demo}</h2>
        <p className="text-xs text-muted-foreground">{t.sample}</p>
      </div>
      <Tabs defaultValue="automation" className="min-w-0 gap-3">
        <TabsList className="grid w-full grid-cols-3 gap-1 rounded-lg p-1 group-data-horizontal/tabs:h-auto">
          <TabsTrigger value="automation" className="h-auto min-h-11 min-w-0 rounded-md px-1.5 text-xs data-active:bg-card sm:text-sm">{t.automation}</TabsTrigger>
          <TabsTrigger value="crm" className="h-auto min-h-11 min-w-0 rounded-md px-1.5 text-xs data-active:bg-card sm:text-sm">{t.crm}</TabsTrigger>
          <TabsTrigger value="publishing" className="h-auto min-h-11 min-w-0 rounded-md px-1.5 text-xs data-active:bg-card sm:text-sm">{t.publishing}</TabsTrigger>
        </TabsList>

        <TabsContent value="automation" className="workspace-surface min-h-62 space-y-4 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in">
          <h3 className="text-base font-semibold">{t.flowTitle}</h3>
          <ol className="grid gap-3">
            {steps.map(({ icon: Icon, text }) => (
              <li key={text} className="relative flex min-h-12 items-center gap-2.5 rounded-lg border border-border px-2.5 py-2 text-sm font-medium not-last:after:absolute not-last:after:top-full not-last:after:left-6 not-last:after:h-3 not-last:after:w-px not-last:after:bg-border">
                <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-subtle text-link">
                  <Icon className="size-4" aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ol>
        </TabsContent>
        <TabsContent value="crm" className="workspace-surface min-h-62 space-y-3 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in">
          <h3 className="text-base font-semibold">{t.contactTitle}</h3>
          <ul className="divide-y divide-border">
            {contacts.map(({ name, label, status }) => (
              <li key={name} className="flex min-h-13 flex-wrap items-center gap-2 py-2">
                <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{name[0]}</span>
                <span className="min-w-0 flex-1 text-sm font-medium">{name}</span>
                <StatusBadge status={status} label={label} />
              </li>
            ))}
          </ul>
        </TabsContent>
        <TabsContent value="publishing" className="workspace-surface min-h-62 space-y-3 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in">
          <h3 className="text-base font-semibold">{t.scheduleTitle}</h3>
          <ul className="divide-y divide-border">
            {posts.map(({ title, day, status }) => (
              <li key={day} className="flex min-h-13 flex-wrap items-center gap-2 py-2">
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
