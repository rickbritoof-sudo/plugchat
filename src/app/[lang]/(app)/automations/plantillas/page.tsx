import Link from "next/link"
import { Suspense } from "react"
import { PlusIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Banner } from "@/components/mc/feedback"
import { OpsSection } from "@/components/mc/ops"
import { Page, PageHeader } from "@/components/mc/page-header"
import { TemplateCard } from "@/components/mc/template-card"
import { templates } from "@/lib/templates"
import { getT, pageTitle } from "@/server/i18n"
import { AutomationTabs } from "../automation-tabs"

export const generateMetadata = pageTitle((t) => t.automations.templatesTitle)

async function Welcome({ searchParams }: { searchParams: PageProps<"/[lang]/automations/plantillas">["searchParams"] }) {
  const [sp, { t: all }] = await Promise.all([searchParams, getT()])
  if (!sp.bienvenida) return null
  const t = all.automations
  return (
    <Banner tone="success" title={t.welcomeTitle}>
      {t.welcomeText}
    </Banner>
  )
}

export default async function TemplatesPage({ searchParams }: PageProps<"/[lang]/automations/plantillas">) {
  const { locale, t: all } = await getT()
  const t = all.automations
  const list = templates(locale)
  const ready = list.filter((x) => x.ready)
  const soon = list.filter((x) => !x.ready)
  return (
    <Page>
      <PageHeader title={t.title} description={t.description} />
      <AutomationTabs current="/automations/plantillas" />
      <Suspense fallback={null}>
        <Welcome searchParams={searchParams} />
      </Suspense>
      <OpsSection
        id="listas"
        title={t.readyTitle}
        className="@container"
        action={
          <Link href="/automations/new" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-11" })}>
            <PlusIcon aria-hidden /> {t.fromScratch}
          </Link>
        }
      >
        <div className="grid gap-4 @xl:grid-cols-2">
          {ready.map((x) => (
            <TemplateCard key={x.id} t={x} detailed />
          ))}
        </div>
      </OpsSection>
      <OpsSection id="pronto" title={t.soonTitle} className="@container">
        <p className="-mt-1 text-sm text-muted-foreground">{t.soonText}</p>
        <div className="grid gap-4 @xl:grid-cols-2">
          {soon.map((x) => (
            <TemplateCard key={x.id} t={x} detailed />
          ))}
        </div>
      </OpsSection>
    </Page>
  )
}
