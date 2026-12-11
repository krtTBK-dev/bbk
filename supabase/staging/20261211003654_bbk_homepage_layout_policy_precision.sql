-- Avoid a permissive ALL policy shadowing the editor's SELECT policy.
drop policy if exists editorial_homepage_layout_editor_write on public.editorial_homepage_layout;
drop policy if exists editorial_homepage_layout_editor_insert on public.editorial_homepage_layout;
drop policy if exists editorial_homepage_layout_editor_update on public.editorial_homepage_layout;
drop policy if exists editorial_homepage_layout_editor_delete on public.editorial_homepage_layout;
create policy editorial_homepage_layout_editor_insert on public.editorial_homepage_layout
  for insert to authenticated with check (public.is_bbk_editor());
create policy editorial_homepage_layout_editor_update on public.editorial_homepage_layout
  for update to authenticated using (public.is_bbk_editor()) with check (public.is_bbk_editor());
create policy editorial_homepage_layout_editor_delete on public.editorial_homepage_layout
  for delete to authenticated using (public.is_bbk_editor());
