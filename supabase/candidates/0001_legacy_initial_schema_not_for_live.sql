-- =============================================================================
-- BERITA BUKIT KEPAYANG — Skema awal pangkalan data (Supabase / PostgreSQL)
-- Status: DISEDIAKAN, BELUM DILAKSANAKAN. Tiada aplikasi disambungkan pada versi ini.
-- Jalankan melalui Supabase SQL editor atau `supabase db push` selepas projek dibuat.
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------- Enum domain -------------------------------------------------------
do $$ begin
  create type article_status as enum ('draft','in_coverage','submitted','pending_review','revision','approved','scheduled','published','archived','retracted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type assignment_status as enum ('new','in_coverage','submitted','pending_review','revision','approved','completed','cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type staff_role as enum ('admin','editor','reporter');
exception when duplicate_object then null; end $$;

do $$ begin
  create type review_action as enum ('submitted','edited','revision_requested','approved','rejected','published','scheduled','archived','retracted','corrected');
exception when duplicate_object then null; end $$;

-- ---------- Profil & peranan --------------------------------------------------
-- Profil pengguna staf. auth.users dikendalikan oleh Supabase Auth.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  email text unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role staff_role not null,
  granted_by uuid references public.profiles(id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------- Biro, kategori, wartawan -----------------------------------------
create table if not exists public.bureaus (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  short_name text,
  members text[] not null default '{}',
  coverage text[] not null default '{}',
  -- PENTING: maklumat ahli biro ialah data pembangunan sehingga pentadbir mengesahkan.
  verified boolean not null default false,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.news_categories (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  bureau_id uuid references public.bureaus(id),
  sort_order int not null default 0
);

create table if not exists public.reporters (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  display_name text not null,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Artikel & media ---------------------------------------------------
create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  summary text,
  body text,
  category_id uuid references public.news_categories(id),
  bureau_id uuid references public.bureaus(id),
  reporter_id uuid references public.reporters(id),
  reporter_name text,
  hero_image text,
  image_credit text,
  image_source_url text,
  additional_images text[] not null default '{}',
  video_url text,
  coverage_date date,
  status article_status not null default 'draft',
  published_at timestamptz,
  scheduled_at timestamptz,
  sources text,
  quote jsonb,
  correction_note text,
  corrected_at timestamptz,
  review_note text,
  is_lead boolean not null default false,
  is_editor_pick boolean not null default false,
  is_special_report boolean not null default false,
  is_photo_story boolean not null default false,
  is_sponsored boolean not null default false,
  sponsor_disclosure text,
  assignment_id uuid,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint published_requires_timestamp check (status <> 'published' or published_at is not null)
);

create index if not exists articles_public_idx on public.articles (status, published_at desc);
create index if not exists articles_category_idx on public.articles (category_id);
create index if not exists articles_reporter_idx on public.articles (reporter_id);

create table if not exists public.article_media (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  storage_path text not null,
  media_type text not null default 'image',
  caption text,
  credit text,
  alt_text text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Tugasan & semakan -------------------------------------------------
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  reporter_id uuid references public.reporters(id),
  category_id uuid references public.news_categories(id),
  bureau_id uuid references public.bureaus(id),
  location text,
  coverage_date timestamptz,
  instructions text,
  priority text not null default 'normal' check (priority in ('normal','high','urgent')),
  status assignment_status not null default 'new',
  article_id uuid references public.articles(id),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  editor_id uuid references public.profiles(id),
  editor_name text,
  action review_action not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.publication_history (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  from_status article_status,
  to_status article_status not null,
  actor_id uuid references public.profiles(id),
  reason text,
  created_at timestamptz not null default now()
);

-- ---------- Pengumuman, direktori, aduan, analitik ----------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  article_id uuid references public.articles(id),
  priority text not null default 'important' check (priority in ('important','urgent')),
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  bureau_id uuid references public.bureaus(id),
  starts_at timestamptz,
  location text,
  published boolean not null default false
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_name text,
  category text,
  description text,
  contact text,
  area text,
  status text not null default 'pending' check (status in ('pending','verified','rejected','suspended')),
  is_premium boolean not null default false,
  verified_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  price_note text
);

-- Data aduan/mesej: TIDAK boleh dibaca awam. Tiada polisi select awam.
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('contact','correction','business','complaint')),
  name text,
  contact text,
  subject text,
  message text not null,
  article_id uuid references public.articles(id),
  status text not null default 'new' check (status in ('new','reviewing','resolved','closed')),
  assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.analytics_events (
  id bigserial primary key,
  event_type text not null check (event_type in ('view','share','outbound_click')),
  article_id uuid references public.articles(id) on delete set null,
  reader_hash text,
  source text,
  platform text,
  created_at timestamptz not null default now()
);

-- ---------- Fungsi bantuan RLS ------------------------------------------------
-- SECURITY DEFINER supaya polisi tidak berulang-kali membaca jadual peranan.
create or replace function public.has_role(required staff_role)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = required);
$$;

create or replace function public.is_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('editor','admin'));
$$;

