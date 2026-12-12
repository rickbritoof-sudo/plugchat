-- Brand studio: the DNA of a client's brand, the ideas the studio proposes, and the jobs
-- that turn an idea into a post. Additive only; nothing here publishes.
--
-- A job ends as a social_posts row in 'draft' (0039 group_id, 0028 the rest). Approval,
-- scheduling, the switches and the worker take it from there — the studio only feeds the
-- entrance of a conveyor that already runs.
--
-- The brand belongs to the client, not to the account: one client with an Instagram, a
-- Facebook Page and a Threads profile has three ig_accounts rows and one kit, linked through
-- brand_kit_accounts. Typing the DNA three times is how a brand drifts.
create table if not exists brand_kits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  description text,                                 -- what the business does, in one paragraph
  website text,
  instagram_handle text,
  language text not null default 'pt',              -- language of the pieces, not of the panel
  objective text not null default 'engage' check (objective in ('engage', 'sell')),
  unique_value text,                                -- what only this business does
  products text,
  ideal_customer text,
  pain_points text,
  desires text,
  objections text,
  personality text,                                 -- who the brand would be at a table
  tone text,                                        -- 'direta e calorosa', 'seca e técnica'
  formality smallint not null default 3 check (formality between 1 and 5),
  words_use text,
  words_avoid text,
  colors jsonb not null default '{"primary": "#0B1020", "secondary": "#3D5BF5", "accent": "#F58A3C"}'::jsonb,
  visual_style text,                                -- 'fotografia editorial', 'ilustração chapada'
  visual_description text,
  reference_images jsonb not null default '[]'::jsonb,
  safe_zones jsonb not null default '{}'::jsonb,    -- per format: { feed: { top, bottom, left, right } } in %
  design_directives jsonb not null default '[]'::jsonb,
  sector text,
  archived_at timestamptz,                          -- archived, never deleted: old pieces still point here
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists brand_kits_user on brand_kits (user_id) where archived_at is null;
create unique index if not exists brand_kits_user_name on brand_kits (user_id, lower(name)) where archived_at is null;

-- Which connected accounts wear this brand.
create table if not exists brand_kit_accounts (
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  ig_account_id uuid not null references ig_accounts(id) on delete cascade,
  primary key (brand_kit_id, ig_account_id)
);
create index if not exists brand_kit_accounts_account on brand_kit_accounts (ig_account_id);

-- A look of the brand. One kit may hold a default and a seasonal variant; a piece keeps the
-- style it was made with, so changing the default never rewrites an old draft.
create table if not exists brand_styles (
  id uuid primary key default gen_random_uuid(),
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  colors jsonb not null default '{}'::jsonb,
  logo_url text,
  visual_style text,
  visual_description text,
  reference_images jsonb not null default '[]'::jsonb,
  safe_zones jsonb not null default '{}'::jsonb,
  design_directives jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists brand_styles_kit on brand_styles (brand_kit_id);
create unique index if not exists brand_styles_one_default on brand_styles (brand_kit_id) where is_default;

-- What the studio proposes before a piece exists: a date, a trend, an offer. The reason is
-- stored, not only the title, so the owner can judge the suggestion instead of trusting it.
create table if not exists content_ideas (
  id uuid primary key default gen_random_uuid(),
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  kind text not null default 'opportunity' check (kind in ('opportunity', 'date', 'trend', 'offer')),
  title text not null,
  description text,
  hook text,                                        -- the first line, the one that stops the scroll
  suggested_prompt text,
  reason text,                                      -- why now: the date, the data, the gap
  tags text[] not null default '{}',
  suggested_platforms text[] not null default '{}',
  suggested_formats text[] not null default '{}',
  image_query text,
  is_saved boolean not null default false,
  is_used boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists content_ideas_kit on content_ideas (brand_kit_id, created_at desc);

-- One row per request. The state machine lives here, never in the browser: a refreshed tab
-- finds the same job, and the sweeper finds the stuck ones.
create table if not exists generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  ig_account_id uuid not null references ig_accounts(id) on delete cascade,
  brand_kit_id uuid not null references brand_kits(id) on delete cascade,
  style_id uuid references brand_styles(id) on delete set null,
  format text not null,                             -- 'feed-4x5', 'feed-1x1', 'feed-191x100'
  idea text not null,
  slide_count smallint not null default 1 check (slide_count between 1 and 10),
  status text not null default 'queued' check (status in ('queued', 'copy', 'art', 'ready', 'failed')),
  prompt text,                                      -- the contract actually sent, kept for the post-mortem
  copy jsonb,                                       -- { headline, slides: [{...}], caption, hashtags }
  media jsonb not null default '[]'::jsonb,         -- image URLs, one per slide
  post_id uuid references social_posts(id) on delete set null,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists generation_jobs_account on generation_jobs (ig_account_id, created_at desc);
create index if not exists generation_jobs_open on generation_jobs (created_at) where status in ('queued', 'copy', 'art');

create trigger brand_kits_updated_at before update on brand_kits
  for each row execute function set_updated_at();
create trigger generation_jobs_updated_at before update on generation_jobs
  for each row execute function set_updated_at();

-- The monthly ceiling, in pieces per account. The panel charges a subscription, not a
-- consumption: this is a brake on the free generation door, not a price list.
insert into app_settings (key, value) values ('estudio.teto_mensal', '20')
  on conflict (key) do nothing;
