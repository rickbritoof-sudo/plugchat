-- Card art for the studio hub: one generated image per card, per kind.
--
-- The catalogue has nineteen cards and the free image door costs ~11 s per picture, so the URL
-- is cached here instead of being generated on every page view. `item_id` is the catalogue id
-- ("post", "carrossel", …) and `kind` is which crop the card wants: "thumb" for the grid and
-- "banner" for the wide strip. A row is only a hint: the URL points at the provider's public
-- storage, and regenerating replaces the URL rather than appending.

create table if not exists estudio_card_images (
  item_id    text not null,
  kind       text not null check (kind in ('thumb', 'banner')),
  url        text not null,
  prompt     text not null,
  created_at timestamptz not null default now(),
  primary key (item_id, kind)
);

-- The hub reads every row at once, ordered by card; the primary key already covers the lookup.
create index if not exists estudio_card_images_created_idx on estudio_card_images (created_at desc);
