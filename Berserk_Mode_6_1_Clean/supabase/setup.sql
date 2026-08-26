-- BERSERK MODE 6.1 — Supabase setup
-- Safe to run more than once.

create table if not exists public.bm5_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.bm5_kv enable row level security;

-- The web app never talks directly to this table. Netlify Functions use the
-- Supabase service-role key, so no anon/authenticated policies are required.
revoke all on table public.bm5_kv from anon, authenticated;

-- Private bucket used for progress photos, meal photos and third-party screenshots.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'berserk-images',
  'berserk-images',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- No public storage.object policy is intentionally created. The service role
-- used by Netlify Functions bypasses RLS, while direct anonymous access remains blocked.
