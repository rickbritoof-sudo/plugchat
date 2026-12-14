-- Adapting a piece reuses what already exists: the same copy and the same photo, on another
-- canvas. No door is called, so the adaptation must not spend the monthly ceiling — and the
-- ceiling is a count of rows. This column is what tells the count which rows are copies.
--
-- Null on every generated piece, which is every row written before this migration. A piece
-- adapted from another points at its source; deleting the source unlinks the copy instead of
-- deleting it, because the copy is a piece of its own with its own draft.
alter table generation_jobs
  add column if not exists source_job_id uuid references generation_jobs(id) on delete set null;

create index if not exists generation_jobs_source on generation_jobs (source_job_id)
  where source_job_id is not null;
