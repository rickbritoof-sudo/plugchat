create table if not exists post_uploads (
  id uuid primary key,
  user_id uuid not null references users(id) on delete cascade,
  account_id uuid not null references ig_accounts(id) on delete cascade,
  pathname text not null unique,
  post_type text not null check (post_type in ('image', 'video', 'reel')),
  post_id uuid references social_posts(id) on delete set null,
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);

create index if not exists post_uploads_post on post_uploads (post_id);
create index if not exists post_uploads_expired on post_uploads (created_at) where finalized_at is null;
