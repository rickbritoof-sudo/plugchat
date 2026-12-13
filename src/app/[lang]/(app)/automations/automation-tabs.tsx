import Link from "next/link"
import { cn } from "@/lib/utils"
import { getT } from "@/server/i18n"

/** Automations tabs: your own, the templates and the sequences. */
export async function AutomationTabs({ current }: { current: string }) {
  const t = (await getT()).t.automations
  const TABS = [
    { href: "/automations", label: t.tabMine },
    { href: "/automations/plantillas", label: t.tabTemplates },
    { href: "/automations/secuencias", label: t.tabSequences, soon: true },
  ]
  return (
    <nav aria-label={t.tabsLabel} className="grid grid-cols-[1.35fr_1fr_1fr] gap-1 border-b border-border sm:flex sm:flex-wrap">
      {TABS.map((tab) => {
        const active = tab.href === current
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-11 min-w-0 items-center justify-center gap-1.5 py-2 text-center text-xs font-medium wrap-anywhere text-muted-foreground hover:text-foreground sm:px-3 sm:text-sm",
              active && "text-foreground after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-pill after:bg-primary",
            )}
          >
            {tab.label}
            {tab.soon && <span className="rounded-pill bg-muted px-1.5 py-px text-[0.6875rem] font-medium text-muted-foreground max-sm:sr-only">{t.soon}</span>}
          </Link>
        )
      })}
    </nav>
  )
}
