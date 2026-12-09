import Link from "next/link"
import { Suspense } from "react"
import { ChevronRightIcon, ClockIcon, FileTextIcon, LanguagesIcon, MailIcon, Share2Icon, ShieldCheckIcon, TagIcon } from "lucide-react"
import { Page, PageHeader } from "@/components/mc/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { LanguageSelect } from "./language-select"
import { TimezoneForm } from "../conectar/timezone-form"

export const generateMetadata = pageTitle((t) => t.settings.title)

async function TimezoneSection() {
  const [{ t }, user] = await Promise.all([getT(), requireUser()])
  const s = t.settings
  return (
    <section aria-labelledby="fuso" className="workspace-surface flex flex-wrap items-center gap-3 p-4 md:max-w-2xl">
      <ClockIcon className="size-5 text-muted-foreground" aria-hidden />
      <span className="grid min-w-0 flex-1">
        <h2 id="fuso" className="font-medium">
          {s.timezone}
        </h2>
        <span className="text-xs text-muted-foreground">{s.timezoneText}</span>
      </span>
      <div className="w-full sm:w-72">
        <TimezoneForm current={user.timezone} />
      </div>
    </section>
  )
}

export default async function SettingsPage() {
  const { t } = await getT()
  const s = t.settings
  const items = [
    { href: "/conectar", icon: Share2Icon, title: s.itemAccounts, text: s.itemAccountsText, ready: true },
    { href: "/settings/security", icon: ShieldCheckIcon, title: s.itemSecurity, text: s.itemSecurityText, ready: true },
    { href: "/settings/email", icon: MailIcon, title: s.itemEmail, text: s.itemEmailText, ready: true },
    { href: "/terminos", icon: FileTextIcon, title: s.itemTerms, text: s.itemTermsText, ready: true },
    { href: "#", icon: TagIcon, title: s.itemTags, text: t.common.comingSoon, ready: false },
  ]
  return (
    <Page>
      <PageHeader title={s.title} />
      <ul className="workspace-surface grid divide-y divide-border overflow-hidden md:max-w-2xl">
        {items.map((i) => (
          <li key={i.href + i.title}>
            {i.ready ? (
              <Link href={i.href} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-subtle/50 focus-visible:-outline-offset-2">
                <i.icon className="size-5 text-muted-foreground" aria-hidden />
                <span className="grid flex-1">
                  <span className="font-medium">{i.title}</span>
                  <span className="text-xs text-muted-foreground">{i.text}</span>
                </span>
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            ) : (
              <div className="flex min-h-14 items-center gap-3 px-4 py-3 opacity-75" aria-disabled="true">
                <i.icon className="size-5 text-muted-foreground" aria-hidden />
                <span className="grid flex-1">
                  <span className="font-medium">{i.title}</span>
                  <span className="text-xs text-muted-foreground">{i.text}</span>
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
      <section aria-labelledby="idioma" className="workspace-surface flex flex-wrap items-center gap-3 p-4 md:max-w-2xl">
        <LanguagesIcon className="size-5 text-muted-foreground" aria-hidden />
        <span className="grid flex-1">
          <h2 id="idioma" className="font-medium">
            {s.language}
          </h2>
          <span className="text-xs text-muted-foreground">{s.languageText}</span>
        </span>
        <LanguageSelect />
      </section>
      <Suspense fallback={<Skeleton className="h-28 w-full rounded-xl md:max-w-2xl" />}>
        <TimezoneSection />
      </Suspense>
    </Page>
  )
}
