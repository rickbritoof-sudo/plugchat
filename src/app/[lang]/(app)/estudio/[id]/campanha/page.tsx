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
import { restantes } from "@/server/estudio/jobs"
import { EstudioCampanha } from "./estudio-campanha"

export const generateMetadata = pageTitle((t) => t.estudio.campTitle)

async function Campanha({ params, searchParams }: {
  params: PageProps<"/[lang]/estudio/[id]/campanha">["params"]
  searchParams: PageProps<"/[lang]/estudio/[id]/campanha">["searchParams"]
}) {
  const { id } = await params
  const sp = await searchParams
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const kit = await getBrandKit(db, { userId: user.id, keyId: null, keyName: "panel" }, id)
  if (!kit) notFound()

  // The campaign posts to one account per piece: the first account the kit dresses is the
  // one the set is priced against. A brand without an account cannot spend a piece.
  const contas = kit.accounts.length
    ? await db.query<{ id: string }>(
        `select id from ig_accounts
         where user_id = $1 and id = any($2::uuid[]) and platform <> 'whatsapp' order by created_at`,
        [user.id, kit.accounts],
      )
    : []

  const primeira = contas[0]?.id
  const restam = primeira ? await restantes(db, primeira) : 0
  const ideia = typeof sp.ideia === "string" ? sp.ideia.trim().slice(0, 240) : ""

  return (
    <>
      <Link href={`/estudio/${id}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-3.5" />
        {t.estudio.piece}
      </Link>
      <EstudioCampanha kit={kit} contaId={primeira ?? ""} restantesIniciais={restam} ideiaInicial={ideia} />
    </>
  )
}

export default async function CampanhaPage({ params, searchParams }: PageProps<"/[lang]/estudio/[id]/campanha">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.campTitle} description={t.estudio.campDescription} />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Campanha params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
