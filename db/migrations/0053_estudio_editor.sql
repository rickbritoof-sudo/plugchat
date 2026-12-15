-- Post editor: the two generation modes, the slide documents, the editor's own image store
-- and the fields the inspiration feed needs. Additive only: rows written before this
-- migration keep working as zero-mode text jobs with no document.
--
-- The monthly ceiling is still a count of rows: the editor opens the same `generation_jobs`
-- row as the piece flow, debits it in the INSERT that counts the month, and never spends a
-- second piece for a slide, a review or an AI edit of a piece that already exists.

alter table generation_jobs
  add column if not exists mode text not null default 'zero' check (mode in ('zero', 'editavel')),
  add column if not exists quality text not null default 'fast' check (quality in ('fast', 'pro')),
  -- Editavel: { plano, slides[], fases{...}, falhas[], warnings[] } — the whole resumable state.
  add column if not exists doc jsonb,
  add column if not exists caption text,
  add column if not exists hashtags text[] not null default '{}',
  add column if not exists warnings jsonb not null default '[]'::jsonb;

-- The document the owner saved from the editor, one row per slide. `generation_jobs.doc`
-- carries the live state of a generation; this table is the snapshot "Salvar documento"
-- writes, so a later regeneration or a reopened tab reads exactly what was saved.
create table if not exists estudio_docs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  job_id uuid not null references generation_jobs(id) on delete cascade,
  slide_index smallint not null check (slide_index between 0 and 9),
  doc jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists estudio_docs_job_slide on estudio_docs (job_id, slide_index);
create index if not exists estudio_docs_kit on estudio_docs (brand_kit_id, updated_at desc);
create trigger estudio_docs_updated_at before update on estudio_docs
  for each row execute function set_updated_at();

-- Images used by the editor: photos the owner uploads (attachments, inserted layers) and
-- images generated for a slide. Bytes live here and are served by a private route, the same
-- arrangement as the brand logo: Vercel Blob needs a token this installation does not have,
-- and a slide image is bounded (10 MB).
create table if not exists estudio_doc_imagens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  brand_kit_id uuid references brand_kits(id) on delete cascade,
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  width integer,
  height integer,
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  sha256 text not null,
  bytes bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists estudio_doc_imagens_user on estudio_doc_imagens (user_id, created_at desc);
create index if not exists estudio_doc_imagens_kit on estudio_doc_imagens (brand_kit_id);

-- Ideas: where the suggestion came from, the photo that illustrates it and what the studio
-- recommends for it. Existing rows keep `source = 'ia'`.
alter table content_ideas
  add column if not exists source text not null default 'ia',
  add column if not exists photo_url text,
  add column if not exists photo_meta jsonb,
  add column if not exists suggested_objectives jsonb not null default '[]'::jsonb;
create index if not exists content_ideas_kit_kind on content_ideas (brand_kit_id, kind, created_at desc);
