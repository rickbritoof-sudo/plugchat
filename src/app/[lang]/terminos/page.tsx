import Link from "next/link"
import { Logo } from "@/components/mc/logo"
import { TermsBody } from "@/components/mc/terms"
import { getT, pageTitle } from "@/server/i18n"

export const generateMetadata = pageTitle((t) => t.auth.termsTitle)

export default async function TermsPage() {
  const { locale, t } = await getT()
  return (
    <main className="mx-auto my-4 grid w-[calc(100%-2rem)] max-w-3xl gap-5 rounded-2xl border border-border bg-card px-5 py-7 text-base leading-relaxed wrap-anywhere sm:my-12 sm:gap-6 sm:p-10">
      <Link href="/" aria-label={t.auth.backToPlugchat} className="w-fit">
        <Logo size="sm" />
      </Link>
      <h1 className="border-b border-border pb-5 text-2xl font-bold sm:text-3xl">{t.auth.termsPageTitle}</h1>
      <TermsBody locale={locale} />
    </main>
  )
}
