-- Posts published through the non-Meta integrations, and the numbers the worker reads back.
--
-- LinkedIn has post-level metrics (social actions: likes and comments), so every published
-- item keeps its own row and its own numbers. Google Business Profile only exposes
-- location-level performance, so those numbers live on integration_accounts instead.
--
-- A failed attempt keeps its row with status = 'failed' and the provider's reason, so the
-- owner sees what happened; a disconnected account takes its posts with it (cascade).

create table if not exists integration_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  integration_account_id uuid not null references integration_accounts(id) on delete cascade,
  provider text not null check (provider in ('linkedin', 'gmb')),
  body text not null,
  media_url text,
  external_id text,
  permalink text,
  status text not null default 'published' check (status in ('published', 'failed')),
  error text,
  metrics jsonb not null default '{}'::jsonb,
  metrics_at timestamptz,
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists integration_posts_account_idx on integration_posts (integration_account_id, created_at desc);
create index if not exists integration_posts_metrics_idx on integration_posts (metrics_at) where status = 'published';

-- Location performance for Google Business Profile (impressions, calls, routes, clicks,
-- messages). Read by the worker every few hours and on the panel's refresh button.
alter table integration_accounts add column if not exists metrics jsonb not null default '{}'::jsonb;
alter table integration_accounts add column if not exists metrics_at timestamptz;
