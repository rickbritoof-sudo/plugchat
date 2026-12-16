import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { ArrowLeftIcon } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { buttonVariants } from "@/components/ui/button"
import { Page, PageHeader } from "@/components/mc/page-header"
import { OpsPanel } from "@/components/mc/ops"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { getBrandKit } from "@/server/brand-kits"
import { lerDocJob } from "@/server/estudio/editor"
import { EstudioEditor } from "./estudio-editor"

export const generateMetadata = pageTitle((t) => t.estudio.editorTitle)

async function Editar({ params }: { params: PageProps<"/[lang]/estudio/[id]/editar/[jobId]">["params"] }) {
  const { id, jobId } = await params
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()
  const actor = { userId: user.id, keyId: null, keyName: "panel" as const }

  const kit = await getBrandKit(db, actor, id)
  if (!kit) notFound()
  const job = await lerDocJob(db, actor, jobId)
  if (!job || job.brand_kit_id !== kit.id) notFound()

  const voltar = (
    <Link href={`/estudio/${id}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon className="size-3.5" />
      {t.estudio.criarBackToBrand}
    </Link>
  )

  if (job.mode !== "editavel") {
    return (
      <>
        {voltar}
        <OpsPanel title={t.estudio.editorZeroTitle} tone="amber">
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t.estudio.editorZeroText}</p>
            <Link href={`/estudio/${id}/criar?formato=post&modo=editavel&ideia=${encodeURIComponent(job.idea)}`} className={buttonVariants({ variant: "outline" })}>
              {t.estudio.editorBackToCreate}
            </Link>
          </div>
        </OpsPanel>
      </>
    )
  }

  const temSlides = job.doc.slides.some((s) => Boolean(s.slide))
  if (!temSlides) {
    return (
      <>
        {voltar}
        <OpsPanel title={t.estudio.editorNotReadyTitle} tone="amber">
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">{t.estudio.editorNotReadyText}</p>
            <Link href={`/estudio/${id}/criar?formato=post&modo=editavel&ideia=${encodeURIComponent(job.idea)}`} className={buttonVariants({ variant: "outline" })}>
              {t.estudio.editorBackToCreate}
            </Link>
          </div>
        </OpsPanel>
      </>
    )
  }

  const contasPlataforma = await db.query<{ platform: string }>(
    `select distinct platform from ig_accounts
      where user_id = $1 and (id = $2 or id = any($3::uuid[]))
      order by platform`,
    [user.id, job.ig_account_id, kit.accounts],
  )
  const plataformas = contasPlataforma.map((c) => c.platform)

  return (
    <>
      {voltar}
      <EstudioEditor kitId={kit.id} marcaNome={kit.name} job={job} plataformas={plataformas} />
    </>
  )
}

export default async function EditarPage({ params }: PageProps<"/[lang]/estudio/[id]/editar/[jobId]">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.editorTitle} description={t.estudio.editorDescription} />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Editar params={params} />
      </Suspense>
    </Page>
  )
}
