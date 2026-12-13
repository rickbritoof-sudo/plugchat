import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { OpsSection } from "@/components/mc/ops"
import { Page, PageHeader } from "@/components/mc/page-header"
import { getDb } from "@/server/db"
import { getT, pageTitle } from "@/server/i18n"
import { requireUser } from "@/server/session"
import { listUserFields, listUserTags } from "@/server/contact-fields"
import { FieldsManager, TagsManager } from "../contact-client"
import { ContactTabs } from "../tabs"

export const generateMetadata = pageTitle((t) => t.contacts.tabTags)

async function Content() {
  const [user, { t }] = await Promise.all([requireUser(), getT()])
  const db = await getDb()
  const [tags, fields] = await Promise.all([listUserTags(db, user.id), listUserFields(db, user.id)])
  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
      <OpsSection id="tags" title={t.contacts.tagsTitle} meta={tags.length.toString()}>
        <TagsManager tags={tags} />
      </OpsSection>
      <OpsSection id="fields" title={t.contacts.fieldsTitle} meta={fields.length.toString()}>
        <FieldsManager fields={fields.map((f) => ({ key: f.key, label: f.label, filled: f.filled, type: f.type, options: f.options ?? null }))} />
      </OpsSection>
    </div>
  )
}

export default async function TagsPage() {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.contacts.title} description={t.contacts.description} />
      <ContactTabs current="/contacts/etiquetas" />
      <Suspense fallback={<Skeleton className="h-64 bg-muted" />}>
        <Content />
      </Suspense>
    </Page>
  )
}
