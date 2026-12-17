-- BBK Production Business Directory: first marketplace foundation (directory + moderated submissions).
-- Additive only. This migration intentionally does not create checkout, payment, or order tables.

begin;

create table if not exists public.business_categories (
  id text primary key,
  slug text not null unique,
  name text not null check (length(btrim(name)) between 1 and 100),
  description text not null default '' check (length(description) <= 300),
  sort_order integer not null default 0 check (sort_order between 0 and 10000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_categories_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (length(btrim(name)) between 2 and 140),
  description text not null check (length(btrim(description)) between 20 and 2500),
  category_id text not null references public.business_categories(id) on update cascade,
  business_type text not null check (business_type in ('physical','online','service','hybrid')),
  state text not null default 'Negeri Sembilan' check (length(state) between 2 and 80),
  district text not null check (length(btrim(district)) between 2 and 100),
  locality text not null default '' check (length(locality) <= 120),
  address text not null default '' check (length(address) <= 300),
  whatsapp text not null check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  website_url text not null default '' check (length(website_url) <= 500),
  facebook_url text not null default '' check (length(facebook_url) <= 500),
  instagram_url text not null default '' check (length(instagram_url) <= 500),
  tiktok_url text not null default '' check (length(tiktok_url) <= 500),
  logo_url text not null default '' check (length(logo_url) <= 1000),
  cover_image_url text not null default '' check (length(cover_image_url) <= 1000),
  is_featured boolean not null default false,
  claims_bukit_kepayang_resident boolean not null default false,
  is_bukit_kepayang_resident boolean not null default false,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','suspended')),
  verified_at timestamptz,
  contact_name text not null check (length(btrim(contact_name)) between 2 and 100),
  contact_phone text not null check (length(btrim(contact_phone)) between 8 and 40),
  contact_email text not null default '' check (length(contact_email) <= 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint businesses_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

create table if not exists public.business_verification_audit (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid not null references auth.users(id),
  old_status text not null check (old_status in ('pending','verified','rejected','suspended')),
  new_status text not null check (new_status in ('pending','verified','rejected','suspended')),
  old_bukit_kepayang_resident boolean not null default false,
  new_bukit_kepayang_resident boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.business_verification_audit enable row level security;
revoke all on table public.business_verification_audit from public, anon, authenticated;

create or replace function public.set_business_verification_status(
  p_business_id uuid,
  p_status text,
  p_actor_user_id uuid,
  p_is_bukit_kepayang_resident boolean
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_old_status text;
  v_old_local_resident boolean;
  v_claims_local_resident boolean;
begin
  if p_status not in ('verified','rejected','suspended') then
    raise exception 'Invalid business verification status';
  end if;
  if not exists (
    select 1 from public.editorial_roles
    where user_id = p_actor_user_id
      and role in ('chief_editor','assistant_chief_editor')
      and status = 'active'
  ) then
    raise exception 'Active chief editor permission required';
  end if;

  select verification_status, is_bukit_kepayang_resident, claims_bukit_kepayang_resident into v_old_status, v_old_local_resident, v_claims_local_resident
  from public.businesses
  where id = p_business_id
  for update;
  if not found then return false; end if;
  if p_status = 'verified' and coalesce(p_is_bukit_kepayang_resident, false) and not v_claims_local_resident then
    raise exception 'Bukit Kepayang resident claim must be submitted before assigning the community badge';
  end if;

  update public.businesses
  set verification_status = p_status,
      verified_at = case when p_status = 'verified' then now() else null end,
      is_bukit_kepayang_resident = case when p_status = 'verified' then coalesce(p_is_bukit_kepayang_resident, false) else is_bukit_kepayang_resident end,
      updated_at = now()
  where id = p_business_id;

  insert into public.business_verification_audit (business_id, actor_user_id, old_status, new_status, old_bukit_kepayang_resident, new_bukit_kepayang_resident)
  values (p_business_id, p_actor_user_id, v_old_status, p_status, v_old_local_resident,
    case when p_status = 'verified' then coalesce(p_is_bukit_kepayang_resident, false) else v_old_local_resident end);
  return true;
end;
$function$;

revoke all on function public.set_business_verification_status(uuid,text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_business_verification_status(uuid,text,uuid,boolean) to service_role;

create index if not exists businesses_public_status_idx
  on public.businesses (verification_status, is_featured desc, name);
create index if not exists businesses_category_status_idx
  on public.businesses (category_id, verification_status);
create index if not exists businesses_location_status_idx
  on public.businesses (state, district, locality, verification_status);
create index if not exists businesses_created_at_idx
  on public.businesses (created_at desc);

alter table public.business_categories enable row level security;
alter table public.businesses enable row level security;

revoke all on table public.business_categories from public, anon, authenticated;
revoke all on table public.businesses from public, anon, authenticated;

grant select (id, slug, name, description, sort_order)
  on table public.business_categories to anon, authenticated;
grant select (
  id, slug, name, description, category_id, business_type, state, district, locality,
  address, whatsapp, website_url, facebook_url, instagram_url, tiktok_url,
  logo_url, cover_image_url, is_featured, is_bukit_kepayang_resident, verified_at, created_at, updated_at
) on table public.businesses to anon, authenticated;

drop policy if exists business_categories_active_public_read on public.business_categories;
create policy business_categories_active_public_read
  on public.business_categories for select to anon, authenticated
  using (active = true);

drop policy if exists businesses_verified_public_read on public.businesses;
create policy businesses_verified_public_read
  on public.businesses for select to anon, authenticated
  using (verification_status = 'verified');

insert into public.business_categories (id, slug, name, description, sort_order)
values
  ('food-drink','makanan-minuman','Makanan & Minuman','Restoran, katering, bakeri, makanan siap dan minuman.',10),
  ('retail','kedai-runcit-barangan','Kedai & Barangan','Kedai runcit, barangan rumah dan keperluan harian.',20),
  ('fashion-beauty','fesyen-kecantikan','Fesyen & Kecantikan','Pakaian, aksesori, penjagaan diri dan kecantikan.',30),
  ('automotive','automotif','Automotif','Bengkel, alat ganti, aksesori dan penjagaan kenderaan.',40),
  ('construction','kontraktor-pembinaan','Kontraktor & Pembinaan','Kontraktor, renovasi, penyelenggaraan dan bahan binaan.',50),
  ('home-property','rumah-hartanah','Rumah & Hartanah','Hartanah, perabot, reka bentuk dalaman dan servis rumah.',60),
  ('health-care','kesihatan-penjagaan','Kesihatan & Penjagaan','Perkhidmatan penjagaan dan kesejahteraan yang sah.',70),
  ('education','pendidikan-latihan','Pendidikan & Latihan','Tuisyen, latihan, kelas kemahiran dan pendidikan.',80),
  ('tech-digital','teknologi-digital','Teknologi & Digital','IT, reka bentuk, pemasaran digital dan perkhidmatan teknologi.',90),
  ('professional-services','profesional-perkhidmatan','Profesional & Perkhidmatan','Perkhidmatan profesional dan sokongan perniagaan.',100),
  ('agriculture-local','pertanian-produk-tempatan','Pertanian & Produk Tempatan','Hasil tani, produk tempatan dan perusahaan kecil.',110),
  ('other','lain-lain','Lain-lain Perniagaan','Kategori perniagaan lain yang sesuai.',120)
on conflict (id) do update set
  slug = excluded.slug,
  name = excluded.name,
  description = excluded.description,
  sort_order = excluded.sort_order,
  active = true,
  updated_at = now();

commit;
