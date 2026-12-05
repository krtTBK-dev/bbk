# BBK Editorial — pelan pra-aktivasi produksi (approval gate)

**Status: BELUM AKTIF dan belum layak dipasang terus ke produksi.** Dokumen ini urutan kerja sahaja; tiada perubahan produksi dilakukan. Satu SELECT katalog read-only dibuat hanya untuk audit `rls_auto_enable()` atas arahan CTO. Jangan jalankan SQL perubahan, ubah Auth, wujudkan akaun, deploy Worker atau ubah Cloudflare tanpa kelulusan CTO yang berasingan.

## Keadaan projek yang disahkan setakat 2026-12-05

Pemeriksaan metadata read-only melalui integrasi Supabase menunjukkan satu projek yang boleh diakses, ref `mplzoqudbzrevhehghbc`, status projek aktif sihat; servis Auth, DB, REST dan Storage semuanya melaporkan sihat. Migration list kosong. Auth config menunjukkan signup disabled, email provider enabled, phone disabled, auto-confirm disabled, `site_url=http://localhost:3000`, redirect allow-list kosong dan password minimum 6 aksara.

Pada arahan CTO, satu audit katalog **SELECT sahaja** dijalankan pada `mplzoqudbzrevhehghbc` untuk `public.rls_auto_enable()`; tiada DDL/DML dijalankan. Hasil dan remediation terkawal ada di [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). Jadual editorial, Auth users dan bucket newsroom-media tidak diubah/dipasang. Health Storage tidak membuktikan bucket BBK wujud. Tiada projek staging berasingan disahkan.

## Gate 0 — syarat sebelum menyentuh produksi

1. CTO meluluskan secara bertulis hash tepat candidate migration, arahan pemasangan, operator, tetingkap penyelenggaraan dan pelan pemulihan.
2. Sediakan projek staging **berasingan** dengan Auth, REST dan Storage sebenar. Jalankan seluruh `STAGING-VALIDATION-PLAN.md` dan `npm run test:editorial-acceptance` di sana. PGlite sahaja bukan kelulusan produksi.
3. Semakan definisi/ACL/dependency `public.rls_auto_enable()` telah dibuat melalui SELECT read-only dan remediation dicadangkan dalam [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). Dapatkan approval CTO sebelum menjalankan REVOKE dan refresh Security Advisor; sehingga itu dua finding berasaskan ACL masih terbuka.
4. Sahkan hostname Cloudflare BBK kanonik dan Worker build/env yang akan menerima callback. Nilai `bbk.krtbukitkepayang.workers.dev` pernah dicadangkan dalam README, tetapi pemetaan aktif belum disahkan dalam kerja ini.
5. Pastikan application release yang akan diaktifkan sudah diluluskan secara berasingan. Tiada perubahan Cloudflare dibuat oleh pelan ini.

**Hentikan** jika projek bukan kosong, migration history berubah, bucket newsroom-media sudah wujud (walaupun nampak sama), Auth URL tidak dapat diasingkan, role lain sudah ada, atau SQL/hash berbeza. Jangan cuba menyesuaikan baseline pada data sedia ada.

## Gate 1 — backup dan pemulihan

