# BBK Editorial — staging gate (tiada perubahan produksi)

## Status

**Pra-migration. Jangan deploy, merge, pautkan CLI kepada produksi untuk `db push`, atau laksanakan SQL produksi dalam fasa ini.** Calon baharu ialah `candidates/0004_editorial_baseline_hardened.sql`; fail rollback berasingan ialah `candidates/0004_rollback_empty_baseline.sql`. Kedua-duanya di luar `supabase/migrations/`. Pelan dan matriks keputusan fasa 4 berada di [`STAGING-VALIDATION-PLAN.md`](STAGING-VALIDATION-PLAN.md).

Audit Supabase read-only yang telah direkodkan pada 2026-12-05: projek `mplzoqudbzrevhehghbc` sihat, sejarah migration kosong, tiada relasi dalam `public`, `auth.users` kosong, tiada bucket Storage, signup dimatikan, `site_url=http://localhost:3000`, dan `uri_allow_list` kosong. `public` memberi USAGE tetapi bukan CREATE kepada role API. Default ACL `postgres` untuk objek baharu meluaskan hak `anon`, `authenticated` dan `service_role`; migration ini revoke ACL setiap objek sebelum grant khusus. Tiada tetapan/Auth/DB/Cloudflare produksi diubah.

Tiada projek staging muncul dalam senarai projek Supabase yang disambungkan. Oleh itu, keputusan di bawah ialah ujian pada PostgreSQL sementara PGlite — **bukan** validasi sebenar PostgREST/Supabase Auth dan bukan pensijilan keselamatan produksi. Projek staging sebenar masih wajib sebelum kelulusan pemasangan produksi.

## Ujian pangkalan data sementara — PASS

Jalankan dari root repo:

```sh
npm ci
npm run test:migration
```

`@electric-sql/pglite@0.3.16` menjalankan PostgreSQL 17.5 WASM secara lokal dalam proses Node; harness mencipta schema/function `auth` minimum dan role `anon`, `authenticated`, `service_role` tiruan. Tiada URL atau sambungan Supabase digunakan oleh ujian.

Keputusan yang diperoleh:

- Migration candidate berjaya digunakan pada DB kosong sementara; rollback candidate juga diuji.
- `anon`: boleh membaca view awam sahaja; tidak boleh membaca jadual editorial, memanggil helper/RPC, atau menulis.
- `authenticated` tanpa role: RLS memulangkan 0 rekod; RPC ditolak.
- UUID yang mempunyai role tetapi JWT email tidak sepadan tetap ditolak.
- Ketua Editor tepat: boleh membaca jadual editorial dan memanggil RPC; tidak boleh INSERT/UPDATE jadual artikel/sejarah secara terus.
- Pengguna authenticated lain cuba menukar artikel sedia ada: RPC ditolak, kandungan dan sejarah tidak berubah.
- RPC menyimpan artikel + sejarah semakan; ujian sengaja menghasilkan duplicate review ID selepas upsert artikel dan mengesahkan tajuk artikel kembali kepada nilai asal serta tiada sejarah separa.
- View awam tidak mendedahkan `sources`, `imageSourceUrl`, `reporterId`, `assignmentId`, `editorFlags`, `reviewNote` atau `scheduledAt`. `recordMeta` hanya mengandungi `jenis`, `tarikh`, `masa`, `tempat`, `penganjur`; medan `pengerusi`, `pencatat`, `hadir`, `dokumen` dan kunci tambahan tidak muncul.
- Rollback gagal tertutup apabila artikel/sejarah/media mengandungi data; rollback empty-baseline berjaya selepas data dibuang dalam DB sementara dan mengekalkan baris `auth.users`.

Harness ini bukan emulator PostgREST: staging mesti mengesahkan penerbitan view/API, JWT Auth sebenar, grant schema/cache PostgREST, dan redirects Auth sebelum produksi.

## Klasifikasi medan dan projection awam

