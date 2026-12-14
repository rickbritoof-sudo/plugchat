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
import { listarAdaptaveis } from "@/server/estudio/jobs"
import { EstudioAdaptar } from "./estudio-adaptar"

export const generateMetadata = pageTitle((t) => t.estudio.adaptTitle)

async function Adaptar({ params }: { params: PageProps<"/[lang]/estudio/[id]/adaptar">["params"] }) {
  const { id } = await params
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const kit = await getBrandKit(db, { userId: user.id, keyId: null, keyName: "panel" }, id)
  if (!kit) notFound()

  const jobs = await listarAdaptaveis(db, { userId: user.id, keyId: null, keyName: "panel" }, kit.id)

  return (
    <>
      <Link href={`/estudio/${id}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-3.5" />
        {t.estudio.piece}
      </Link>
      <EstudioAdaptar kit={kit} jobs={jobs} />
    </>
  )
}

export default async function AdaptarPage({ params }: PageProps<"/[lang]/estudio/[id]/adaptar">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.adaptTitle} description={t.estudio.adaptDescription} />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Adaptar params={params} />
      </Suspense>
    </Page>
  )
}
