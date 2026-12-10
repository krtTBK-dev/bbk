# BBK — runbook pelepasan production

**Status semasa: NO-GO.** Runbook ini ialah urutan release untuk portal editorial semasa. Ia tidak memberi kebenaran automatik untuk mengubah production.

## 1. Sasaran dan sempadan

| Komponen | Production | Staging |
|---|---|---|
| Repository | `krtTBK-dev/bbk` | `krtTBK-dev/bbk` |
| Branch release | `main` selepas PR #4 diluluskan | `integration/bbk-editorial-staging-20261210` |
| Supabase | `mplzoqudbzrevhehghbc` | `xoilwpfffnhzemvftwxs` |
| Cloudflare Worker | `bbk` | `bbk-editorial-staging` |
| Host yang dipin | `bbk.krtbukitkepayang.workers.dev` | `bbk-editorial-staging.krtbukitkepayang.workers.dev` |

Production tidak boleh disentuh melalui workflow staging. Jangan merge PR #4, jalankan production workflow atau apply SQL tanpa change approval dan bukti backup/restore.

## 2. Keadaan sebenar yang telah disahkan

Pemeriksaan read-only pada 10 Disember 2026 terhadap Supabase production `mplzoqudbzrevhehghbc`:

- Project aktif/sihat, PostgreSQL 17.
- Schema `public`: 0 relasi aplikasi. Migration history: 0 rekod.
- `auth.users`: 0 akaun.
- Bucket `newsroom-media`: belum wujud; objek Storage berkaitan: 0.
- `storage.objects`: RLS enabled, tiada policy sedia ada, grants platform standard masih wujud.
- Event trigger `ensure_rls` enabled, owner `postgres`, tags `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`, menunjuk `public.rls_auto_enable()`.
- Fungsi RLS: `SECURITY DEFINER`, owner `postgres`, `search_path=pg_catalog`, strict, EXECUTE hanya untuk `postgres`. Hash `prosrc`: `23eb07c247315e6487a266866af55de5`.
- Hash tersebut tidak sepadan dengan precondition lama `c44fb229ea8a6b0afd04a0a33261c16c`. **Jangan jalankan** `supabase/candidates/rls_auto_enable_fail_closed.sql`.
- Security Advisor API memulangkan `lints: []` pada pemeriksaan; Security Advisor UI masih perlu disahkan.

Semua di atas pemeriksaan baca sahaja. Tiada migration, Auth setting, bucket, role, Worker atau deployment production diubah.

Staging mempunyai 14 artikel awam, 11 kategori, 2 pengumuman, RBAC, workflow editorial dan pengurus visual muka hadapan. PR #3 merekodkan browser + live Supabase acceptance lulus pada integration head `669b4adeb386d94dc06ab0c2dc33f2be2d5d9652` pada 10 Disember 2026, termasuk tiga identiti (Chief Editor, Assistant Editor, Journalist), aliran artikel, media/Storage, RLS dan pemulihan fixture. Ini bukti penerimaan staging untuk integrasi PR #3; ia bukan bukti production dan tidak menggantikan semakan candidate PR #4.

## 3. Candidate aplikasi dan ujian

Candidate branch: `release/bbk-editorial-production-candidate`.

