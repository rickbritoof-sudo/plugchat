import Link from "next/link"
import { Logo } from "@/components/mc/logo"
import { getT, pageTitle } from "@/server/i18n"

export const generateMetadata = pageTitle((t) => t.legal.deletionTab)

export default async function DataDeletionPage() {
  const { t: all } = await getT()
  const t = all.legal
  return (
    <main className="mx-auto my-4 grid w-[calc(100%-2rem)] max-w-3xl gap-5 rounded-2xl border border-border bg-card px-5 py-7 text-base leading-relaxed wrap-anywhere sm:my-12 sm:gap-6 sm:p-10">
      <Link href="/produto" aria-label={all.auth.backToPlugchat} className="w-fit"><Logo size="sm" /></Link>
      <h1 className="border-b border-border pb-5 text-2xl font-bold sm:text-3xl">{t.deletionTitle}</h1>
      <ol className="grid list-decimal gap-2 pl-5">
        <li>{t.deletion1}</li>
        <li>{t.deletion2}</li>
        <li>{t.deletion3}</li>
      </ol>
      <p>{t.deletion4}</p>
    </main>
  )
}
