-- Community calendar events are independent of article publication records.
grant select (id, draft_payload, published_payload, updated_at)
  on public.editorial_brand_settings to authenticated;

create table if not exists public.editorial_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 180),
  description text not null default '' check (length(description) <= 4000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text not null default '' check (length(location) <= 240),
  category text not null default 'berita-komuniti' check (category ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status text not null default 'draft' check (status in ('draft','published','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index if not exists editorial_calendar_events_starts_idx
  on public.editorial_calendar_events (starts_at asc);
alter table public.editorial_calendar_events enable row level security;
grant select on public.editorial_calendar_events to anon, authenticated;
grant insert, update, delete on public.editorial_calendar_events to authenticated;
drop policy if exists editorial_calendar_public_read on public.editorial_calendar_events;
create policy editorial_calendar_public_read on public.editorial_calendar_events
  for select to anon using (status = 'published');
drop policy if exists editorial_calendar_editor_read on public.editorial_calendar_events;
create policy editorial_calendar_editor_read on public.editorial_calendar_events
  for select to authenticated using (public.is_bbk_editor());
drop policy if exists editorial_calendar_editor_insert on public.editorial_calendar_events;
create policy editorial_calendar_editor_insert on public.editorial_calendar_events
  for insert to authenticated with check (public.is_bbk_editor());
drop policy if exists editorial_calendar_editor_update on public.editorial_calendar_events;
create policy editorial_calendar_editor_update on public.editorial_calendar_events
  for update to authenticated using (public.is_bbk_editor()) with check (public.is_bbk_editor());
drop policy if exists editorial_calendar_editor_delete on public.editorial_calendar_events;
create policy editorial_calendar_editor_delete on public.editorial_calendar_events
  for delete to authenticated using (public.is_bbk_editor());
