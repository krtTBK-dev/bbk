# BBK Editorial — runbook keputusan dan aktivasi produksi

**Untuk operator/CTO sahaja.** Ini ialah urutan operasi untuk projek Supabase `mplzoqudbzrevhehghbc`. Tiada arahan di dalamnya telah dilaksanakan oleh penyedia runbook. Ia tidak menganggap staging mesti diwujudkan: CTO boleh memilih aktivasi terus di produksi jika risiko diterima, keadaan awal disahkan semula, backup boleh dipulihkan, semua hash sepadan dan setiap gate di bawah lulus. PGlite tidak menggantikan backup atau bukti operasi produksi.

## 0. Keadaan sebenar dan keputusan go/no-go

Snapshot baca sahaja terkini yang direkodkan pada 2026-12-05: projek `mplzoqudbzrevhehghbc` aktif/sihat; migration list kosong; schema `public` tiada relasi aplikasi; `auth.users` kosong; bucket Storage BBK tiada; signup disabled; email provider enabled; auto-confirm disabled; Site URL `http://localhost:3000`; redirect allow-list kosong; minimum password 6. Audit SQL baca sahaja mendapati `public.rls_auto_enable()` masih terikat pada event trigger `ensure_rls`. Perkara ini ialah **snapshot**, bukan jaminan keadaan pada hari aktivasi.

Domain produksi yang dikenal pasti oleh aplikasi ialah `bbk.krtbukitkepayang.workers.dev` (skrip penerimaan menolak hostname ini sebagai produksi). Operator Cloudflare mesti mengesahkan hostname kanonik dan deployment yang sedang melayaninya sebelum memasukkan URL Auth; jangan andaikan alias/custom domain lain.

**GO** hanya jika CTO menerima aktivasi langsung tanpa staging, named operator dan maintenance window direkod, backup + pemulihan benar-benar tersedia, hash SQL tepat, semua preflight menunjukkan baseline fresh yang dijangka, finding RLS difahami/ditutup, dan akaun/editorial release diluluskan. **NO-GO** jika keadaan drift, bucket `newsroom-media` atau objek bernama sama wujud, migration/objek editorial sedia ada, function/event trigger tak sepadan, backup tiada/tidak boleh dipulihkan, hash salah, atau Security Advisor menunjukkan finding baharu/tidak difahami. Jangan cuba “sesuaikan” baseline pada data sedia ada.

## Artefak dan hash yang mesti disemak semula pada hari perubahan

Semua laluan relatif kepada root repo dan byte tepat mesti disalin ke change record yang dilindungi:

- Migration editorial: `supabase/candidates/0004_editorial_baseline_hardened.sql` — SHA-256 `1de446aceadf9bc63c9109977298db28e1fad0fb8850498daa6bf41c4ca25dc4` (current checkout; candidate only, not approved).
- Rollback schema empty-baseline sahaja: `supabase/candidates/0004_rollback_empty_baseline.sql` — SHA-256 `3129c41b7196162b98d445963093539900e09c5c6e56abbc19469175f0867317` (current checkout; schema-only empty-baseline rollback, not approved).
- Remediation `rls_auto_enable`: `supabase/candidates/rls_auto_enable_fail_closed.sql` — SHA-256 `63243cbcf2cda933ea08800d3e2a14a6d8d73472a6008d17fbafec095a25f493` (current checkout; includes audited function-body and normalized ACL preconditions). Remediation belum dijalankan.

Kira semula menggunakan `sha256sum` pada checkout/tag release yang diluluskan. Jika hash berbeza satu aksara, hentikan dan minta semakan baharu. Candidate migration **tidak** berada dalam `supabase/migrations`; jangan `db push` candidate yang tidak diluluskan atau salin candidate lain.

## 1. Freeze, backup dan rekod keadaan sebelum perubahan