| Medan | Klasifikasi | Pendedahan |
|---|---|---|
| `sources` | Dalaman — nota sumber/temu bual; boleh mengandungi identiti atau maklumat bukan untuk atribusi | Tidak dipaparkan oleh UI awam atau `public_editorial_articles`; hanya editor berautentikasi melihat payload asal |
| `publicSources` | Atribusi awam yang disemak Ketua Editor | Dibenarkan dalam allow-list view dan dipaparkan sebagai “Rujukan” jika diisi |
| `recordMeta` | Metadata dokumen campuran | View membina objek baharu dengan allow-list string sahaja: `jenis`, `tarikh`, `masa`, `tempat`, `penganjur`. `pengerusi`, `pencatat`, `hadir`, `dokumen` dan kunci lain dikecualikan |
| `imageSourceUrl` | URL asal/rujukan dalaman; mungkin pautan peribadi atau ber-token | Tidak dihantar ke view awam dan tiada pautan dipaparkan. `imageCredit` yang disahkan kekal sebagai kredit awam |
| `editorFlags`, `reviewNote`, `assignmentId`, ID wartawan, `scheduledAt` | Workflow/dalaman | Tidak berada dalam projection awam |
| `lead`, `editorPick`, `specialReport`, `photoStory`, `sponsored` | Penanda paparan editorial | Kekal dalam allow-list kerana susun atur awam memerlukannya; semak semula jika model paparan berubah |

Paparan artikel awam tidak lagi memaparkan `sources` mentah atau URL asal gambar. Borang editor memisahkan nota temu bual dalaman daripada `publicSources` yang diluluskan.

## Model akses RLS/ACL

| Aktor | SELECT jadual artikel/role/media/review | SELECT view awam | Tulis artikel/sejarah | Tulis metadata media |
|---|---|---|---|---|
| `PUBLIC` | Tiada | Tiada | Tiada | Tiada |
| `anon` | Tiada | Ya, artikel terbit, belum luput, tidak diarkibkan sahaja | Tiada | Tiada |
| `authenticated` tanpa role / email lain | ACL jadual hanya SELECT untuk data editor; RLS menapis semua baris | Ya, projection awam | Tiada grant; RPC menolak | Grant media tersedia tetapi RLS menolak |
| Akaun tepat `krtbukitkepayang@gmail.com` + baris `chief_editor` | Ya, mengikut RLS | Ya | Hanya `save_editorial_change(jsonb,jsonb)`; direct table INSERT/UPDATE tiada grant/policy | Ya, mengikut RLS |
| `service_role` | Tiada grant BBK dalam candidate | Tiada | Tiada; tidak digunakan aplikasi | Tiada |
| `postgres` | Pemilik/operasi migrasi | Pemilik view | Pemilik RPC | Pemilik objek |

Schema `public` sendiri tidak diberi CREATE kepada API roles; table grants tidak memberi DELETE. `editorial_articles` mempunyai policy SELECT editor sahaja. `editorial_reviews` hanya mempunyai policy SELECT editor; tiada INSERT langsung. Media ada RLS policy editor untuk SELECT/INSERT/UPDATE, tetapi ACL tidak memberi DELETE.

### Fungsi SECURITY DEFINER dan pemilikan

- `public.is_bbk_chief_editor()` dan `public.save_editorial_change(jsonb,jsonb)` menggunakan `SECURITY DEFINER`, `SET search_path = pg_catalog`, nama jadual/fungsi yang qualified, dan pemilik ditetapkan eksplisit kepada `postgres`.
- `save_editorial_change` memeriksa JWT email tepat bersama role row. Ia menulis artikel dan review dalam satu panggilan PostgreSQL; exception pada mana-mana INSERT/constraint membatalkan kedua-duanya.
- `PUBLIC`, `anon`, dan `service_role` tidak diberi EXECUTE. `authenticated` sahaja boleh EXECUTE; identiti tetap diperiksa dalam fungsi.
- `editorial_roles` hanya menerima `chief_editor`, unique index membenarkan paling banyak seorang. Tidak ada RPC/bootstrap awam.
- API artikel menggunakan RPC tersebut. Endpoint sejarah hanya GET; POST memulangkan 405. Artikel tidak boleh ditulis melalui table REST secara terus.
- Ujian sementara mengesahkan owner, `prosecdef`, `proconfig`, EXECUTE ACL, RLS, direct-write denial dan atomic rollback. Ujian owner `postgres` masih perlu diulang pada projek staging sebenar serta identiti role yang digunakan oleh CLI.

