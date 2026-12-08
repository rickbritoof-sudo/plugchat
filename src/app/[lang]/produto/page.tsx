import Link from "next/link"
import { ArrowRightIcon, CalendarDaysIcon, MessagesSquareIcon, UsersIcon } from "lucide-react"
import { Logo } from "@/components/mc/logo"
import { buttonVariants } from "@/components/ui/button"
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <Link href="/produto" className="inline-flex min-h-11 items-center rounded-lg">
            <Logo size="sm" />
          </Link>
          <Link href="/login" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>
            {all.auth.loginTitle}
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-9 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-24">
          <div className="grid content-center gap-5">
            <h1 className="max-w-[14ch] text-balance text-[clamp(2.35rem,6vw,4.25rem)] leading-[1.04] font-extrabold tracking-[-0.035em]">
              {t.headline}
            </h1>
            <p className="max-w-[36ch] text-pretty text-base text-muted-foreground sm:text-lg">{t.intro}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <Link href="/login" className={cn(buttonVariants({ size: "lg" }), "min-h-12")}>
                {t.signIn}<ArrowRightIcon aria-hidden />
              </Link>
              <a href="#demonstracao" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}>{t.demoLink}</a>
            </div>
          </div>
          <ProductDemo />
        </section>

        <section className="border-y border-border bg-background" aria-labelledby="como-funciona">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-8 sm:py-14">
            <h2 id="como-funciona" className="text-[1.65rem] leading-tight font-bold tracking-[-0.025em] sm:text-3xl">{t.featureTitle}</h2>
            <ul className="grid gap-5 sm:grid-cols-3 sm:gap-8">
              {features.map(({ icon: Icon, title, description }) => (
                <li key={title} className="grid content-start gap-2 border-t border-border pt-4">
                  <Icon className="size-5 text-link" aria-hidden />
                  <h3 className="text-base font-semibold">{title}</h3>
                  <p className="max-w-[40ch] text-sm text-muted-foreground">{description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-8">
        <Logo size="sm" />
        <nav className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground" aria-label={t.title}>
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:underline">{all.legal.privacyTitle}</Link>
          <Link href="/terminos" className="inline-flex min-h-11 items-center hover:underline">{all.common.menuTerms}</Link>
        </nav>
      </footer>
    </div>
  )
}
