import Link from "next/link"
import { Suspense } from "react"
import { ChevronRightIcon, ClockIcon, FileTextIcon, LanguagesIcon, MailIcon, Share2Icon, ShieldCheckIcon, TagIcon } from "lucide-react"
import { Page, PageHeader } from "@/components/mc/page-header"
import { OpsPanel } from "@/components/mc/ops"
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
    <OpsPanel id="fuso" title={s.timezone} meta={<ClockIcon className="size-4" aria-hidden />}>
      <div className="grid grid-cols-1 gap-3">
        <p className="text-sm text-muted-foreground">{s.timezoneText}</p>
        <TimezoneForm current={user.timezone} />
      </div>
    </OpsPanel>
  )
}

export default async function SettingsPage() {
  const { t } = await getT()
  const s = t.settings
  const items = [
    { href: "/conectar", icon: Share2Icon, title: s.itemAccounts, text: t.conectar.directoryIntro },
    { href: "/settings/security", icon: ShieldCheckIcon, title: s.itemSecurity, text: s.itemSecurityText },
    { href: "/settings/email", icon: MailIcon, title: s.itemEmail, text: s.itemEmailText },
    { href: "/contacts/etiquetas", icon: TagIcon, title: s.itemTags, text: t.contacts.description },
    { href: "/terminos", icon: FileTextIcon, title: s.itemTerms, text: s.itemTermsText },
  ]
  return (
    <Page>
      <PageHeader title={s.title} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,1fr)]">
        <nav aria-label={s.title} className="workspace-surface overflow-hidden">
          <ul className="divide-y divide-border">
            {items.map(({ href, icon: Icon, title, text }) => (
              <li key={href}>
                <Link href={href} className="group flex items-center gap-3 p-4 hover:bg-subtle/50 focus-visible:-outline-offset-2 sm:gap-4 sm:px-5">
                  <Icon className="size-5 shrink-0 text-muted-foreground group-hover:text-link" aria-hidden />
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="text-sm font-semibold">{title}</span>
                    <span className="text-sm text-muted-foreground">{text}</span>
                  </span>
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <OpsPanel id="idioma" title={s.language} meta={<LanguagesIcon className="size-4" aria-hidden />}>
            <div className="grid grid-cols-1 gap-3">
              <p className="text-sm text-muted-foreground">{s.languageText}</p>
              <LanguageSelect />
            </div>
          </OpsPanel>
          <Suspense fallback={<Skeleton className="h-36 w-full rounded-xl" />}>
            <TimezoneSection />
          </Suspense>
        </div>
      </div>
    </Page>
  )
}
