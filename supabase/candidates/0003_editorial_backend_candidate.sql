-- CANDIDATE ONLY — BBK editorial backend v1. New, additive schema; deliberately
-- does not execute the legacy 0002_security_remediation_candidate.sql or alter
-- existing objects. This file is outside supabase/migrations/ to prevent db push.
-- Do not run until the full migration chain and deployment setup are approved.

create table if not exists public.editorial_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin', 'chief_editor')),
  granted_at timestamptz not null default now()
);

create or replace function public.is_bbk_chief_editor()
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'krtbukitkepayang@gmail.com'
    and exists (
      select 1 from public.editorial_roles r
      where r.user_id = auth.uid()
        and r.role in ('super_admin', 'chief_editor')
    );
$$;
revoke all on function public.is_bbk_chief_editor() from public, anon, authenticated, service_role;
grant execute on function public.is_bbk_chief_editor() to authenticated;

create table if not exists public.editorial_articles (
  id text primary key,
  slug text not null unique,
  status text not null check (status in ('draft','in_coverage','submitted','pending_review','revision','approved','scheduled','published','archived','retracted')),
  published_at timestamptz,
  payload jsonb not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editorial_published_timestamp check (status <> 'published' or published_at is not null)
);
create index if not exists editorial_articles_public_idx on public.editorial_articles (published_at desc)
  where status = 'published' and deleted_at is null;

create table if not exists public.editorial_categories (
  id text primary key,
  slug text not null unique,
  payload jsonb not null,
  deleted_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.editorial_media (
  id text primary key,
  payload jsonb not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.editorial_reviews (
  id text primary key,
  article_id text not null references public.editorial_articles(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.editorial_roles enable row level security;
alter table public.editorial_articles enable row level security;
alter table public.editorial_categories enable row level security;
alter table public.editorial_media enable row level security;
alter table public.editorial_reviews enable row level security;

revoke all on public.editorial_roles, public.editorial_articles, public.editorial_categories,
  public.editorial_media, public.editorial_reviews from public, anon, authenticated, service_role;
grant select on public.editorial_roles to authenticated;
grant select, insert, update on public.editorial_articles, public.editorial_categories,
  public.editorial_media to authenticated;
grant select, insert on public.editorial_reviews to authenticated;

create policy editorial_roles_self_read on public.editorial_roles for select to authenticated
  using (user_id = (select auth.uid()) and public.is_bbk_chief_editor());
create policy editorial_articles_editor_all on public.editorial_articles for all to authenticated
  using (public.is_bbk_chief_editor()) with check (public.is_bbk_chief_editor());
create policy editorial_categories_editor_all on public.editorial_categories for all to authenticated
  using (public.is_bbk_chief_editor()) with check (public.is_bbk_chief_editor());
create policy editorial_media_editor_all on public.editorial_media for all to authenticated
  using (public.is_bbk_chief_editor()) with check (public.is_bbk_chief_editor());
create policy editorial_reviews_editor_all on public.editorial_reviews for all to authenticated
  using (public.is_bbk_chief_editor()) with check (public.is_bbk_chief_editor());

-- Fixed-column public projection: no editor notes, deletion markers, or direct
-- access to the underlying editorial table is granted to anon.
create or replace view public.public_editorial_articles
  with (security_barrier = true) as
select id, slug, published_at,
       payload - array['reviewNote','editorFlags','replacementNote','createdBy','reporterId'] as payload
from public.editorial_articles
where status = 'published' and published_at is not null
  and published_at <= now() and deleted_at is null;
alter view public.public_editorial_articles owner to postgres;
-- The project's observed global default ACLs grant broad privileges on new
-- relations to anon/authenticated; clear those before granting this projection.
revoke all on public.public_editorial_articles from public, anon, authenticated, service_role;
grant select on public.public_editorial_articles to anon, authenticated;

-- First-editor bootstrap is a manual, one-time SQL-console operation by the
-- project owner, after Auth signup is disabled and the official identity is
-- created/confirmed out-of-band. Never expose this as an RPC or client grant.
-- Example after verifying the exact auth.users row:
-- insert into public.editorial_roles(user_id, role)
-- select id, 'chief_editor' from auth.users
-- where lower(email) = 'krtbukitkepayang@gmail.com' and email_confirmed_at is not null;