1. Tetapkan operator bernama dan waktu; umumkan freeze semua penulisan kandungan. Simpan salinan candidate + rollback + SHA-256 dalam rekod perubahan yang diluluskan.
2. Dalam Supabase Dashboard, ambil backup/snapshot pangkalan data sebelum pemasangan; pastikan operator tahu lokasi, masa dan prosedur restore/PITR yang tersedia pada plan projek. Sahkan bahawa backup boleh dipilih untuk restore; backup belum diuji oleh agent.
3. Eksport inventori Auth users dan tetapan Auth yang relevan dengan kaedah dashboard yang diluluskan. Jangan eksport password, token, service-role key atau recovery link ke repo/chat.
4. Inventori bucket dan objek Storage sebelum perubahan. Candidate mensyaratkan bucket ID `newsroom-media` tiada; jika wujud, hentikan dan jangan gunakan rollback untuk memadamkannya. Salin fail Storage di luar DB backup mengikut prosedur organisasi.
5. Simpan salinan env Worker secara selamat dan rekod versi deployment/env terdahulu melalui saluran operasi berizin. Jangan masukkan secrets ke Git.
6. Recovery jika pemasangan DB gagal di tengah: migration ini transactional; sahkan status migration/objek dahulu. Jika commit telah berjaya, pilih **forward-fix** sebagai laluan utama. Rollback SQL hanya dibenarkan jika keseluruhan preflight fail-closed di seksyen 7 lulus, data kekal empty/default dan approval rollback khusus diberi. Restore snapshot/PITR ialah pilihan jika state bercampur; uji restore melalui staging, jangan andaikan.

## Gate 2 — preflight read-only tepat sebelum pemasangan

Operator menilai output berikut dan menyimpannya dalam change record. Contoh SQL ini ialah arahan masa depan sahaja; **belum dijalankan**:

```sql
-- Migration history dan objek public. Sahkan kosong selain objek platform yang dijangka.
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
SELECT n.nspname, c.relname, c.relkind
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S','f')
ORDER BY c.relname;

-- Fungsi bernama ini boleh mempunyai overload; semak semua overload, body,
-- owner, SECURITY DEFINER, fixed search_path, ACL dan dependency sebelum REVOKE.
SELECT p.oid::regprocedure AS signature, r.rolname AS owner, p.prosecdef,
       p.proconfig, p.proacl,
       pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute,
       pg_catalog.pg_get_functiondef(p.oid) AS definition
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
JOIN pg_catalog.pg_roles r ON r.oid = p.proowner
WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable';
SELECT t.tgrelid::regclass AS attached_to, t.tgname, pg_catalog.pg_get_triggerdef(t.oid)
FROM pg_catalog.pg_trigger t
WHERE NOT t.tgisinternal AND t.tgfoid IN (
  SELECT p.oid FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
);
SELECT e.evtname, e.evtevent, e.evtowner::regrole, e.evtenabled, e.evttags,
       e.evtfoid::regprocedure
FROM pg_catalog.pg_event_trigger e
WHERE e.evtfoid IN (
  SELECT p.oid FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
);

-- Auth count, Storage bucket collision, dan role rows.
SELECT count(*) AS auth_users FROM auth.users;
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
FROM storage.buckets WHERE id = 'newsroom-media';
SELECT to_regclass('public.editorial_roles') AS existing_editorial_roles;
```

Jika schema `supabase_migrations`/view migration berbeza pada versi platform, jangan meneka query pengganti: gunakan Supabase CLI `migration list --linked` dan minta operator Supabase semak. Jangan jalankan write/DDL semasa preflight.

Sahkan tiada legacy migration `0001`/`0002` pernah digunakan; candidate 0004 ini fresh baseline, bukan chain upgrade. Pastikan jadual `public` yang dijangka kosong. Kandidat akan gagal dan rollback transaksinya jika objek nama bertindih. Pastikan bucket newsroom-media **tiada** sebelum migration. Pastikan tiada user editorial/role sedia ada yang perlu dikekalkan.

## Gate 3 — keputusan Security Advisor dan remediation fungsi

Audit katalog read-only sebenar direkod dalam [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). `public.rls_auto_enable()` ialah event-trigger function yang masih diperlukan oleh event trigger `ensure_rls`; jangan drop function atau event trigger. Ia berfungsi bagi `ddl_command_end` dengan tags `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO` untuk mengaktifkan RLS pada table baru di `public`.

ACL semasa memberi EXECUTE kepada `PUBLIC`, `anon`, `authenticated`, `service_role` dan owner `postgres`. Maka underlying ACL conditions untuk `anon_security_definer_function_executable` serta `authenticated_security_definer_function_executable` disahkan masih wujud. Dashboard Security Advisor tidak di-refresh/diakses, jadi status paparan terkini belum disahkan. Function owner `postgres`; `SECURITY DEFINER`; `search_path=pg_catalog`; event trigger `ensure_rls` enabled (`O`), milik `postgres`; tiada table triggers atau fungsi lain yang merujuk function dalam body ditemui. Trigger event ialah catalog dependency.