## Prosedur staging yang wajib sebelum produksi

1. Cipta/kenal pasti projek **staging berasingan**; sahkan ref bukan `mplzoqudbzrevhehghbc`. Jangan guna production ref untuk ujian.
2. Pastikan staging kosong, signup dimatikan, Auth URL redirect menggunakan domain staging sahaja, dan ada backup/snapshot. Simpan migration sebagai satu timestamp file baharu yang dihasilkan oleh Supabase CLI; jangan salin legacy 0001/0002 ke `supabase/migrations/`.
3. Jalankan `npm ci && npm run test:migration`. Semak candidate dan rollback diff terhadap fail yang diuji.
4. Gunakan Supabase CLI pada staging sahaja: `supabase link --project-ref <STAGING_REF>`, kemudian `supabase db push --dry-run --linked`; pastikan satu-satunya pending migration ialah baseline ini. Semak owner, ACL, RLS, fungsi, view dan schema cache selepas `supabase db push --linked` staging.
5. Sediakan Auth staging dengan signup off dan URL staging. Jemput/aktifkan **akaun rasmi sahaja** melalui dashboard/email; jangan gunakan akaun Editor demo. Jangan letak kata laluan dalam repo, skrip, log atau chat.
6. Uji staging: anonymous API/view, akaun rasmi sign-in, create draft, read-after-write, edit, review dan audit row dalam DB, publish, URL awam, role kedua tanpa hak (jika diwujudkan sebagai akaun Auth biasa, jangan beri role), update yang gagal/duplicate review, callback/reset password, dan buka URL sama dalam browser bersih kedua.
7. Sahkan artikel awam tidak mengandungi `sources`, `imageSourceUrl`, atau subfield `recordMeta` dalaman. Sahkan percubaan write terus ke jadual ditolak.
8. Simpan output SQL grants/policies, migration list, test evidence dan approval. Jika mana-mana pemeriksaan gagal, hentikan; jangan salin migration ke folder produksi.

PGlite telah menguji tingkah laku PostgreSQL fungsi/ACL/RLS dengan role/auth shim, tetapi belum menggantikan langkah 4–8.

## Konfigurasi Auth produksi — prosedur sahaja, belum dilakukan

Selepas staging lulus dan ada kelulusan release:

1. Dalam Supabase Dashboard projek produksi, Auth → URL Configuration: set **Site URL** kepada `https://bbk.krtbukitkepayang.workers.dev` (tiada slash di hujung).
2. Additional Redirect URLs: tambah laluan callback HTTPS tepat `https://bbk.krtbukitkepayang.workers.dev/auth/callback`. Jangan tambah wildcard atau preview origins. Aplikasi menghantar pemulihan ke callback itu dengan `next=/reset-password`; uji bahawa URL query ini diterima semasa staging. Jika Supabase memerlukan padanan query eksplisit, tambah hanya URI callback penuh yang diperhatikan dalam e-mel staging.
3. Kekalkan public signup disabled. Pastikan Email provider aktif, confirmation/recovery email berfungsi, dan dasar kata laluan minimum sekurang-kurangnya 12 aksara selaras dengan UI. Jangan hidupkan auto-confirm atau anonymous sign-in.
4. Tetapkan `NEXT_PUBLIC_SITE_URL=https://bbk.krtbukitkepayang.workers.dev` dalam persekitaran build Worker dan set URL projek + publishable/anon key yang betul selepas staging. Jangan letak service-role key pada klien. Tiada tetapan Cloudflare diubah sekarang; sebarang Worker env/deployment memerlukan kelulusan berasingan.
5. Uji login email/password, sign-out, password recovery → `/auth/callback?next=/reset-password` → password update → `/admin`. Pastikan callback tidak menerima `next` luar allow-list dan role guard kekal menolak alamat lain.

