import Link from "next/link"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Horizon } from "@/components/mc/horizon"
import { Logo } from "@/components/mc/logo"
import { getT, pageTitle } from "@/server/i18n"
import { needsSetup } from "@/server/setup"
import { SampleFlow } from "../produto/product-demo"
import { LoginForm } from "./login-form"

export const generateMetadata = pageTitle((t) => t.auth.loginTitle)

async function Form({ searchParams }: { searchParams: PageProps<"/[lang]/login">["searchParams"] }) {
  await connection()
  // fresh installation with no users: the administrator account comes first
  if (await needsSetup()) redirect("/setup")
  const next = (await searchParams).next
  return <LoginForm next={typeof next === "string" ? next : "/"} />
}

export default async function LoginPage({ searchParams }: PageProps<"/[lang]/login">) {
  const { t } = await getT()
  return (
    <main className="grid min-h-svh grid-cols-[minmax(0,1fr)] items-center bg-card lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)] lg:p-4">
      <div className="mx-auto grid w-full max-w-[27rem] gap-7 px-6 py-9 sm:p-8">
        <Logo />
        <div className="grid gap-1.5">
          <h1 className="text-3xl font-bold tracking-tight">{t.auth.loginTitle}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.auth.loginSubtitle}</p>
        </div>
        <Suspense fallback={<div className="h-56" />}>
          <Form searchParams={searchParams} />
        </Suspense>
        <Link href="/produto" className="inline-flex min-h-11 items-center border-t border-border pt-2 text-sm font-medium text-link hover:underline">
          {t.product.aboutLink}
        </Link>
      </div>
      <aside className="pc-sign-in relative grid min-h-[min(9rem,34vw)] content-center gap-7 self-stretch overflow-hidden lg:rounded-[1.65rem] lg:px-10 lg:pt-14 lg:pb-[min(21vw,18rem)] xl:px-16">
        <Horizon />
        <div className="hidden gap-7 lg:grid">
        <h2 className="mx-auto max-w-[20ch] text-center text-3xl leading-tight font-bold">{t.product.flowTitle}</h2>
        <SampleFlow />
        <p className="text-center text-xs text-muted-foreground">{t.product.sample}</p>
        </div>
      </aside>
    </main>
  )
}