1. CTO menamakan operator DB, operator Auth/Cloudflare, reviewer, tarikh/UTC window, had masa, saluran eskalasi, dan menyatakan keputusan eksplisit sama ada menerima aktivasi terus ke production tanpa staging.
2. Bekukan semua editorial writes dan perubahan Auth/Cloudflare semasa window. Simpan hash/byte tepat tiga fail di atas, versi app yang akan digunakan, project ref, tarikh, operator, dan output setiap langkah dalam change record—bukan di Git/chat.
3. **Bukti pemulihan database (bukan Storage):** di Dashboard project `mplzoqudbzrevhehghbc`, buka `Database → Backups` (dan `Point in Time Recovery` jika dipaparkan). Simpan dalam change record yang dilindungi: project ref; plan/feature availability; backup type; timestamp/UTC timezone dan ID bagi snapshot terkini yang mendahului perubahan; retention/earliest/latest restorable time; status/job result; restore target/region; siapa yang berhak menjalankan restore; serta bukti UI bahawa restore action/restore point tersedia. Sahkan dengan operator bahawa prosedur, downtime, DNS/app cutover dan kesan restore telah difahami. Jika restore target boleh disediakan tanpa menyentuh produksi, laksanakan rehearsal restore berasingan dan rekod hasilnya; jangan buat ujian restore yang menimpa DB produksi. Jika Dashboard tiada restore option yang boleh digunakan, jangan GO. **Status setakat review ini: tiada bukti Dashboard/snapshot ID atau restore rehearsal diterima; capability dan masa snapshot belum disahkan.** Connector baca sahaja tidak menyediakan pemeriksaan backup/PITR.
4. **Bukti pemulihan Storage (asing daripada DB):** melalui Dashboard Storage, inventori semua bucket/object dan metadata; eksport/muat turun bytes objek yang perlu dipulihkan ke lokasi diluluskan di luar project, kekalkan path/bucket dan metadata ACL/content-type, kira checksum manifest dan sahkan fail boleh dibaca serta siapa boleh memulihkannya. Rekod tarikh/UTC, jumlah objek/bytes, destination/retention, checksum dan hasil semakan. Snapshot DB/PITR boleh memulihkan metadata rekod tetapi tidak boleh dianggap sebagai backup bytes object-storage. Jika belum ada eksport bytes yang boleh disahkan, nyatakan secara jelas sebagai gap dan jangan GO untuk kandungan/media sedia ada.
5. Catat Auth settings dan jumlah/identiti akaun melalui Dashboard tanpa menyimpan password, token, invite/recovery URL, atau secrets. Snapshot DB dan SQL/Git exports hanya bukti tambahan, bukan pengganti restore path.
6. Sebelum perubahan, jalankan SELECT berikut melalui SQL Editor read-only dan simpan hasilnya dalam change record. Query ini merekod state, bukan backup.

```sql
SELECT pg_catalog.current_timestamp AS captured_at,
       pg_catalog.current_database() AS database_name,
       current_user AS operator_db_role,
       pg_catalog.version() AS postgres_version;

SELECT n.nspname AS schema_name, c.relname AS relation_name, c.relkind
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r','p','v','m','S','f')
ORDER BY c.relname;

SELECT count(*) AS auth_user_count FROM auth.users;
SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
FROM storage.buckets ORDER BY id;
SELECT bucket_id, count(*) AS object_count
FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id;

SELECT e.evtname, e.evtevent, e.evtowner::regrole AS owner,
       e.evtenabled, e.evttags, e.evtfoid::regprocedure AS function
FROM pg_catalog.pg_event_trigger AS e
WHERE e.evtname = 'ensure_rls';

SELECT p.oid::regprocedure AS signature, r.rolname AS owner,
       p.prosecdef, p.proconfig, p.proacl,
       pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute,
       pg_catalog.pg_get_functiondef(p.oid) AS definition
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
JOIN pg_catalog.pg_roles AS r ON r.oid = p.proowner
WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable';
```

**Jangkaan sebelum migration**: project/ref tepat; migration list tiada migration 0004/legacy 0001–0003; tiada relasi aplikasi `public`; tiada `auth.users` kecuali jika CTO mengesahkan secara berasingan; tiada bucket `newsroom-media` dan tiada objek dalam bucket itu; `ensure_rls` masih enabled dan menunjuk satu overload `public.rls_auto_enable()` dengan owner `postgres`, `SECURITY DEFINER`, `search_path=pg_catalog`. Jika apa-apa berbeza, hentikan. `pg_catalog.version()` bukan pengganti project-ref check dalam Dashboard.

## 2. Remediasi event trigger dan ACL fungsi — satu perubahan terkawal

Fungsi masih diperlukan oleh event trigger. Jangan `DROP FUNCTION`, jangan `DROP EVENT TRIGGER`, dan jangan beri semula EXECUTE kepada API roles. Candidate berikut membuat kegagalan `ALTER TABLE`/pengesahan RLS **menggagalkan DDL penciptaan jadual** (tiada `WHEN OTHERS` yang menelan ralat), kemudian membuang EXECUTE daripada `PUBLIC`, `anon`, `authenticated`, `service_role`. Owner `postgres` dan `ensure_rls` dikekalkan. Ini mencadangkan behavior yang lebih ketat daripada fungsi semasa; sebab itu semakan kesan dan approval CTO diperlukan.