SQL cadangan untuk semakan CTO sahaja—**belum dijalankan**:

```sql
BEGIN;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable()
  FROM PUBLIC, anon, authenticated, service_role;
DO $verify$
BEGIN
  IF pg_catalog.has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', 'public.rls_auto_enable()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Direct API-role EXECUTE remains; abort remediation';
  END IF;
  IF NOT pg_catalog.has_function_privilege('postgres', 'public.rls_auto_enable()', 'EXECUTE')
     OR NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_event_trigger e
       WHERE e.evtname = 'ensure_rls'
         AND e.evtfoid = 'public.rls_auto_enable()'::regprocedure
         AND e.evtenabled = 'O'
     ) THEN
    RAISE EXCEPTION 'Owner/event-trigger dependency changed; abort remediation';
  END IF;
END;
$verify$;
COMMIT;
```

Owner `postgres` kekal mempunyai EXECUTE; tiada role API diperlukan untuk memanggil event-trigger function secara terus. Event-trigger dependency terus menunjuk fungsi yang sama. Ujian PGlite lokal mensimulasikan REVOKE ini dan menunjukkan event trigger masih mengaktifkan RLS apabila DDL dilaksanakan sebagai role lain; ia simulasi lokal, bukan ujian produksi. Jangan jalankan transaksi ini tanpa kelulusan change khusus CTO. **Jangan DROP FUNCTION atau DROP EVENT TRIGGER**; dependency itu masih diperlukan. Jika selepas itu Security Advisor kekal memberi finding, audit ACL efektif semula dan jangan ubah code/trigger secara membuta tuli.

Body semasa menangkap `WHEN OTHERS` ketika ALTER TABLE lalu hanya `RAISE LOG`, bukan menggagalkan DDL. Itu risiko operasi yang dicatat untuk review berasingan; tidak diubah dalam remediation akses EXECUTE ini.

Empat `SECURITY DEFINER` dalam candidate migration 0004 ialah fungsi berasingan: semua `OWNER TO postgres`, `SET search_path = pg_catalog`; helper + 3 RPC di-revoke daripada `PUBLIC`, `anon`, `authenticated`, `service_role`, kemudian EXECUTE diberi kepada `authenticated` kerana app memerlukannya. Pastikan grant itu kekal selepas migration dan jangan mencampur-adukkan ia dengan function event-trigger produksi di atas.

## Gate 4 — migrasi 0004 yang tepat

Fail yang diluluskan sebagai sumber SQL:

- `supabase/candidates/0004_editorial_baseline_hardened.sql`
- SHA-256 semasa: `bea4c19cd13ca50be2af9051a014950035c6621b9e76c1348ec38c7727b3ab37`
- Rollback terasing: `supabase/candidates/0004_rollback_empty_baseline.sql`
- SHA-256 rollback semasa: `e83c0c3ca044daaa33386fba6335ffd195f79d08815052efa2376fa281cee789`

Selepas staging lulus dan CTO memberi approval:

1. Salin **byte tepat** candidate yang hash-nya telah diluluskan ke fail timestamp baru `supabase/migrations/<UTC_TIMESTAMP>_editorial_baseline.sql`. Jangan masukkan candidate lama 0001/0002 atau fail rollback ke chain migration produksi.
2. Operator menjalankan `supabase link --project-ref mplzoqudbzrevhehghbc` dari checkout/tag release yang diperiksa; sahkan output ref sekali lagi. Jangan guna project ref daripada env yang tidak diketahui.
3. Jalankan `supabase migration list --linked` dan `supabase db push --dry-run --linked`; pastikan hanya satu migration baseline yang diluluskan akan dipasang. Jika output lain, berhenti.
4. Selepas CTO meluluskan output dry-run, jalankan `supabase db push --linked` dalam tetingkap penyelenggaraan. Jangan jalankan command ini sebelum approval. Simpan output; jangan guna Dashboard SQL editor untuk paste semula migration yang hash-nya berbeza.