create or replace function public.current_reporter_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.reporters where profile_id = auth.uid() limit 1;
$$;

-- ---------- Row Level Security ------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.user_roles          enable row level security;
alter table public.reporters           enable row level security;
alter table public.bureaus             enable row level security;
alter table public.news_categories     enable row level security;
alter table public.articles            enable row level security;
alter table public.article_media       enable row level security;
alter table public.assignments         enable row level security;
alter table public.editorial_reviews   enable row level security;
alter table public.publication_history enable row level security;
alter table public.announcements       enable row level security;
alter table public.activities          enable row level security;
alter table public.businesses          enable row level security;
alter table public.products            enable row level security;
alter table public.complaints          enable row level security;
alter table public.analytics_events    enable row level security;

-- Profil: diri sendiri boleh baca/kemas kini; editor boleh baca semua.
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select using (id = auth.uid() or public.is_editor());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Peranan: hanya editor/admin boleh urus; pengguna boleh lihat peranan sendiri.
drop policy if exists roles_read on public.user_roles;
create policy roles_read on public.user_roles for select using (user_id = auth.uid() or public.is_editor());
drop policy if exists roles_admin_write on public.user_roles;
create policy roles_admin_write on public.user_roles for all using (public.has_role('admin')) with check (public.has_role('admin'));

-- Kategori & biro: bacaan awam; penulisan editor.
drop policy if exists categories_public_read on public.news_categories;
create policy categories_public_read on public.news_categories for select using (true);
drop policy if exists categories_editor_write on public.news_categories;
create policy categories_editor_write on public.news_categories for all using (public.is_editor()) with check (public.is_editor());

drop policy if exists bureaus_public_read on public.bureaus;
create policy bureaus_public_read on public.bureaus for select using (true);
drop policy if exists bureaus_editor_write on public.bureaus;
create policy bureaus_editor_write on public.bureaus for all using (public.is_editor()) with check (public.is_editor());

-- Wartawan: editor urus semua; wartawan lihat rekod sendiri.
drop policy if exists reporters_read on public.reporters;
create policy reporters_read on public.reporters for select using (public.is_editor() or profile_id = auth.uid());
drop policy if exists reporters_editor_write on public.reporters;
create policy reporters_editor_write on public.reporters for all using (public.is_editor()) with check (public.is_editor());

-- Artikel: awam hanya status published DAN published_at <= now().
drop policy if exists articles_public_read on public.articles;
create policy articles_public_read on public.articles for select
  using (status = 'published' and published_at is not null and published_at <= now());

drop policy if exists articles_staff_read on public.articles;
create policy articles_staff_read on public.articles for select
  using (public.is_editor() or reporter_id = public.current_reporter_id());

-- Wartawan hanya boleh mencipta artikel berstatus draft/in_coverage/revision/pending_review.
drop policy if exists articles_reporter_insert on public.articles;
create policy articles_reporter_insert on public.articles for insert
  with check (
    reporter_id = public.current_reporter_id()
    and status in ('draft','in_coverage','submitted','pending_review','revision')
  );

-- Wartawan boleh mengemas kini artikel sendiri SELAGI belum diluluskan/diterbitkan.
drop policy if exists articles_reporter_update on public.articles;
create policy articles_reporter_update on public.articles for update
  using (reporter_id = public.current_reporter_id() and status in ('draft','in_coverage','submitted','revision'))
  with check (reporter_id = public.current_reporter_id() and status in ('draft','in_coverage','submitted','pending_review','revision'));

-- Editor mengurus semua artikel, termasuk penerbitan dan penarikan balik.
drop policy if exists articles_editor_all on public.articles;
create policy articles_editor_all on public.articles for all
  using (public.is_editor()) with check (public.is_editor());

-- Media artikel mengikut keterlihatan artikel induk.
drop policy if exists article_media_public_read on public.article_media;
create policy article_media_public_read on public.article_media for select
  using (exists (select 1 from public.articles a where a.id = article_id and a.status = 'published' and a.published_at <= now()));
drop policy if exists article_media_editor_all on public.article_media;
create policy article_media_editor_all on public.article_media for all using (public.is_editor()) with check (public.is_editor());

-- Tugasan: wartawan hanya melihat/mengemas kini tugasan sendiri.
drop policy if exists assignments_read on public.assignments;
create policy assignments_read on public.assignments for select
  using (public.is_editor() or reporter_id = public.current_reporter_id());