### 2a. Ujian sebelum window (lokal sahaja)

Pada checkout dengan dependencies tersedia, jalankan `npm run test:migration`. Ujian membaca fail candidate remediation sebenar, memasang fungsi/event trigger tiruan dalam PGlite, mengesahkan DDL public berjaya + RLS enabled, kemudian memasukkan fault injection lokal yang sengaja melempar exception untuk satu nama probe dan membuktikan DDL itu abort / jadual tiada. Fault injection **bukan** code produksi; ia membuktikan error tidak ditelan. Rekodkan bahawa ini simulasi lokal, bukan ujian Supabase.

### 2b. Pelaksanaan produksi selepas approval sahaja

Buka `supabase/candidates/rls_auto_enable_fail_closed.sql` yang hash-nya telah diluluskan dalam Supabase SQL Editor pada ref yang disahkan. Jalankan fail **sebagai satu transaksi lengkap**. SQL mengandungi preflight yang menolak jika role, overload, function-body MD5, normalized ACL, owner, security metadata atau event trigger telah berubah; `CREATE OR REPLACE`, ACL revocation dan postcondition semuanya rollback bersama jika mana-mana guard gagal. Jangan pecah kepada beberapa statement/transaksi.

Kejayaan yang dijangka: transaksi commit tanpa error. Selepas commit, jalankan query verifikasi:

```sql
SELECT p.oid::regprocedure AS signature, r.rolname AS owner,
       p.prosecdef, p.proconfig,
       pg_catalog.has_function_privilege('postgres', p.oid, 'EXECUTE') AS postgres_execute,
       pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
JOIN pg_catalog.pg_roles AS r ON r.oid = p.proowner
WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable';

SELECT e.evtname, e.evtevent, e.evtowner::regrole AS owner,
       e.evtenabled, e.evttags, e.evtfoid::regprocedure AS function
FROM pg_catalog.pg_event_trigger AS e
WHERE e.evtname = 'ensure_rls';
```

Jangkaan: satu overload; owner `postgres`; `prosecdef=true`; `proconfig` menetapkan `search_path=pg_catalog`; EXECUTE `postgres=true`, `anon=false`, `authenticated=false`, `service_role=false`; `ensure_rls` masih enabled (`O`), owner `postgres`, tags `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`, target fungsi yang sama. Jika tidak sepadan, hentikan sebelum migration dan gunakan restore/forward repair yang diluluskan; jangan cuba GRANT sementara.

## 3. Refresh dan sahkan Security Advisor

Selepas transaksi ACL berjaya, buka Security Advisor projek yang sama dan refresh/run semula pemeriksaan. Rekod masa, nama finding, severity dan screenshot/export yang tidak mengandungi secrets.

Jangkaan: finding `anon_security_definer_function_executable` dan `authenticated_security_definer_function_executable` untuk `public.rls_auto_enable()` tiada. Jika masih muncul, jangan abaikan dan jangan teruskan migration: baca detail finding, semak grants efektif/role inheritance, serta periksa sama ada finding merujuk fungsi lain/overload. Jika muncul finding lain yang belum difahami, no-go sehingga CTO menerima risiko atau ia dibaiki. Status Advisor mesti disahkan dalam UI; query ACL sahaja bukan bukti finding sudah tutup.

## 4. Preflight migration 0004 (read-only)

Sahkan migration list menggunakan Supabase CLI/Dashboard pada project ref yang sama. Jangan bergantung kepada table migration history jika nama schema/platform berbeza. Kemudian jalankan query ini:

```sql
-- Semua relasi public yang akan bertindih atau menunjukkan state bukan fresh.
SELECT n.nspname AS schema_name, c.relname AS relation_name, c.relkind
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r','p','v','m','S','f')
ORDER BY c.relname;

-- Nama objek yang migration/rollback khususnya jangkakan.
SELECT x.object_name, pg_catalog.to_regclass('public.' || x.object_name) AS existing_object
FROM (VALUES
 ('editorial_roles'), ('editorial_categories'), ('editorial_articles'), ('editorial_media'),
 ('editorial_reviews'), ('editorial_site_content'), ('editorial_install_manifest'),
 ('public_editorial_articles'), ('public_editorial_categories'), ('public_site_content')
) AS x(object_name)
ORDER BY x.object_name;

SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
FROM storage.buckets WHERE id = 'newsroom-media';
SELECT count(*) AS newsroom_object_count
FROM storage.objects WHERE bucket_id = 'newsroom-media';
SELECT count(*) AS auth_user_count FROM auth.users;
```

