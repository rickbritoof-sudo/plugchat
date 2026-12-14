import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { ArrowLeftIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { Page, PageHeader } from "@/components/mc/page-header"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { getBrandKit } from "@/server/brand-kits"
import { inicialDaPeca } from "@/lib/estudio/catalogo"
import { Assistente } from "./assistente"

export const generateMetadata = pageTitle((t) => t.estudio.assistTitle)

// `params` stays inside the boundary: with Cache Components it is uncached data, and reading it
// in the page body would stop the route from prerendering at all.
async function AssistenteDaMarca({ params, searchParams }: {
  params: PageProps<"/[lang]/estudio/[id]/assistente">["params"]
  searchParams: PageProps<"/[lang]/estudio/[id]/assistente">["searchParams"]
}) {
  const { id } = await params
  const sp = await searchParams
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const kit = await getBrandKit(db, { userId: user.id, keyId: null, keyName: "panel" }, id)
  if (!kit) notFound()

  // The format chosen in the catalogue travels through the assistant: the idea is the only
  // thing it adds, and the piece must open on the same canvas the owner picked.
  const base = inicialDaPeca(sp)
  const volta = new URLSearchParams({ formato: base.formato, slides: String(base.slides) })

  return (
    <>
      <Link
        href={`/estudio/${kit.id}?${volta.toString()}`}
        className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-3.5" />
        {t.estudio.piece}
      </Link>
      <Assistente brandId={kit.id} formato={base.formato} slides={base.slides} />
    </>
  )
}

export default async function AssistentePage({ params, searchParams }: PageProps<"/[lang]/estudio/[id]/assistente">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.assistTitle} description={t.estudio.assistDescription} />
      <Suspense fallback={<Skeleton className="h-72 bg-muted" />}>
        <AssistenteDaMarca params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
