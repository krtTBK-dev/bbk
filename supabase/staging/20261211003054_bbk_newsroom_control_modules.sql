-- Newsroom modules: persistent assignments, analytics events, brand settings, and homepage policy.
create table if not exists public.editorial_assignments (
  id text primary key check (length(id) between 1 and 120),
  assigned_to uuid references auth.users(id) on delete set null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists editorial_assignments_assigned_to_idx
  on public.editorial_assignments (assigned_to, updated_at desc);
create index if not exists editorial_assignments_created_at_idx
  on public.editorial_assignments (created_at desc);
alter table public.editorial_assignments enable row level security;
grant select, insert, update, delete on public.editorial_assignments to authenticated;
drop policy if exists editorial_assignments_editor_select on public.editorial_assignments;
create policy editorial_assignments_editor_select on public.editorial_assignments
  for select to authenticated using (public.is_bbk_editor() or (public.is_bbk_journalist() and assigned_to = (select auth.uid())));
drop policy if exists editorial_assignments_editor_insert on public.editorial_assignments;
create policy editorial_assignments_editor_insert on public.editorial_assignments
  for insert to authenticated with check (public.is_bbk_editor());
drop policy if exists editorial_assignments_editor_update on public.editorial_assignments;
create policy editorial_assignments_editor_update on public.editorial_assignments
  for update to authenticated using (public.is_bbk_editor()) with check (public.is_bbk_editor());
drop policy if exists editorial_assignments_editor_delete on public.editorial_assignments;
create policy editorial_assignments_editor_delete on public.editorial_assignments
  for delete to authenticated using (public.is_bbk_editor());

create table if not exists public.editorial_analytics_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in ('page_view','article_view','share','outbound_click')),
  page_path text not null check (length(page_path) between 1 and 500 and left(page_path,1) = '/'),
  article_slug text check (article_slug is null or length(article_slug) <= 180),
  session_id uuid not null,
  platform text check (platform is null or length(platform) <= 40),
  created_at timestamptz not null default now()
);
create index if not exists editorial_analytics_events_created_at_idx
  on public.editorial_analytics_events (created_at desc);
create index if not exists editorial_analytics_events_article_idx
  on public.editorial_analytics_events (article_slug, created_at desc)
  where article_slug is not null;
alter table public.editorial_analytics_events enable row level security;
grant insert on public.editorial_analytics_events to anon, authenticated;
grant select on public.editorial_analytics_events to authenticated;
drop policy if exists editorial_analytics_public_insert on public.editorial_analytics_events;
create policy editorial_analytics_public_insert on public.editorial_analytics_events
  for insert to anon, authenticated
  with check (
    event_type in ('page_view','article_view','share','outbound_click')
    and length(page_path) between 1 and 500
    and left(page_path,1) = '/'
    and page_path not like '/admin%'
    and page_path not like '/api/%'
  );
drop policy if exists editorial_analytics_editor_read on public.editorial_analytics_events;
create policy editorial_analytics_editor_read on public.editorial_analytics_events
  for select to authenticated using (public.is_bbk_editor());

create table if not exists public.editorial_brand_settings (
  id text primary key check (id = 'global'),
  draft_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(draft_payload) = 'object'),
  published_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(published_payload) = 'object'),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.editorial_brand_settings enable row level security;
grant select (id, published_payload, updated_at), insert (id, draft_payload, published_payload, updated_by, updated_at), update (draft_payload, published_payload, updated_by, updated_at)
  on public.editorial_brand_settings to authenticated;
grant select (id, published_payload, updated_at) on public.editorial_brand_settings to anon;
drop policy if exists editorial_brand_editor_read on public.editorial_brand_settings;
create policy editorial_brand_editor_read on public.editorial_brand_settings
  for select to authenticated using (public.is_bbk_editor());
drop policy if exists editorial_brand_editor_insert on public.editorial_brand_settings;
create policy editorial_brand_editor_insert on public.editorial_brand_settings
  for insert to authenticated with check (public.is_bbk_editor());
drop policy if exists editorial_brand_editor_update on public.editorial_brand_settings;
create policy editorial_brand_editor_update on public.editorial_brand_settings
  for update to authenticated using (public.is_bbk_editor()) with check (public.is_bbk_editor());
drop policy if exists editorial_brand_public_read on public.editorial_brand_settings;
create policy editorial_brand_public_read on public.editorial_brand_settings
  for select to anon using (published_payload <> '{}'::jsonb);
drop policy if exists editorial_homepage_layout_editor_read on public.editorial_homepage_layout;
create policy editorial_homepage_layout_editor_read on public.editorial_homepage_layout
  for select to authenticated using (public.is_bbk_editor());
drop policy if exists editorial_homepage_layout_editor_write on public.editorial_homepage_layout;
create policy editorial_homepage_layout_editor_write on public.editorial_homepage_layout
  for all to authenticated using (public.is_bbk_editor()) with check (public.is_bbk_editor());