Jangkaan: semua relasi public kosong; semua `existing_object` NULL; bucket query tiada baris; `newsroom_object_count=0`; Auth user count sama dengan keadaan yang sudah direkod dan diluluskan (snapshot semasa kosong). Migration list kosong dan tiada chain legacy 0001/0002. Semak sekali lagi hash migration daripada release artifact. Jangan teruskan kalau bucket telah wujud walaupun konfigurasi sepadan—candidate menolak adoption.

## 5. Pasang migration editorial

Selepas Gate 1–4 diluluskan, buka fail migration hash-tepat `supabase/candidates/0004_editorial_baseline_hardened.sql` dalam SQL Editor projek `mplzoqudbzrevhehghbc` yang ref-nya sudah disahkan. Jalankan **keseluruhan fail tepat sekali sebagai transaksi**; jangan salin bahagian tertentu, jangan ubah SQL, dan jangan gunakan `db push` pada fail candidate ini. Fail itu sendiri mengandungi `BEGIN/COMMIT`; jika mana-mana statement gagal, transaksi mesti rollback. Simpan output penuh dan masa commit.

Jika execution error/connection terputus, jangan ulang buta: periksa migration history dan objek dengan Gate 4/postflight dahulu. Transaksi yang abort sepatutnya meninggalkan tiada objek migration; jika commit telah berlaku, elakkan rerun dan jangan jalankan rollback sebelum menilai data.

### Pengesahan schema/Storage selepas commit

```sql
SELECT x.object_name, pg_catalog.to_regclass('public.' || x.object_name) AS installed_object
FROM (VALUES
 ('editorial_roles'), ('editorial_categories'), ('editorial_articles'), ('editorial_media'),
 ('editorial_reviews'), ('editorial_site_content'), ('editorial_install_manifest'),
 ('public_editorial_articles'), ('public_editorial_categories'), ('public_site_content')
) AS x(object_name)
ORDER BY x.object_name;

SELECT c.relname, c.relrowsecurity
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('editorial_roles','editorial_categories','editorial_articles','editorial_media',
                    'editorial_reviews','editorial_site_content','editorial_install_manifest')
ORDER BY c.relname;

SELECT policyname, schemaname, tablename, permissive, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'editorial_roles','editorial_categories','editorial_articles','editorial_media',
    'editorial_reviews','editorial_site_content','editorial_install_manifest'
  )
ORDER BY tablename, policyname;

SELECT expected.signature, p.oid::regprocedure AS installed_function,
       owner_role.rolname AS owner, p.prosecdef, p.proconfig,
       pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute
FROM (VALUES
  ('public.is_bbk_chief_editor()'),
  ('public.save_editorial_category(jsonb)'),
  ('public.deactivate_editorial_category(text)'),
  ('public.save_editorial_change(jsonb,jsonb)'),
  ('public.delete_editorial_article(text,text)'),
  ('public.save_editorial_site_content(jsonb)')
) AS expected(signature)
LEFT JOIN pg_catalog.pg_proc AS p ON p.oid = pg_catalog.to_regprocedure(expected.signature)
LEFT JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid = p.proowner
ORDER BY expected.signature;

SELECT policyname, schemaname, tablename, permissive, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
  AND policyname LIKE 'newsroom_media_%'
ORDER BY policyname;

SELECT m.id, m.storage_bucket_created_at, m.storage_policy_oids,
       b.created_at AS bucket_created_at, b.name, b.public,
       b.file_size_limit, b.allowed_mime_types,
       ARRAY(
         SELECT p.oid FROM pg_catalog.pg_policy AS p
         WHERE p.polrelid = 'storage.objects'::regclass
           AND p.polname::text = ANY (ARRAY[
             'newsroom_media_public_read','newsroom_media_chief_editor_insert',
             'newsroom_media_chief_editor_update','newsroom_media_chief_editor_delete'
           ]) ORDER BY p.polname
       ) AS current_policy_oids
FROM public.editorial_install_manifest AS m
JOIN storage.buckets AS b ON b.id = 'newsroom-media'
WHERE m.id = '0004_editorial_baseline_hardened';
```

