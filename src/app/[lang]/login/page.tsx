import Link from "next/link"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { connection } from "next/server"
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
    <main className="mx-auto grid min-h-svh max-w-7xl place-items-center gap-6 px-5 py-8 lg:grid-cols-2 lg:px-10">
      <div className="grid w-full max-w-sm gap-7 rounded-2xl border border-border bg-card p-6 shadow-card sm:p-9">
        <Logo />
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-bold">{t.auth.loginTitle}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.auth.loginSubtitle}</p>
        </div>
        <Suspense fallback={<div className="h-56" />}>
          <Form searchParams={searchParams} />
        </Suspense>
        <Link href="/produto" className="inline-flex min-h-11 items-center border-t border-border pt-2 text-sm font-medium text-link hover:underline">
          {t.product.aboutLink}
        </Link>
      </div>
      <aside className="sample-canvas hidden w-full gap-8 rounded-2xl border border-border p-10 lg:grid">
        <h2 className="mx-auto max-w-[20ch] text-center text-3xl leading-tight font-bold">{t.product.flowTitle}</h2>
        <SampleFlow />
        <p className="text-center text-xs text-muted-foreground">{t.product.sample}</p>
      </aside>
    </main>
  )
}
