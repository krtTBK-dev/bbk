-- Keep the editor draft separate from the public-facing homepage layout.
alter table public.editorial_homepage_layout
  add column if not exists published_payload jsonb not null default '{"sections":[]}'::jsonb
  check (jsonb_typeof(published_payload) = 'object');
grant select (id, published_payload, updated_at) on public.editorial_homepage_layout to anon;
drop policy if exists editorial_homepage_layout_public_read on public.editorial_homepage_layout;
create policy editorial_homepage_layout_public_read on public.editorial_homepage_layout
  for select to anon using (true);