Jangkaan: kesemua 10 nama relasi wujud (7 jadual dan 3 view); ketujuh-tujuh jadual mempunyai `relrowsecurity=true`; tepat 6 policy `public` yang disenaraikan dan **5 policy Storage** (empat polisi editor dan satu polisi senarai metadata backup) dengan definition/roles yang disemak dalam migration; manifest mempunyai satu row; `storage_policy_oids` sama dengan `current_policy_oids`; bucket public `true`, limit `10485760`, MIME `image/jpeg,image/png,image/webp,image/gif`. Keenam-enam fungsi RPC/helper wujud, owner `postgres`, `SECURITY DEFINER`, `search_path=pg_catalog`; `anon` dan `service_role` tiada EXECUTE, dan `authenticated` hanya EXECUTE fungsi yang memang diberi grant oleh migration. `ensure_rls` kekal enabled dan menunjuk `public.rls_auto_enable()` selepas remediation. Jika tak tepat: freeze writes dan pilih diagnosis/forward repair, jangan grant policy tambahan secara spontan.

## 6. Provision satu akaun Ketua Editor sahaja

1. Di Supabase Auth → Users, cari `krtbukitkepayang@gmail.com`. Jika sudah wujud, **jangan invite duplicate**: operator sahkan identiti melalui proses organisasi dan status e-mel, kemudian teruskan role grant hanya selepas approval. Jika belum wujud, pastikan signup kekal disabled, email provider enabled dan auto-confirm disabled; gunakan Dashboard **Invite user** untuk alamat tepat itu sahaja. Jangan cipta akaun melalui SQL atau buka signup. Penerima menyelesaikan invite/password sendiri. Minimum password dalam app ialah 12 aksara; jangan rekod password/recovery link.
2. Selepas invite diterima, jalankan query pengesahan di bawah. Ia tidak mengeluarkan password/token.

```sql
SELECT id, email, email_confirmed_at, created_at, last_sign_in_at
FROM auth.users
WHERE pg_catalog.lower(pg_catalog.btrim(email)) = 'krtbukitkepayang@gmail.com';
SELECT count(*) AS editorial_role_rows FROM public.editorial_roles;
```

Perlu satu user sahaja, email confirmed, dan role rows kosong sebelum grant. Jika ada user lain atau role sedia ada yang tidak dijangka, stop untuk keputusan CTO.

3. Selepas migration lulus dan e-mel rasmi disahkan, berikan tepat satu role. SQL guarded ini fail jika akaun belum verified, duplicate, atau role sudah ada:

```sql
BEGIN;
DO $grant_chief_editor$
DECLARE
  v_user_id uuid;
BEGIN
  IF (SELECT count(*) FROM public.editorial_roles) <> 0 THEN
    RAISE EXCEPTION 'Editorial role row already exists; stop and inspect';
  END IF;
  SELECT u.id INTO STRICT v_user_id
  FROM auth.users AS u
  WHERE pg_catalog.lower(pg_catalog.btrim(u.email)) = 'krtbukitkepayang@gmail.com'
    AND u.email_confirmed_at IS NOT NULL;
  IF (SELECT count(*) FROM auth.users AS u
      WHERE pg_catalog.lower(pg_catalog.btrim(u.email)) = 'krtbukitkepayang@gmail.com'
        AND u.email_confirmed_at IS NOT NULL) <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one verified official user';
  END IF;
  INSERT INTO public.editorial_roles(user_id, role)
  VALUES (v_user_id, 'chief_editor');
END;
$grant_chief_editor$;
COMMIT;

SELECT r.user_id, u.email, u.email_confirmed_at, r.role, r.granted_at
FROM public.editorial_roles AS r
JOIN auth.users AS u ON u.id = r.user_id;
```

Jangkaan satu row sahaja, e-mel rasmi tepat dan `role='chief_editor'`. Jangan masukkan atau simpan data akaun lain.

## 7. Auth URL, redirect dan Worker environment

Konfigurasi dibuat oleh operator dengan kebenaran Cloudflare/Auth—bukan melalui SQL:

1. Sahkan di Cloudflare bahawa hostname kanonik yang benar-benar melayan BBK ialah `bbk.krtbukitkepayang.workers.dev` atau rekod alias production yang diluluskan. Runbook ini tidak menganggap DNS/Worker aktif telah disahkan. Gunakan satu hostname sahaja, HTTPS, tiada trailing slash untuk site origin.
2. Supabase Dashboard → Authentication → URL Configuration:
   - Site URL: `https://<HOSTNAME-KANONIKAL>`.
   - Redirect URL allow-list: tambah hanya `https://<HOSTNAME-KANONIKAL>/auth/callback` dan `https://<HOSTNAME-KANONIKAL>/auth/callback?next=/reset-password`.
   - Tiada wildcard, localhost, hostname preview atau domain yang tidak dimiliki. Code `app/auth/actions.ts` menggunakan callback ini untuk pemulihan password dan `NEXT_PUBLIC_SITE_URL`.
