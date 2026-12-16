-- Non-Meta integrations: LinkedIn and Google Business Profile (Google Meu Negócio).
-- They live in a table of their own because these providers never send Meta webhooks,
-- never run automations and carry a refresh token of their own. Both tokens are sealed
-- with TOKEN_ENC_KEY (AES-256-GCM, iv | tag | ciphertext) like the Meta channel tokens.
--
-- One row per connected identity: for LinkedIn the member; for GMB each business
-- location (external_id = accounts/<accountId>/locations/<locationId>). A disconnected
-- account is deleted, so the tokens do not stay behind.

create table if not exists integration_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  provider text not null check (provider in ('linkedin', 'gmb')),
  external_id text not null,
  username text not null,
  profile_pic_url text,
  access_token_enc bytea not null,
  refresh_token_enc bytea,
  token_expires_at timestamptz not null,
  scopes text[] not null default '{}',
  status text not null default 'ok' check (status in ('ok', 'expired', 'disconnected')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id)
);

create index if not exists integration_accounts_user_idx on integration_accounts (user_id, provider);
create index if not exists integration_accounts_renew_idx on integration_accounts (token_expires_at) where status = 'ok';
