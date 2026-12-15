import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { ArrowLeftIcon, SparklesIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Page, PageHeader } from "@/components/mc/page-header"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { getBrandKit } from "@/server/brand-kits"
import { lerJob, restantes } from "@/server/estudio/jobs"
import { postUploadsEnabled } from "@/server/post-uploads"
import { inicialDaPeca } from "@/lib/estudio/catalogo"
import { FORMATOS, componivel } from "@/lib/brand-contract"
import { EstudioPeca, type Conta } from "./estudio-peca"
import { EstudioFio } from "./estudio-fio"
import { EstudioFotos } from "./estudio-fotos"

export const generateMetadata = pageTitle((t) => t.estudio.title)

// `params` is read inside the boundary: with Cache Components it is uncached data, and
// reading it in the page body would stop the route from prerendering at all.
async function Estudio({ params, searchParams }: { params: PageProps<"/[lang]/estudio/[id]">["params"]; searchParams: PageProps<"/[lang]/estudio/[id]">["searchParams"] }) {
  const { id } = await params
  const sp = await searchParams
  const { t } = await getT()
  const user = await requireUser()
  const db = await getDb()

  const kit = await getBrandKit(db, { userId: user.id, keyId: null, keyName: "panel" }, id)
  if (!kit) notFound()

  const contas = kit.accounts.length
    ? await db.query<Conta>(
        `select id, username, platform from ig_accounts
         where user_id = $1 and id = any($2::uuid[]) and platform <> 'whatsapp' order by created_at`,
        [user.id, kit.accounts],
      )
    : []

  const primeira = contas[0]?.id
  const restam = primeira ? await restantes(db, primeira) : 0
  const base = inicialDaPeca(sp)

  // Reopening a piece: `?job=<id>` loads the row and hands it to the screen, so a refresh no
  // longer loses the photo, the text and the nudges. Only a canvas piece of this brand
  // qualifies; a text or photo job keeps its own flow and ignores the query.
  const actor = { userId: user.id, keyId: null, keyName: "panel" as const }
  const pedido = typeof sp.job === "string" ? sp.job.slice(0, 40) : ""
  const salvo = pedido ? await lerJob(db, actor, pedido) : null
  const reaberta = salvo && salvo.brand_kit_id === kit.id
    && (() => { const f = FORMATOS[salvo.format]; return f ? componivel(f) : false })()
    ? salvo
    : null

  const inicial = reaberta
    ? {
        formato: reaberta.format,
        slides: reaberta.slide_count,
        ideia: reaberta.idea,
        ajustes: reaberta.ajustes,
        jobId: reaberta.id,
        copy: reaberta.copy,
        media: reaberta.media,
        contaId: reaberta.ig_account_id,
      }
    : { ...base, jobId: null, copy: null, media: [], contaId: "" }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/estudio" className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" />
          {t.estudio.title}
        </Link>
        <Link href={`/estudio/${kit.id}/criar`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <SparklesIcon />
          {t.estudio.criarTitle}
        </Link>
      </div>
      {FORMATOS[inicial.formato]?.destino === "texto" ? (
        <EstudioFio
          kit={kit}
          contaId={primeira ?? ""}
          restantesIniciais={restam}
          inicial={{ partes: inicial.slides, ideia: inicial.ideia }}
        />
      ) : FORMATOS[inicial.formato]?.destino === "foto" ? (
        <EstudioFotos
          kit={kit}
          contaId={primeira ?? ""}
          restantesIniciais={restam}
        />
      ) : (
        <EstudioPeca kit={kit} contas={contas} restantesIniciais={restam} canUpload={postUploadsEnabled()} inicial={inicial} />
      )}
    </>
  )
}

export default async function EstudioPage({ params, searchParams }: PageProps<"/[lang]/estudio/[id]">) {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.estudio.piece} description={t.estudio.pieceDescription} />
      <Suspense fallback={<Skeleton className="h-96 bg-muted" />}>
        <Estudio params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}