drop policy if exists assignments_editor_all on public.assignments;
create policy assignments_editor_all on public.assignments for all using (public.is_editor()) with check (public.is_editor());
drop policy if exists assignments_reporter_update on public.assignments;
create policy assignments_reporter_update on public.assignments for update
  using (reporter_id = public.current_reporter_id())
  with check (reporter_id = public.current_reporter_id() and status in ('in_coverage','submitted','pending_review','revision'));

-- Semakan & sejarah: editor menulis, wartawan membaca rekod artikel sendiri.
drop policy if exists reviews_read on public.editorial_reviews;
create policy reviews_read on public.editorial_reviews for select
  using (public.is_editor() or exists (select 1 from public.articles a where a.id = article_id and a.reporter_id = public.current_reporter_id()));
drop policy if exists reviews_editor_insert on public.editorial_reviews;
create policy reviews_editor_insert on public.editorial_reviews for insert with check (public.is_editor());

drop policy if exists history_read on public.publication_history;
create policy history_read on public.publication_history for select using (public.is_editor());
drop policy if exists history_editor_insert on public.publication_history;
create policy history_editor_insert on public.publication_history for insert with check (public.is_editor());

-- Pengumuman: awam hanya yang aktif; editor urus.
drop policy if exists announcements_public_read on public.announcements;
create policy announcements_public_read on public.announcements for select using (active = true or public.is_editor());
drop policy if exists announcements_editor_all on public.announcements;
create policy announcements_editor_all on public.announcements for all using (public.is_editor()) with check (public.is_editor());

-- Aktiviti & direktori: awam baca yang disahkan sahaja.
drop policy if exists activities_public_read on public.activities;
create policy activities_public_read on public.activities for select using (published = true or public.is_editor());
drop policy if exists activities_editor_all on public.activities;
create policy activities_editor_all on public.activities for all using (public.is_editor()) with check (public.is_editor());

drop policy if exists businesses_public_read on public.businesses;
create policy businesses_public_read on public.businesses for select using (status = 'verified' or public.is_editor());
drop policy if exists businesses_editor_all on public.businesses;
create policy businesses_editor_all on public.businesses for all using (public.is_editor()) with check (public.is_editor());

drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select
  using (exists (select 1 from public.businesses b where b.id = business_id and b.status = 'verified') or public.is_editor());
drop policy if exists products_editor_all on public.products;
create policy products_editor_all on public.products for all using (public.is_editor()) with check (public.is_editor());

-- Aduan/mesej: TIADA polisi awam. Hanya editor membaca; penghantaran melalui
-- endpoint pelayan (service role) atau fungsi RPC terkawal dengan validasi + rate limit.
drop policy if exists complaints_editor_read on public.complaints;
create policy complaints_editor_read on public.complaints for select using (public.is_editor());
drop policy if exists complaints_editor_update on public.complaints;
create policy complaints_editor_update on public.complaints for update using (public.is_editor()) with check (public.is_editor());

-- Analitik: penulisan melalui endpoint pelayan; editor boleh membaca agregat.
drop policy if exists analytics_editor_read on public.analytics_events;
create policy analytics_editor_read on public.analytics_events for select using (public.is_editor());

-- ---------- Storan media ------------------------------------------------------
-- Buat bucket peribadi 'newsroom-media' melalui dashboard/CLI, kemudian:
-- insert into storage.buckets (id, name, public) values ('newsroom-media','newsroom-media',false) on conflict do nothing;

drop policy if exists media_staff_read on storage.objects;
create policy media_staff_read on storage.objects for select
  using (bucket_id = 'newsroom-media' and (public.is_editor() or owner = auth.uid()));
drop policy if exists media_staff_write on storage.objects;
create policy media_staff_write on storage.objects for insert
  with check (bucket_id = 'newsroom-media' and (public.is_editor() or public.current_reporter_id() is not null));
drop policy if exists media_editor_delete on storage.objects;
create policy media_editor_delete on storage.objects for delete
  using (bucket_id = 'newsroom-media' and public.is_editor());

-- ---------- Nota pelaksanaan ------------------------------------------------
-- 1. Tiada polisi awam untuk complaints, profiles, editorial_reviews, publication_history.
-- 2. Service role key HANYA digunakan dalam pelayan (route handler / server action) dan
--    tidak boleh dimasukkan dalam NEXT_PUBLIC_* atau kod klien.
-- 3. Semua "editor" mesti didaftarkan dalam user_roles oleh admin sebelum RLS memberi akses.
-- 4. Status artikel diterbitkan disemak dengan published_at <= now(); penjadualan sebenar
--    memerlukan pg_cron atau scheduled function, bukan pemprosesan sisi-klien.