3. Pada Cloudflare Worker env/release yang akan diluluskan, tetapkan nilai runtime/build yang sepadan: `NEXT_PUBLIC_SITE_URL=https://<HOSTNAME-KANONIKAL>`, `NEXT_PUBLIC_SUPABASE_URL=https://mplzoqudbzrevhehghbc.supabase.co`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon/publishable project key>`, `SUPABASE_MEDIA_BUCKET=newsroom-media`. Nama key mengikuti `lib/supabase/server.ts` dan `.env.example`. **Jangan** letak service-role key di browser/Worker app; code ini tidak menggunakannya. Semak bahawa build/release menerima env baru sebelum ujian. Deploy Cloudflare ialah perubahan berasingan yang memerlukan approval eksplisit dan berada di luar tindakan pakej ini.
4. Di Auth URL Configuration, sahkan nilai tersimpan; kemudian uji callback sebenar pada hostname HTTPS kanonik. Jangan letak token, anon key rahsia (jika key lama), invite/recovery URL atau password dalam Git/log.

## 8. Ujian operasi sebenar dan kriteria lulus

Gunakan hanya akaun Ketua Editor rasmi dan kandungan/media ujian yang CTO benarkan. Catat masa, hostname, build ID, langkah dan hasil; bukti tidak boleh mengandungi token atau data peribadi tak perlu.

1. **Login**: buka `https://<HOSTNAME-KANONIKAL>/login`, login dengan akaun rasmi. Jangkaan redirect `/admin`, session sah dan tiada akses editor untuk anonymous.
2. **Simpan artikel**: cipta draft dengan judul/kandungan ujian yang jelas dilabel; simpan, refresh, sahkan semua medan kekal.
3. **Terbit**: terbit artikel ujian; sahkan ia muncul di halaman awam hanya selepas publish dan content public tidak membocorkan fields dalaman.
4. **Tarik balik penerbitan**: gunakan tindakan UI unpublish/ubah kembali ke draft; sahkan artikel hilang daripada public list/API tetapi kekal boleh dilihat oleh editor sebagai draft. Jangan delete kandungan sebenar.
5. **Media**: upload satu imej ujian JPEG/PNG/WebP/GIF <=10 MiB; sahkan metadata/preview dan URL awam boleh dibaca; sahkan anon tidak boleh upload/update/delete. Padam hanya media ujian melalui UI dan sahkan objek tiada.
6. **Logout**: log keluar; buka semula `/admin` atau API editorial tanpa session. Jangkaan ditolak/redirect login.
7. **Login semula**: login semula, sahkan artikel draft ujian masih ada, capability editor berfungsi, dan tiada session lama yang bocor selepas logout.
8. Jika mana-mana langkah gagal, hentikan penerbitan awam, jangan jemput akaun tambahan, simpan diagnostik redacted dan pilih forward repair. Jangan jalankan rollback empty-baseline selepas kandungan/media ujian diwujudkan tanpa membersihkannya melalui workflow aplikasi dan menyemak semula state.

## 9. Rollback schema berbanding pemulihan data

Ini dua tindakan berbeza:

**A. Rollback schema empty-baseline** — hanya jika baseline baru dipasang, belum ada kandungan editorial, reviews, media rows atau object Storage, site-content masih nilai awal, role state dijangka, dan rollback preflight menerima bucket timestamp + manifest OID polisi + definition penuh empat polisi. Gunakan hanya fail tepat `supabase/candidates/0004_rollback_empty_baseline.sql` selepas approval khusus. Fail itu transaksional, fail-closed, drop objek/bucket baseline, dan **tidak** memadam `auth.users`. Ia bukan alat undo kandungan atau Auth configuration. Jika preflight menolak, jangan edit guard/data agar lepas.

**B. Selepas kandungan sebenar diwujudkan** — jangan jalankan rollback schema empty-baseline. Utamakan migration forward-fix/release aplikasi yang mengekalkan data. Jika perlu restore, CTO/DBA pilih PITR atau backup yang sesuai dengan masa insiden dan memahami bahawa restore DB boleh membuang transaksi selepas titik restore (artikel, role rows, migration metadata dan kemungkinan data Auth DB). Pulihkan objek Storage bytes daripada backup object-storage secara berasingan; DB restore sahaja tidak menjamin fail media kembali. Rekonsiliasi Auth settings/akun dan hostname Cloudflare berasingan; jangan rollback/delete akaun melalui SQL. Simpan salinan kandungan/media yang berjaya dieksport sebelum restore jika polisi membenarkan.