Candidate membina lima jadual editorial/site-content dan satu manifest dalaman, dua public views, empat fungsi `SECURITY DEFINER`, dua indeks editorial, RLS/polisi jadual, bucket `newsroom-media` awam-baca, dan empat polisi Storage. Fungsi automasi `rls_auto_enable()` tiada di dalam migration. Bucket preflight sengaja menolak bucket bernama sama yang wujud sebelum pemasangan; jangan ubah syarat itu.

## Gate 5 — pemeriksaan selepas migration

Semua pemeriksaan ini perlu dibuat sebelum provisioning pengguna atau membuka aplikasi:

1. Migration list hanya menunjukkan baseline tepat. Sahkan enam jadual (termasuk `editorial_install_manifest`), dua views, indeks yang dijangka, bucket dan empat polisi Storage termasuk OID manifest, target table, permissive mode, operasi, roles, USING dan WITH CHECK.
2. Sahkan RLS enabled pada semua jadual editorial/manifest. API roles tidak boleh `CREATE` dalam `public`; `anon` tidak boleh membaca jadual private atau `EXECUTE` helper/RPC; authenticated tanpa peranan tidak boleh membaca payload private; tiada direct INSERT/UPDATE/DELETE artikel/review/site-content.
3. Sahkan owner `postgres`, `prosecdef=true`, `search_path=pg_catalog`, ACL function tepat. `authenticated` boleh EXECUTE helper dan tiga RPC yang diperlukan; `anon`, `PUBLIC` serta `service_role` tidak boleh EXECUTE.
4. Sahkan view awam hanya artikel published/due/non-deleted dan projection allow-list; settings dan announcement inactive ditapis betul. Uji REST sebenar sebagai anon dan authenticated.
5. Sahkan bucket config public-read, had 10 MiB/MIME allow-list, upload hanya Chief Editor, public GET berjaya dan anon upload ditolak.
6. Semak Security Advisor selepas perubahan; dua warning EXECUTE yang dirujuk CTO mesti mempunyai keputusan tertutup berasaskan ACL sebenar. Simpan bukti dan semakan bebas.

Jangan teruskan jika mana-mana pemeriksaan berlainan daripada candidate atau Advisor masih menandai isu tidak difahami.

## Gate 6 — Auth dan provisioning satu akaun sahaja

Dilakukan operator manusia dengan approval Auth bertulis, selepas DB migration lulus:

1. Sahkan hostname production Cloudflare yang aktif melalui pemilik domain/Cloudflare; jangan guna hostname preview. Di Auth → URL Configuration tetapkan Site URL kepada origin HTTPS yang disahkan, tanpa trailing slash. Tambah hanya callback tepat `https://<HOST-KANONIKAL>/auth/callback`; jangan wildcard.
2. Pastikan signup kekal disabled, email provider enabled, auto-confirm disabled. Naikkan minimum password daripada konfigurasi semasa 6 kepada sekurang-kurangnya 12 aksara (atau polisi CTO lebih ketat). Pastikan recovery confirmation berfungsi. Jangan enable phone/anonymous login.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, publishable/anon key, dan `NEXT_PUBLIC_SITE_URL` pada deployment Worker melalui proses secrets/env Cloudflare yang diluluskan. Tiada service-role key dalam frontend. Tiada env/deployment diubah oleh agent.
4. Dengan signup masih disabled, gunakan Supabase Dashboard **Invite user** untuk `krtbukitkepayang@gmail.com` sahaja. Penerima menyelesaikan pengesahan dan menetapkan password melalui email/dashboard; password tidak dicatat dalam repo, log atau chat. Jangan cipta akaun wartawan/demo.
5. Operator pastikan hanya satu user dengan email tepat, e-mel disahkan, sebelum menetapkan role. Selepas approval bertulis, grant role menggunakan transaksi SQL terkawal di bawah. SQL belum dijalankan:

```sql
BEGIN;
DO $grant_chief_editor$
DECLARE
  v_user_id uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.editorial_roles) THEN
    RAISE EXCEPTION 'Role editorial sedia ada; hentikan dan semak manual';
  END IF;
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(btrim(email)) = 'krtbukitkepayang@gmail.com'
    AND email_confirmed_at IS NOT NULL;
  IF v_user_id IS NULL OR (SELECT count(*) FROM auth.users
       WHERE lower(btrim(email)) = 'krtbukitkepayang@gmail.com'
         AND email_confirmed_at IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION 'Perlu tepat satu akaun rasmi yang telah disahkan';
  END IF;
  INSERT INTO public.editorial_roles(user_id, role) VALUES (v_user_id, 'chief_editor');
END;
$grant_chief_editor$;
COMMIT;
```

6. Buka `/login`, uji e-mel/password, reset password, callback, logout dan refresh. Semak `/admin` hanya berfungsi untuk akaun rasmi yang disahkan/berrole. Jangan salin token atau recovery URL ke bukti.

## Gate 7 — penerimaan dan buka trafik

Pada staging jalankan skrip dan checklist [`STAGING-VALIDATION-PLAN.md`](STAGING-VALIDATION-PLAN.md). Skrip hanya menerima ref staging eksplisit, enggan ref produksi yang diketahui dan tidak mencipta pengguna. Ia akan menyimpan test article/review/audit row dalam staging, mencipta objek media sementara dan memulihkan site content asal; jalankan hanya pada DB staging disposable dan semak status cleanup selepas run. UI checklist wajib menguji browser/peranti kedua kerana skrip HTTP tidak mengesahkan interaksi browser.

Selepas aplikasi production dilepaskan dengan approval berasingan, ulang checklist secara terkawal dengan akaun rasmi, kandungan ujian yang diluluskan, dan bersihkan melalui workflow audit. Uji logout/login semula dan browser kedua. Buka operasi hanya selepas semua PASS direkodkan. Jangan tandakan backend aktif sebelum migration, role, Auth, Storage, portal dan ujian sebenar berjaya.

## Gate 8 — rollback / recovery

1. Hentikan penulisan aplikasi dan lindungi backup.
2. Utamakan restore snapshot/PITR yang telah diluluskan atau migration forward-fix jika ada data editorial sebenar.
3. `0004_rollback_empty_baseline.sql` hanya untuk keadaan empty/default: tiada artikel/reviews/media, site-content tepat nilai awal, bucket kosong, timestamp bucket dan OID policy sepadan manifest, serta nama/target/permissive mode/operasi/roles/USING/WITH CHECK empat policies tepat. Ia menolak state lain. Selepas acceptance tests, rollback sewajarnya ditolak kerana review/content test pernah ditulis; gunakan staging disposable/reset.
4. Rollback memadam row editorial role, objek milik baseline, manifest, views/functions/tables dan bucket yang dibuat baseline sahaja. Ia **tidak** memadam `auth.users`. Ia tidak boleh memadam bucket prasedia kerana migration menolak bucket itu dan rollback mengikat pemilikan melalui manifest.
5. Jika preflight rollback gagal, jangan ubah data supaya skrip “lulus”. Kekalkan snapshot, rujuk reviewer DBA dan pilih forward repair.

## Keputusan release

**BLOCKED** sehingga staging Supabase sebenar + hostname staging tersedia, semakan `rls_auto_enable()` dan Advisor ditutup, backup/recovery diluluskan, migrasi dipasang melalui change approval, satu akaun rasmi sahaja diprovision secara manual, dan seluruh ujian acceptance sebenar lulus. Ketiadaan staging tidak memberi izin menggunakan production sebagai sandbox.
