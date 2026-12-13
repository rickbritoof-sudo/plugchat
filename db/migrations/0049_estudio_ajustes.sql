-- The owner can move the text block, the CTA and the photo inside a piece. The offsets are
-- canvas pixels, not percentages: the canvas is always drawn at the format's exact size, so
-- 40 px is 40 px in the JPEG and on the sheet. Stored per job, never per brand: a nudge that
-- fits one photo rarely fits the next, and a brand-wide default would move old pieces.
alter table generation_jobs
  add column if not exists ajustes jsonb not null default '{}'::jsonb;