## Provisioning akaun rasmi tanpa password hardcoded

Selepas migration berada di staging/produksi dan Auth URL lulus semakan, gunakan Supabase Dashboard → Authentication → Users untuk **invite/create** `krtbukitkepayang@gmail.com` melalui aliran e-mel rasmi. Pemilik akaun menetapkan password sendiri melalui pautan recovery/activation. Jangan gunakan `create user` yang menetapkan password dalam SQL, jangan masukkan password dalam source code, dan jangan gunakan akaun demo.

Selepas pengguna mengesahkan e-mel, operator yang dipercayai mengesahkan alamat/UUID dalam Dashboard. Barulah role diberikan melalui transaksi operator-only yang guarded berikut (tiada password terlibat). Jalankan hanya selepas semua staging gate dan release approval selesai:

```sql
BEGIN;
DO $provision$
DECLARE
  v_user_id uuid;
  v_count integer;
BEGIN
  SELECT count(*), min(id::text)::uuid
    INTO v_count, v_user_id
    FROM auth.users
   WHERE lower(btrim(email)) = 'krtbukitkepayang@gmail.com'
     AND email_confirmed_at IS NOT NULL;
  IF v_count <> 1 OR v_user_id IS NULL THEN
    RAISE EXCEPTION 'Perlu tepat satu akaun rasmi yang telah disahkan';
  END IF;
  IF EXISTS (SELECT 1 FROM public.editorial_roles WHERE role = 'chief_editor') THEN
    RAISE EXCEPTION 'Role Ketua Editor sudah diberikan; hentikan dan audit dahulu';
  END IF;
  INSERT INTO public.editorial_roles(user_id, role)
  VALUES (v_user_id, 'chief_editor');
END;
$provision$;
COMMIT;
```

Ini SQL provisioning candidate untuk transaksi admin selepas validasi, bukan arahan untuk dijalankan sekarang. Selepas itu, sahkan `user_id`, email confirmed, satu role row, dan login dengan akaun rasmi sahaja.

## Arahan pemasangan produksi berurutan — release gate sahaja

**Jangan jalankan sekarang.** Projek staging sebenar dan browser-level acceptance belum selesai.

1. Lengkapkan keseluruhan prosedur staging; dapatkan semakan bebas migration/security dan kelulusan eksplisit untuk produksi.
2. Buat backup/PITR checkpoint dan rekod baseline produksi. Ulang preflight read-only: migration history kosong, tiada relation `public`, tiada data/role, Auth signup off; jika keadaan berbeza daripada audit, berhenti dan reka migration baru (jangan guna baseline kosong ini).
3. Dalam release branch yang diluluskan, buat timestamp migration: `supabase migration new bbk_editorial_baseline`. Salin **fail 0004 yang diuji tepat** ke fail timestamp itu dan bandingkan byte-for-byte. Pastikan folder migration tiada 0001/0002 legacy.
4. Paut CLI ke ref produksi yang telah disahkan secara berasingan: `supabase link --project-ref mplzoqudbzrevhehghbc`. Jalankan `supabase migration list --linked` dan semak target/ref sebelum sebarang push.
5. Jalankan `supabase db push --dry-run --linked`; semak hanya migration baseline yang dijangka. Jika tool meminta reset, perubahan tambahan, atau menunjukkan chain lain, batalkan.
6. Selepas kelulusan kedua daripada operator/approver, jalankan `supabase db push --linked` melalui pipeline terkawal. Simpan output dan jalankan `supabase migration list --linked`; sahkan jadual/policies/grants/view/function owners di produksi.
7. Tetapkan Site URL/redirect Auth mengikut bahagian di atas (signup kekal disabled), kemudian invite akaun rasmi dan beri role menggunakan provisioning transaction yang guarded. Jangan deploy Worker pada langkah ini.
8. Uji login, read/write atomik, role deny, public URL, Auth recovery dan browser kedua pada konfigurasi calon tanpa membuka portal umum lebih awal. Deployment Worker ialah release berasingan dengan kelulusan tersendiri.

