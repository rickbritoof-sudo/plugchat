"use client"

import Link from "next/link"
import { ArrowRightIcon, CircleFadingPlusIcon, ListOrderedIcon, MessageCircleIcon, RadioIcon, SendIcon, UserPlusIcon } from "lucide-react"
import { ChannelBadge } from "@/components/mc/channel-icons"
import { OpsPill } from "@/components/mc/ops"
import type { Template, TemplateIcon } from "@/lib/templates"
import { cn } from "@/lib/utils"
import { useT } from "@/components/i18n"

const ICONS: Record<TemplateIcon, typeof MessageCircleIcon> = {
  comment: MessageCircleIcon,
  follow: UserPlusIcon,
  dm: SendIcon,
  story: CircleFadingPlusIcon,
  sequence: ListOrderedIcon,
  live: RadioIcon,
}

/** Template card for Home and Templates. The ones that are not ready say Coming soon. */
export function TemplateCard({ t, detailed = false }: { t: Template; detailed?: boolean }) {
  const Icon = ICONS[t.icon]
  const { t: m } = useT()
  const body = (
    <>
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <ChannelBadge channel={t.channel} />
          <span className="grid size-8 place-items-center rounded-lg bg-brand-subtle text-on-brand-subtle">
            <Icon className="size-4" aria-hidden />
          </span>
        </span>
        {t.popular ? (
          <OpsPill tone="blue">{m.common.popular}</OpsPill>
        ) : !t.ready ? (
          <OpsPill>{m.common.comingSoon}</OpsPill>
        ) : null}
      </span>
      <span className="grid gap-1">
        <span className="font-heading text-base leading-snug font-semibold text-balance text-foreground">{t.title}</span>
        <span className="text-sm text-muted-foreground">{t.description}</span>
      </span>
      {detailed && (
        <ol className="grid gap-2 border-t border-border pt-3 text-[0.8125rem] leading-5">
          {t.steps.map((s, i) => (
            <li key={s} className="relative flex gap-2 after:absolute after:top-5 after:-bottom-2 after:left-2.5 after:w-px after:bg-border last:after:hidden">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[0.6875rem] font-semibold tabular-nums">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      )}
      <span className={cn("mt-auto flex items-center gap-1 text-sm font-semibold", t.ready ? "text-link" : "text-muted-foreground")}>
        {t.ready ? m.common.useTemplate : t.href ? m.common.seeHowItWorks : m.common.verySoon}
        {(t.ready || t.href) && <ArrowRightIcon className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden />}
      </span>
    </>
  )
  const cls = cn(
    "group workspace-surface flex flex-col gap-4 p-4 wrap-anywhere transition-colors sm:p-5",
    (t.ready || t.href) && "hover:border-brand/50 focus-visible:border-brand",
    !t.ready && "bg-card/70",
  )
  return t.href ? (
    <Link href={t.href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls} aria-disabled>
      {body}
    </div>
  )
}
