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
import { criarInicial } from "@/lib/estudio/criacao"
import { EstudioCriar, type ContaCriar, type EstiloCriar } from "./estudio-criar"

export const generateMetadata = pageTitle((t) => t.estudio.criarTitle)

async function Criar({ params, searchParams }: {
  params: PageProps<"/[lang]/estudio/[id]/criar">["params"]
  searchParams: PageProps<"/[lang]/estudio/[id]/criar">["searchParams"]
}) {
  const { id } = await params
  const sp = await searchParams
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()
  const actor = { userId: user.id, keyId: null, keyName: "panel" as const }

  const kit = await getBrandKit(db, actor, id)
  if (!kit) notFound()

  const contas = kit.accounts.length
    ? await db.query<ContaCriar>(
        `select id, username, platform from ig_accounts
         where user_id = $1 and id = any($2::uuid[]) and platform <> 'whatsapp' order by created_at`,
        [user.id, kit.accounts],
      )
    : []

  const estilos = await db.query<EstiloCriar>(
    `select id, name, is_default from brand_styles
      where brand_kit_id = $1 order by is_default desc, name`,
    [kit.id],
  )

  const primeira = contas[0]?.id
  const restam = primeira ? await restantes(db, primeira) : 0
  const inicial = criarInicial(sp)
  if (inicial.estiloId && !estilos.some((e) => e.id === inicial.estiloId)) inicial.estiloId = ""

  return (
    <>
      <Link href={`/estudio/${id}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-3.5" />
        {t.estudio.criarBackToBrand}
      </Link>
      <EstudioCriar
        kit={kit}
        contas={contas}
        estilos={estilos}
        restantesIniciais={restam}
        inicial={inicial}
      />
    </>
  )
}

export default async function CriarPage({ params, searchParams }: PageProps<"/[lang]/estudio/[id]/criar">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.criarTitle} description={t.estudio.criarDescription} />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Criar params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