Draft PR: [PR #4 — BBK editorial production candidate](https://github.com/krtTBK-dev/bbk/pull/4).

Artefak utama:
- Schema fresh-install semasa: `supabase/production/0001_bbk_editorial_production_baseline.sql`.
- Lima Storage policies untuk Dashboard: empat polisi editorial (SELECT/INSERT/UPDATE/DELETE) dan satu polisi `bbk_newsroom_media_backup_list` yang hanya membenarkan `object.list` bagi identiti backup dengan claim `app_metadata` yang ditetapkan server. Definisi: `supabase/production/0001_storage_policies_dashboard.sql`.
- Deploy manual: `.github/workflows/bbk-production-deploy.yml`.
- Import snapshot berasingan: `.github/workflows/bbk-production-snapshot-import.yml`.

Schema candidate meliputi RBAC tiga peranan, profil/jemputan/kapasiti/audit/Auth outbox, public projection allowlisted dengan byline, inbox aduan/komunikasi dan susun atur muka hadapan. Ia tidak membawa fixture akaun ujian, recovery RPC atau cleanup staging.

**Ujian yang telah lulus pada candidate run #16:**
- `npm run test:production:migration` — PGlite schema rehearsal: jadual RBAC/projection/aduan/homepage wujud, RLS enabled, byline diproyeksikan, Storage ACL tidak disentuh, readiness RPC berfungsi.
- `npm run test:public-snapshot-import` — guard import dan manifest 14 artikel / 2 pengumuman / 11 kategori.
- `npm run test:editorial:outbox-cron` — scheduler dipin kepada project staging/production dan fail-closed jika host/project/secret tidak sepadan.
- `npm run typecheck` — lulus.

PGlite tidak menjalankan katalog event-trigger PostgreSQL; oleh itu rehearsal native Supabase Local Stack turut diwajibkan. Fixture local menggunakan definisi `public.rls_auto_enable()` dan `ensure_rls` yang disalin tepat daripada production dan mengesahkan hash, owner, `search_path`, ACL serta tag event trigger sebelum baseline dilaksanakan.

**Telah lulus:** browser + live Supabase acceptance staging bagi integrasi PR #3 (rujuk PR #3 dan run `48402223321`). Bukti CI terbaru bagi production ialah run [48511494526](https://github.com/krtTBK-dev/bbk/actions/runs/48511494526), commit `8e66de11045e24d682c46fb7ee2b68de21d7c365`, lulus semua langkah: native Supabase Local Stack melaksanakan baseline dan lima polisi Storage pada Local sahaja; RLS/event-trigger/ACL/projection/Storage readiness disahkan; ujian PostgreSQL 17.12 `pg_dump` → sanitizer default ACL platform → restore Local Stack lulus dengan data sintetik, termasuk ujian penolakan INSERT/SET ROLE, pemulihan ACL/trigger/data, dan future default grants; ujian role PostgreSQL mengesahkan CREATEROLE+BYPASSRLS boleh mencipta child BYPASSRLS tanpa SUPERUSER sementara CREATEROLE sahaja tidak boleh; PGlite, importer 14/2/11, outbox project-pinning dan TypeScript turut lulus. **Ini bukti kod dan fixture local, bukan backup daripada production, bukan restore production-origin, dan bukan kelulusan deployment.** Tiada SQL candidate ini dijalankan pada production.

## 4. Gate wajib sebelum migration

1. Namakan operator DB, operator Auth/Cloudflare, reviewer, change reference, tarikh/UTC window, had masa dan saluran eskalasi.
2. Freeze editorial writes dan perubahan Auth/Cloudflare semasa window.
3. Sediakan backup database yang benar-benar boleh dipulihkan. Rekod project ref, jenis backup/PITR, snapshot ID dan masa UTC, retention/restore window, target restore dan bukti restore rehearsal pada target berasingan. Jangan uji restore dengan menimpa production.
4. Backup bytes Storage secara berasingan. Backup database `supabase-backup-restore` kekal snapshot pra-baseline: ia berhenti jika Auth users, Storage buckets/objects atau large objects tidak kosong. Ia bukan jalan pemulihan selepas portal mengguna Auth atau media. Untuk bucket awam `newsroom-media`, calon laluan media kini terdiri daripada `scripts/ci/backup-bbk-storage-objects.mjs` dan `scripts/ci/restore-bbk-storage-objects.mjs`. Backup menggunakan identiti Auth khusus dengan `app_metadata.bbk_storage_backup=true` dan policy `bbk_newsroom_media_backup_list` yang mengehadkan akses metadata kepada operasi `object.list`; ia tidak menggunakan service-role untuk membaca Storage. Byte media dimuat turun melalui URL awam yang memang sudah tersedia bagi bucket public. Restore menggunakan service-role hanya pada sasaran recovery yang berasingan dan kosong. **Native local verification terkini lulus pada CI run [48591546856](https://github.com/krtTBK-dev/bbk/actions/runs/48591546856) (commit `722204e`):** akaun backup sementara hanya boleh menjalankan `object.list`, tidak boleh upload/delete, tidak boleh menaikkan claim melalui `user_metadata`, dan ujian backup → restore ke Supabase Local mengesahkan SHA-256 bytes yang sama. Skrip juga memeriksa inventory sebelum/selepas salinan, menolak perubahan semasa backup dan mengehadkan satu larian kepada 5 GiB. Workflow manual `.github/workflows/bbk-storage-backup-restore.yml` telah ditambah pada branch operasi tetapi belum di `main`, belum disediakan GitHub Environment, dan belum pernah didispatch terhadap production. **Belum ada backup production, artifact production, decrypt offline atau restore production-origin.** Skrip merakam versi objek semasa sahaja, bukan sejarah versioning. Jangan gunakan S3 access key biasa untuk kerja baca sahaja kerana ia memintas RLS dan memberi kuasa penuh. Jangan anggap database dump/PITR memulihkan bytes object-storage.
5. Sahkan Security Advisor UI, Auth settings, hostname kanonik dan Cloudflare Worker semasa. Jika backup/restore atau mana-mana keadaan tidak sepadan, **NO-GO**.

## 5. Apply schema production

Hanya selepas Gate 4 diluluskan:

1. Sahkan project ref tepat `mplzoqudbzrevhehghbc` dalam Supabase Dashboard.
2. Semak semula hash release artifact untuk `supabase/production/0001_bbk_editorial_production_baseline.sql`. Simpan hash dan byte tepat dalam change record.
3. Jalankan keseluruhan fail itu sekali sebagai satu transaksi melalui SQL Editor. Jangan ubah, pecahkan atau jalankan fail lama berikut:
   - `supabase/candidates/0004_editorial_baseline_hardened.sql` — schema lama, tidak serasi dengan aplikasi semasa.
   - `supabase/candidates/0004_rollback_empty_baseline.sql` — rollback lama, tidak serasi dengan baseline baharu.
   - `supabase/candidates/rls_auto_enable_fail_closed.sql` — precondition hash salah untuk production semasa.
4. Jika sambungan terputus atau error, jangan rerun buta. Semak migration history dan semua objek dahulu.
5. Postflight: manifest `bbk_editorial_production_baseline`, jadual yang dijangka, RLS, kategori 11, site content row dan bucket `newsroom-media` mesti sepadan.

## 6. Storage policies — langkah Dashboard sahaja

SQL migration tidak mengubah owner, ACL atau policies platform-owned `storage.objects`.

Selepas helper `public.is_bbk_editor()` wujud, operator pasang lima policy tepat daripada `supabase/production/0001_storage_policies_dashboard.sql` melalui **Supabase Dashboard → Storage → Policies**. Jangan gunakan `SET ROLE`, jangan impersonate platform owner dan jangan masukkan policy tersebut ke migration biasa. Polisi kelima ialah list-only untuk identiti backup; ia tidak memberi akses upload/update/delete dan tidak mengubah bucket awam.

Identiti backup mesti diwujudkan melalui Supabase Auth Admin API oleh operator berautoriti. Letakkan `bbk_storage_backup=true` pada `app_metadata` sahaja; jangan sekali-kali pada `user_metadata`, jangan tambah row editorial role/profile, dan jangan guna akaun Chief Editor. Simpan e-mel mesin sebagai environment variable dan password sebagai secret pada GitHub Environment khusus. Akaun itu belum diwujudkan atau diaktifkan pada production.

Panggil RPC service-role-only `public.bbk_storage_policy_ready()`. Ia mesti memulangkan `true`. Production deploy workflow mesti mengesahkan kelima-lima policy, role, command dan predicate yang tepat sebelum deploy.

## 7. Auth, secrets dan email

Pemeriksaan Cloudflare baca sahaja mengesahkan subdomain akaun `krtbukitkepayang`; Worker production `bbk` tiada route atau custom domain yang didaftarkan. Host Workers.dev yang sepadan ialah `bbk.krtbukitkepayang.workers.dev` (sasaran workflow release). Tiada custom domain dibuktikan. Sahkan Auth Site URL dan redirect allow-list kepada host ini melalui Dashboard. Signup kekal ditutup; akaun editorial melalui jemputan sahaja.

GitHub Environment `bbk-production` perlu dilindungi dan mengandungi:
- `BBK_PRODUCTION_CLOUDFLARE_API_TOKEN`
- `BBK_PRODUCTION_CLOUDFLARE_ACCOUNT_ID`
- `BBK_PRODUCTION_SUPABASE_ANON_KEY`
- `BBK_PRODUCTION_SUPABASE_SERVICE_ROLE_KEY`
- `BBK_PRODUCTION_EDITORIAL_OUTBOX_SECRET` (minimum 32 aksara)
- `BBK_PRODUCTION_INITIAL_CHIEF_BOOTSTRAP_SECRET` (minimum 32 aksara)
- `BBK_PRODUCTION_GMAIL_APPS_SCRIPT_URL`
- `BBK_PRODUCTION_GMAIL_APPS_SCRIPT_SECRET` (minimum 32 aksara)

Deploy workflow memasang Worker secrets sebelum mengaktifkan build baharu. Worker cron setiap lima minit menggunakan binding self-service dan menolak sebarang Supabase origin/hostname selain production yang dipin.

## 8. Deploy portal dan jemput Ketua Editor

Selepas schema, Storage policies, Auth, secrets dan browser acceptance lulus:

1. Reviewer meluluskan PR #4 dan merge ke `main`.
2. Jalankan `BBK editorial production deploy` secara manual pada `main`. Input confirmation mesti tepat `BBK-PRODUCTION-DEPLOY` dan change reference mesti diisi.
3. Workflow memeriksa schema, grants service-role yang diperlukan, 11 kategori, site content, status artikel (0 atau 14), bucket dan `bbk_storage_policy_ready() = true` sebelum deploy.
4. Workflow build/deploy Worker `bbk`, pasang secrets, buat smoke checks awam dan menghantar jemputan Ketua Editor rasmi melalui outbox. Email dihantar hanya jika provider Gmail Apps Script dikonfigurasi dan outbox mengesahkan delivery.
5. API awam hanya memaparkan snapshot disemak (14 artikel, 2 pengumuman) apabila public projection kosong **dan** kiraan baris sumber `editorial_articles` masih sifar. Kiraan menggunakan service-role server yang diberi SELECT sahaja. Jika kandungan pernah diimport lalu semua artikel ditarik balik/dipadam, fallback tidak menghidupkan semula artikel atau pengumuman lama. Halaman artikel turut mengesahkan status penerbitan di server sebelum menghasilkan HTML.

## 9. Import kandungan selepas Ketua Editor menerima jemputan

1. Ketua Editor rasmi `krtbukitkepayang@gmail.com` menerima jemputan dan menetapkan kata laluan.
2. Simpan kata laluan itu dalam GitHub Environment secret `BBK_PRODUCTION_IMPORT_EDITOR_PASSWORD`; jangan hantar melalui chat atau log.
3. Freeze editorial writes. Pastikan backup/restore proof, CTO approval dan change reference direkod.
4. Jalankan workflow `BBK production public snapshot import` secara manual pada `main`. Semua input confirmation mesti tepat. Workflow dry-run dahulu, kemudian import 14 artikel dan 2 pengumuman melalui sesi Auth Ketua Editor, dan dry-run sekali lagi untuk mengesahkan idempotency.
5. Sahkan 14 artikel, 11 kategori, 2 pengumuman, byline dan tiada artikel ujian E2E. Fallback statik hanya digunakan jika public projection database kosong.

## 10. Smoke test dan penerimaan operasi

- Halaman utama, arkib, galeri, polisi editorial, aduan, login dan halaman artikel boleh dibuka tanpa login.
- API awam memulangkan 14 artikel, kategori dan site content; artikel detail memaparkan tajuk, isi dan byline.
- Ketua Editor boleh log masuk, mengurus muka hadapan, mencipta draf, submit, approve, publish dan retract.
- Jemputan email, media upload/replace, complaint workflow, RBAC dan outbox diuji dengan akaun sebenar yang dibenarkan.
- Semak Cloudflare Worker errors, Supabase logs, RLS/Storage policies dan Security Advisor selepas smoke test.

## 11. Rollback dan pemulihan

**Tiada down-migration yang diluluskan untuk baseline baharu ini.** Jangan gunakan `0004_rollback_empty_baseline.sql` atau drop schema secara manual.

- Jika migration gagal sebelum commit: sahkan transaksi abort dan tiada objek/rekod migration tertinggal; jangan jalankan rollback.
- Jika commit berjaya tetapi portal belum menerima data: hentikan deploy dan gunakan forward repair atau restore daripada backup yang telah diuji mengikut keputusan DBA/CTO.
- Selepas kandungan/Auth/media wujud: jangan buat destructive rollback. Utamakan forward fix; jika perlu PITR, fahami kehilangan transaksi selepas titik restore. Pulihkan bytes Storage secara berasingan. Rekonsiliasi Auth dan Cloudflare berasingan.
- Simpan backup/export kandungan dan media yang dibenarkan sebelum restore. Jangan padam Auth users melalui SQL.

## 12. Keputusan semasa

**NO-GO**

Browser + live Supabase acceptance staging PR #3 lulus. CI production run `48591546856` (commit `722204e`) lulus native Supabase Local Stack, lima polisi Storage, ujian JWT backup-list dan backup/restore SHA-256 ke Local, PostgreSQL 17.12 dump/restore fixture, ujian delegasi CREATEROLE/BYPASSRLS, PGlite, importer 14/2/11, outbox, cron dan typecheck. Ujian restore ini sintetik; bukan backup production-origin dan bukan bukti decrypt offline. Security Advisor API read-only memulangkan tiada lints, dan ACL `public.rls_auto_enable()` menunjukkan tiada EXECUTE efektif kepada anon/authenticated/service_role; UI Dashboard masih perlu disemak. **NO-GO kekal** sehingga backup database production sebenar dengan restore/decrypt proof dan backup/restore bytes Storage pada sasaran berasingan dibuktikan; Auth URL/redirect serta hostname kanonik disahkan; kelima-lima Storage policies dipasang operator melalui Supabase Dashboard; identiti backup `app_metadata` disahkan dan dilindungi; secrets/environment production diverifikasi; branch candidate diselaraskan dengan `main`; serta PR review/change approval diluluskan. **Production DB, Auth, Worker dan main tree belum diubah oleh release ini.**

## 13. Manual Storage backup selepas baseline

Workflow operasi: `.github/workflows/bbk-storage-backup-restore.yml`. Ia hanya boleh dijalankan secara manual dari `main`, memerlukan confirmation `BBK-STORAGE-READONLY-BACKUP-LOCAL-RESTORE`, change reference dan GitHub Environment reviewer `bbk-storage-backup-restore-approval`. Workflow tidak menulis kepada production dan memulihkan objek ke Supabase Local sahaja.

Sediakan Environment berikut sebelum dispatch:

- Variables: `BBK_PROJECT_REF=mplzoqudbzrevhehghbc`, `BBK_STORAGE_SUPABASE_URL=https://mplzoqudbzrevhehghbc.supabase.co`, `BBK_STORAGE_BACKUP_EMAIL` (e-mel mesin khusus), dan `BBK_BACKUP_AGE_RECIPIENT` (public age recipient).
- Secrets: `BBK_SUPABASE_DB_URL` (Session Pooler URI untuk `bbk_backup_reader`), `BBK_SUPABASE_ANON_KEY`, dan `BBK_STORAGE_BACKUP_PASSWORD`.
- GitHub Environment mesti mewajibkan sekurang-kurangnya seorang reviewer berasingan. Jangan letakkan age private identity dalam GitHub.

Akaun mesin diwujudkan oleh operator melalui Supabase Auth Admin API dengan `app_metadata.bbk_storage_backup=true`; jangan letak claim dalam `user_metadata`, jangan tambah editorial role/profile dan jangan gunakan akaun Ketua Editor. Policy `bbk_newsroom_media_backup_list` hanya membenarkan operasi `object.list`. Bucket `newsroom-media` public; bytes dimuat turun melalui URL public sedia ada. Ini bermaksud media yang diletakkan dalam bucket ini memang boleh dibaca oleh sesiapa yang mengetahui URL—jangan simpan dokumen peribadi atau bahan sulit di situ.

Workflow menggunakan fungsi inventory count-only melalui `bbk_backup_reader` yang read-only untuk memastikan satu bucket dan kiraan objek yang dijangka. Backup hanya menggunakan JWT identiti mesin untuk listing; service-role tidak digunakan pada source. Restore memakai service-role key **local sahaja** untuk memulihkan fail ke bucket kosong Supabase Local, kemudian SHA-256 setiap objek disahkan. Artifact GitHub mengandungi ciphertext `.age`, checksum dan ringkasan status sahaja; retention tujuh hari. Custodian mesti pindahkan ciphertext ke storan terkawal, sahkan checksum, decrypt menggunakan private age identity di luar runner, dan simpan salinan di lokasi backup yang diluluskan.

Had liputan: aliran ini menangkap bytes dan metadata semasa objek sahaja. Ia tidak memulihkan sejarah versioning, Auth users/sessions, metadata DB penuh, policy, secrets, DNS atau Cloudflare. Ia bukan disaster recovery penuh dan tidak menggantikan backup database/PITR. **Jangan dispatch sehingga policy Dashboard, identiti backup, DB backup-reader, Environment secrets/reviewer dan proses offline decrypt/retention disahkan.**