## Rollback dan pemulihan

- Migration 0004 ialah satu transaksi; jika DDL gagal sebelum COMMIT, perubahan migration sepatutnya rollback. Sahkan migration history selepas kegagalan sebelum retry.
- Jika baseline berjaya tetapi **belum ada artikel/review/media**, hentikan app writes dan rollback Worker terlebih dahulu. Fail `0004_rollback_empty_baseline.sql` memeriksa semua objek dijangka dan menolak rollback jika data editorial wujud; ia menarik balik role row tetapi sengaja mengekalkan akaun Auth. Ujinya lulus pada PGlite untuk empty baseline dan menolak keadaan berisi.
- Rollback bukan operasi untuk data berisi. Jika artikel, review atau metadata media sudah wujud, jangan drop jadual dan jangan jalankan rollback candidate. Bekukan writes, eksport/snapshot, pulihkan melalui PITR/backup yang disahkan atau keluarkan forward-fix migration. Jangan padam akaun Auth sebagai sebahagian rollback DB.
- Selepas pemulihan, sahkan migration ledger, object inventory, roles, public view, dan tingkah laku API sebelum membuka writes semula.

## Checklist selepas pemasangan (belum dijalankan)

- [ ] Migration ledger hanya memuat migration yang diluluskan; tiada legacy 0001/0002.
- [ ] RLS enabled pada semua jadual editorial; ACL jadual/sequence/function dan view tepat seperti matrix.
- [ ] Owner RPC/view `postgres`; `search_path=pg_catalog`; EXECUTE hanya `authenticated` untuk helper/RPC dan helper memeriksa exact email + role.
- [ ] Anonymous hanya boleh `SELECT` projection awam; GET memulangkan artikel published/due/non-deleted sahaja.
- [ ] Artikel + review berjaya commit bersama; duplicate/invalid review meninggalkan kedua-duanya tidak berubah.
- [ ] Direct article/review writes, wrong-email JWT, authenticated non-editor, dan role tidak sah ditolak.
- [ ] `sources`, `imageSourceUrl`, `recordMeta` sensitif, IDs/flags/notas dalaman tiada dalam JSON awam.
- [ ] Account rasmi disahkan; tepat satu role `chief_editor`; signup kekal disabled.
- [ ] Auth callback/recovery berfungsi pada origin Workers HTTPS yang tepat; tiada redirect wildcard.
- [ ] Login rasmi → draft → edit → review → publish → URL awam → browser/peranti kedua lulus.
- [ ] Backup, runbook rollback, operator, dan release approval direkodkan sebelum deployment.

## Risiko terbuka

1. Tiada Supabase staging project tersedia dalam sambungan ini; PGlite bukan pengganti validasi PostgREST/Auth sebenar.
2. Pengeluaran dua rekod kini atomik melalui RPC tetapi sejarah dan artikel hanya diuji pada PostgreSQL WASM; PostgREST RPC schema cache/claim integration belum dibuktikan.
3. `editorial_media` hanya menyimpan metadata/URL; tiada Storage bucket atau upload binary/RLS.
4. `assignments`, announcements, inbox, analytics, identity/homepage editing, calendar event management dan scheduled publisher bukan sebahagian baseline DB.
5. Pengarang selain Ketua Editor belum mempunyai akaun Auth atau hak tersendiri. Ketua Editor yang sah boleh mengedit artikel newsroom mana-mana wartawan; jika polisi per-user ownership diperlukan, tambah `created_by`/RLS berasingan sebelum onboarding wartawan.
6. Migration baseline mengandaikan public schema kosong. Perbezaan dengan preflight audit bermaksud berhenti dan bina migration lain.
7. Kandidat belum lulus pentest/semakan bebas Supabase staging dan **belum selamat untuk dilabel production-ready**.
