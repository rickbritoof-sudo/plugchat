import Link from "next/link"
import { ArrowRightIcon, CalendarDaysIcon, MessagesSquareIcon, UsersIcon } from "lucide-react"
import { Horizon } from "@/components/mc/horizon"
import { Logo } from "@/components/mc/logo"
import { buttonVariants } from "@/components/ui/button"
import { rich } from "@/lib/i18n/rich"
import { cn } from "@/lib/utils"
import { getT, pageTitle } from "@/server/i18n"
import { ProductDemo } from "./product-demo"

export const generateMetadata = pageTitle((t) => t.product.title)

export default async function ProductPage() {
  const { t: all } = await getT()
  const t = all.product
  const features = [
    { title: t.automation, description: t.automationText, icon: MessagesSquareIcon },
    { title: t.crm, description: t.crmText, icon: UsersIcon },
    { title: t.publishing, description: t.publishingText, icon: CalendarDaysIcon },
  ]

  return (
    <div className="min-h-svh bg-card">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <Link href="/produto" className="inline-flex min-h-11 items-center rounded-lg">
            <Logo size="sm" />
          </Link>
          <Link href="/login" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>
            {all.auth.loginTitle}
          </Link>
        </div>
      </header>

      <main>
        <section className="pc-public-hero">
          <Horizon />
          <div className="pc-public-intro relative mx-auto grid max-w-7xl content-center gap-5 px-5 pt-10 sm:gap-6 sm:px-8 sm:pt-16 lg:min-h-[min(39vw,36rem)] lg:py-16">
            <h1 className="max-w-[16ch] text-balance text-[clamp(2.4rem,5.3vw,4.7rem)] leading-[1.07] font-bold tracking-[-0.05em] wrap-anywhere lg:max-w-[49%]">
              {rich(t.headline, { em: (word) => <em className="fc-accent text-link">{word}</em> })}
            </h1>
            <p className="max-w-[39ch] text-pretty text-base leading-relaxed text-slate-600 sm:text-lg sm:leading-relaxed lg:max-w-[min(42%,39ch)]">{t.intro}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5 lg:max-w-[48%]">
              <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "min-h-12")}>
                {t.signIn}<ArrowRightIcon aria-hidden />
              </Link>
              <a href="#demonstracao" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}>{t.demoLink}</a>
            </div>
          </div>

        </section>

        <section className="mx-auto grid max-w-7xl items-center gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] lg:gap-16 lg:py-20" aria-labelledby="como-funciona">
          <ProductDemo />
          <div className="grid gap-6 lg:order-first">
            <h2 id="como-funciona" className="text-[1.65rem] leading-tight font-bold tracking-[-0.025em] sm:text-3xl">{t.featureTitle}</h2>
            <ul className="grid divide-y divide-border">
              {features.map(({ icon: Icon, title, description }) => (
                <li key={title} className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-4 gap-y-1 py-5">
                  <span className="row-span-2 grid size-11 place-items-center rounded-lg bg-brand-subtle text-link"><Icon className="size-5" aria-hidden /></span>
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="max-w-[40ch] text-[0.9375rem] leading-relaxed text-muted-foreground">{description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-5 sm:px-8">
        <Logo size="sm" />
        <nav className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground" aria-label={t.title}>
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:underline">{all.legal.privacyTitle}</Link>
          <Link href="/terminos" className="inline-flex min-h-11 items-center hover:underline">{all.common.menuTerms}</Link>
        </nav>
      </footer>
    </div>
  )
}
