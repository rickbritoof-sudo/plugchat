import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { OpsPanel } from "@/components/mc/ops"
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
    <>
      <OpsPanel id="tags" className="md:max-w-3xl" title={t.contacts.tagsTitle}>
        <TagsManager tags={tags} />
      </OpsPanel>
      <OpsPanel id="fields" className="md:max-w-3xl" title={t.contacts.fieldsTitle}>
        <FieldsManager fields={fields.map((f) => ({ key: f.key, label: f.label, filled: f.filled, type: f.type, options: f.options ?? null }))} />
      </OpsPanel>
    </>
  )
}

export default async function TagsPage() {
  const { t } = await getT()
  return (
    <Page>
      <PageHeader title={t.contacts.title} description={t.contacts.description} />
      <ContactTabs current="/contacts/etiquetas" />
      <Suspense fallback={<Skeleton className="h-64 bg-muted md:max-w-3xl" />}>
        <Content />
      </Suspense>
    </Page>
  )
}
