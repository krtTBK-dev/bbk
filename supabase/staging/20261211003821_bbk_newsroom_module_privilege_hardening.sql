-- Restrict public access to only the rows and columns required by each newsroom module.
revoke all on table public.editorial_assignments from public, anon, authenticated;
grant select, insert, update, delete on table public.editorial_assignments to authenticated;

revoke all on table public.editorial_analytics_events from public, anon, authenticated;
grant insert on table public.editorial_analytics_events to anon;
grant select, insert on table public.editorial_analytics_events to authenticated;

revoke all on table public.editorial_brand_settings from public, anon, authenticated;
grant select (id, published_payload, updated_at) on table public.editorial_brand_settings to anon;
grant select (id, draft_payload, published_payload, updated_at) on table public.editorial_brand_settings to authenticated;
grant insert (id, draft_payload, published_payload, updated_by, updated_at) on table public.editorial_brand_settings to authenticated;
grant update (draft_payload, published_payload, updated_by, updated_at) on table public.editorial_brand_settings to authenticated;

revoke all on table public.editorial_homepage_layout from public, anon, authenticated;
grant select (id, published_payload, updated_at) on table public.editorial_homepage_layout to anon;
grant select, insert, update, delete on table public.editorial_homepage_layout to authenticated;

revoke all on table public.editorial_calendar_events from public, anon, authenticated;
grant select (id, title, description, starts_at, ends_at, location, category, status) on table public.editorial_calendar_events to anon;
grant select, insert, update, delete on table public.editorial_calendar_events to authenticated;
