-- Brand intake: what the client hands over (logo, site, addresses, documents) and where
-- every answer in the kit came from. Additive only: a kit saved before this migration keeps
-- working, with an empty provenance map and no files.
--
-- The rule the columns enforce: a field is never invented silently. Either the owner typed it
-- (`origem.fonte = 'manual'`), a document said it (`'arquivo'`, with the reference id), the
-- sector default shaped it (`'setor'`), the logo palette decided it (`'logo'`), or the text
-- door answered it (`'ia'`). The dialog shows the badge so the owner can challenge the fact.

-- The logo, kept as bytes. Vercel Blob needs a token this installation does not have, and a
-- logo is small: 2 MB in a bytea column beats a feature that only works once billing is set.
create table if not exists brand_logos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  -- Null while the kit is still being typed: the dialog uploads first, the save claims it.
  brand_kit_id uuid references brand_kits(id) on delete set null,
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  width integer,
  height integer,
  size_bytes integer not null check (size_bytes between 1 and 2097152),
  sha256 text not null,
  bytes bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists brand_logos_user on brand_logos (user_id, created_at desc);
create index if not exists brand_logos_kit on brand_logos (brand_kit_id);

-- One row per document handed over. `extracted` is the text the deriver reads; the file
-- itself is not kept, because a brand brief is text and a scanned PDF would need OCR that
-- this installation does not have (status 'failed' says so instead of pretending).
create table if not exists brand_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  brand_kit_id uuid references brand_kits(id) on delete cascade,
  filename text not null,
  mime text,
  size_bytes integer not null,
  sha256 text not null,
  formato text not null,                            -- 'pdf', 'docx', 'md', 'txt', 'csv', 'html', 'json', 'rtf'
  status text not null check (status in ('ready', 'failed', 'unsupported')),
  error text,                                       -- why it failed, in the owner's language
  extracted text,
  chars integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists brand_references_kit on brand_references (brand_kit_id, created_at);
create index if not exists brand_references_user on brand_references (user_id, created_at desc);
-- The same file dropped twice is one fact, not two. Scoped by user while the kit is unclaimed.
create unique index if not exists brand_references_user_sha on brand_references (user_id, sha256)
  where brand_kit_id is null;

alter table brand_kits
  add column if not exists logo_id uuid references brand_logos(id) on delete set null,
  -- Labelled addresses: a bakery with two counters has two, and the copy may need either.
  add column if not exists locations jsonb not null default '[]'::jsonb,
  -- { field: { fonte, ref, nota } } — see the header. Absent key means "the default".
  add column if not exists origem jsonb not null default '{}'::jsonb,
  -- When the last automatic pass ran, so the dialog can say "gerado a partir de 3 arquivos".
  add column if not exists derived_at timestamptz;

-- Body text of a document is searched by the deriver, but only ever per owner: no full-text
-- index here, the corpus is small and read once per pass.