Jika migration gagal sebelum commit, ia sepatutnya atomic: jangan jalankan rollback; sahkan tiada objek/rekod migration tertinggal. Jika commit selesai tetapi belum ada data, pilih sama ada forward repair atau rollback schema berdasarkan approval dan guard. Jika kandungan sebenar sudah wujud, laluan ialah forward repair atau restore terancang—bukan down migration.

## 10. Rekod keputusan dan penutupan window

Sebelum buka operasi, CTO/operator menandatangani satu ringkasan: ref projek; hash tiga fail; backup/snapshot ID dan bukti restore path; masa/hasil ACL remediation; dua finding Advisor; hasil preflight; output migration/postflight; ID (bukan rahsia) akaun rasmi dan role; hostname + env/build ID; setiap ujian operasi PASS/FAIL; kandungan/media ujian dibersihkan atau dikekalkan dengan sebab; keputusan GO/NO-GO. Kembalikan write access hanya selepas keputusan GO. Runbook ini tidak memberi kebenaran automatik untuk perubahan produksi.


## Addendum — production fresh-state and RLS trigger revalidation (2026-12-11)

**Fresh read-only capture:** 2026-12-10 19:52:14 UTC, project ref `mplzoqudbzrevhehghbc`, PostgreSQL 17.12, query role `postgres`. The live project control-plane status was `ACTIVE_HEALTHY`.

The production preflight was repeated against the live database. Results:

| Check | Live result |
|---|---|
| Applied Supabase migrations | 0 |
| Relations in schema `public` (tables, views, materialized views, sequences and foreign tables) | 0 |
| `auth.users` | 0 rows |
| Storage buckets | 0 |
| Storage objects by bucket | 0 |
| Policies on `storage.objects` | 0 |
| RLS on `storage.objects` | enabled |
| Required Storage API table privileges | all preflight checks true |
| `ensure_rls` event trigger | present, enabled (`O`), owner `postgres`, tags `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO` |
| `public.rls_auto_enable()` overloads | exactly one |
| Function owner / security / search path | `postgres` / `SECURITY DEFINER` / `search_path=pg_catalog` |
| Effective EXECUTE for `anon`, `authenticated`, `service_role` | all false |
| Function ACL | `{postgres=X/postgres}` |
| Function body `md5(prosrc)` | `23eb07c247315e6487a266866af55de5` |
| Function definition `md5(pg_get_functiondef(...))` | `d74ed8d27816da542608912baf9cde29` |

The current live function source was inspected and is the strict fail-closed implementation: it uses `INTO STRICT` for catalog identity and RLS verification, enables RLS on newly created `public` tables, and has no catch-all handler that swallows exceptions. The event trigger still points to this function and remains enabled. A fresh production Supabase issue scan returned no findings; Auth Dashboard configuration was not available from this database scan and remains a separate operator check.

### Important correction to the earlier remediation instruction

The candidate `candidates/rls_auto_enable_fail_closed.sql` is a **pre-remediation guarded transaction**. Its preflight requires the old function-body MD5 `c44fb229ea8a6b0afd04a0a33261c16c` and the former EXECUTE ACL entries for `PUBLIC`, `anon`, `authenticated`, and `service_role`. The current live database instead reports `md5(prosrc)=23eb07c247315e6487a266866af55de5` and `{postgres=X/postgres}`, with all three API-role EXECUTE checks false.

Therefore the candidate's preconditions no longer describe production. **Do not run this candidate against the current project**: it is expected to fail closed, and changing its MD5/ACL guards to force execution would be unsafe. The read-only metadata already matches its intended post-remediation security state; retain the current function and event trigger. Any future function change requires a new source review, exact live-body comparison, independent SQL review and CTO approval.

### Release decision after this capture

The fresh-schema baseline preconditions are currently satisfied for the database, Auth-user count and Storage inventory. This does **not** authorize the baseline migration. Production remains **NO-GO** until all of the following are evidenced in the protected change record:

1. a usable database backup/restore point or independently tested restore rehearsal, with operator, timestamp, retention and restore target;
2. Storage-byte export/checksum/restore evidence (the current inventory is empty, but this must be rechecked during the actual change window);
3. re-computed hashes of the exact approved baseline and any additional SQL, with independent reviewer and CTO approval;
4. current Auth Dashboard verification (signup, email provider, auto-confirm, redirect allow-list, Site URL and leaked-password protection);
5. a reviewed execution plan and maintenance window, followed by postflight checks and application acceptance.

No production schema migration, SQL DDL/DML, Auth configuration, Storage modification or Cloudflare deployment was performed as part of this read-only capture.


## Addendum — production backup prerequisites rechecked (2026-12-11)

The latest default-branch workflow directory contains only the public production Worker deploy workflow and `editorial-staging.yml`; it does not contain `bbk-supabase-backup-restore.yml`. The backup workflow and its two required shell/SQL files are present only in `bbk-mvp-staging`. Its job checks that the selected ref is `main` and checks out `main`, so the workflow cannot work merely by selecting the staging branch.

The backup rehearsal design also has a documented compatibility defect: Supabase CLI v3.5.0 invokes dump tools with `--role postgres`, while its intended `bbk_backup_reader` preflight forbids postgres role membership and insists the current user stays strictly read-only. This is a fail-closed design finding, not a reason to grant postgres membership or bypass the guard.

Do not dispatch, promote or provision this workflow until a revised export approach is proven with a strict least-privilege credential and the necessary scripts are available on the protected default branch. Production backup/restore evidence remains **NOT VERIFIED**; SQL activation remains **NO-GO**.


## Reconciled production release pair — 11 December 2026

The latest verified staging portal is the source of application code for the current production candidate. The production database remains a separate clean target; **do not copy staging rows or staging Auth identities** into production.

The production schema is now split into two ordered, reviewed SQL files:

1. `supabase/production/0001_bbk_editorial_production_baseline.sql` — core editorial schema, public projections, RBAC/onboarding, inbox/complaints, outbox and initial homepage layout.
2. `supabase/production/0002_bbk_current_portal_modules.sql` — assignments, public analytics intake, private draft/published brand identity, published homepage layout, community calendar, newsroom grants/policies, journalist assignment status RPC and supporting FK indexes.

Apply them in that order, as complete transactions, only after the fresh-state checks, independent review, backup/restore proof and formal release approval. Do not use the older `supabase/candidates/0004_editorial_baseline_hardened.sql` or stale `rls_auto_enable_fail_closed.sql` remediation instructions to replace this pair. The current production `rls_auto_enable()` fingerprint and ACL are already in the post-remediation state documented above.

The Storage readiness function in the baseline requires **exactly five** reviewed Dashboard policies (four editor CRUD policies plus the backup-list policy). The SQL files deliberately do not create or alter policies on the platform-owned `storage.objects` table. Install the exact definitions in `supabase/production/0001_storage_policies_dashboard.sql` through the Supabase Dashboard after database schema activation, then verify `bbk_storage_policy_ready() = true`.

The production deploy is a separate manually dispatched GitHub workflow from `main`, after the release candidate has been independently reviewed and merged. It installs the full editorial Worker and verifies schema/API/public-reader behavior; it does not apply the SQL pair. The public snapshot importer is a later, separate workflow after the official Chief Editor invitation has been accepted. A zero-article state is valid immediately after schema activation; the reviewed content snapshot is optional until imported.

**Current GO/NO-GO remains NO-GO:** no production-origin backup/restore proof exists, the previously prepared backup workflow has a documented `pg_dump --role postgres` / least-privilege mismatch, the manual workflow is not yet available on the default branch, Storage policy Dashboard verification is outstanding, and protected production secrets/Auth URL configuration have not been evidenced. Do not bypass these checks to make the Worker appear live. A failed deployment after changing production is not an acceptable substitute for a controlled release.


### Kiraan dasar Storage yang menjadi sumber kebenaran

Baseline production, fail Dashboard `supabase/production/0001_storage_policies_dashboard.sql`, fungsi `bbk_storage_policy_ready()` dan ujian PGlite menetapkan **tepat lima** dasar pada `storage.objects`: empat operasi editor (SELECT/INSERT/UPDATE/DELETE) serta satu dasar SELECT yang hanya membenarkan senarai metadata bagi identiti backup. Frasa lama yang menyebut empat dasar Storage dalam checklist sebelumnya telah dibetulkan. Jangan cipta dasar keenam atau keluarkan dasar senarai backup; readiness mesti memulangkan `true` untuk tepat lima definisi yang disemak.
