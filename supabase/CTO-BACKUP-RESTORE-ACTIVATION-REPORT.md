# Laporan CTO BBK — Backup, pemulihan dan persediaan pengaktifan Supabase

**Tarikh kemas kini:** 2026-12-10 (audit asas bermula 2026-12-05)

**Projek sasaran:** `mplzoqudbzrevhehghbc`

**Branch operasi semasa:** `ops/bbk-native-production-rehearsal-20261210`

**Commit rehearsal lulus:** `349f6e00ade3b7534ff297e8c4c952913d607f37`

**Keputusan operasi:** **NO-GO buat masa ini.** Semakan live production dalam laporan ini hanya menggunakan query baca sahaja. Tiada DDL/SQL penulisan, provisioning role, perubahan Auth/Storage, Worker atau deployment production dijalankan.

## Ringkasan untuk keputusan CTO

- Projek berada pada pelan Supabase Free; backup harian automatik/PITR tiada. Supabase mengesahkan manual CLI export masih tersedia. Backup custom BBK kini direka menggunakan PostgreSQL 17.12 `pg_dump` tanpa `SET ROLE postgres`, dengan principal baca terhad dan restore portable.
- Ujian native CI penuh lulus pada [run 48509910654](https://github.com/krtTBK-dev/bbk/actions/runs/48509910654), termasuk dump/restore PostgreSQL 17.12 setempat, baseline native Supabase, PGlite, importer 14/2/11, outbox dan TypeScript.
- Restore tempatan ini menggunakan fixture sintetik, bukan backup production. Tiada production dump/restore, decrypt offline atau SQL production berlaku; projek production kekal tidak berubah.
- Candidate 0004, rollback dan remediation RLS diuji secara simulasi PGlite; hash fail sama dengan nilai yang direkodkan dalam runbook. Keputusan itu bukan kelulusan atau bukti keserasian produksi.
- Snapshot mempunyai 14 artikel, 2 pengumuman, 45 fail imej JPEG unik dan 52 penggunaan imej. Semua 45 fail ditemui dan berjaya dinyahkod secara setempat. Tujuh penggunaan tiada caption. Terdapat atribusi berbeza bagi sesetengah fail yang digunakan semula dan beberapa foto yang sumbernya memberi amaran supaya tidak digambarkan sebagai foto acara.
- Importer kini menyemak manifest SHA-256 setempat sebelum membuat sebarang permintaan rangkaian. Ujian mock mengesahkan idempotensi dan gate keselamatan. Ia **tidak** memindahkan imej ke Storage, mengesahkan URL jauh atau menyelesaikan isu atribusi editorial.
- Tiada perubahan SQL produksi, import, operasi Auth/Storage, push atau deployment Cloudflare dibuat.

---

## A. Kerja yang benar-benar selesai

1. Menyemak semula fail berikut tanpa mengubah kandungannya:
   - `supabase/candidates/0004_editorial_baseline_hardened.sql`
   - `supabase/candidates/0004_rollback_empty_baseline.sql`
   - `supabase/candidates/rls_auto_enable_fail_closed.sql`
   - `supabase/PRODUCTION-ACTIVATION-RUNBOOK.md`
2. Mengesahkan hash SHA-256 calon SQL pada checkout ini sama dengan nilai dalam runbook:

   | Fail | SHA-256 semasa |
   |---|---|
   | `0004_editorial_baseline_hardened.sql` | `1de446aceadf9bc63c9109977298db28e1fad0fb8850498daa6bf41c4ca25dc4` |
   | `0004_rollback_empty_baseline.sql` | `3129c41b7196162b98d445963093539900e09c5c6e56abbc19469175f0867317` |
   | `rls_auto_enable_fail_closed.sql` | `63243cbcf2cda933ea08800d3e2a14a6d8d73472a6008d17fbafec095a25f493` |

   Hash ini bukan pengesahan atau kelulusan semasa. Runbook sendiri menyatakan candidate belum diluluskan; hash mesti dikira semula daripada checkout yang benar-benar diluluskan pada hari perubahan. Candidate kekal di `supabase/candidates/`, bukan `supabase/migrations/`.
3. Memeriksa persekitaran sandaran setempat: executable global Supabase CLI, Docker/Podman dan klien PostgreSQL (`pg_dump`, `pg_restore`, `psql`) tidak ditemui; socket Docker juga tiada. Saya memuatkan CLI sementara melalui `npx` sahaja, tanpa menambah kebergantungan repo atau mengubah fail kerja. Supabase CLI `3.5.0` berjaya memaparkan help untuk `db dump` dan `storage cp`; `supabase init` pada direktori sementara lulus, tetapi `supabase start` gagal dengan `docker: command not found (podman also not found)`. Ini membuktikan blocker setempat untuk local stack.
4. Menemui jurang dalam postflight runbook: ia tidak menyenaraikan `editorial_categories`, dua daripada tiga view, dan tidak menyemak semua fungsi/polisi `public`. Saya membetulkan **runbook sahaja** supaya merangkumi 10 relasi (7 jadual + 3 view), RLS tujuh jadual, semua polisi dan enam fungsi. Tiada candidate SQL diubah; pembetulan ini belum dijalankan terhadap produksi.
5. Membina `supabase/public-snapshot-storage-manifest.json` daripada `lib/public-fallback.ts`. Manifest merekod setiap laluan sumber, laluan objek Storage yang dicadangkan, nama fail, MIME, saiz, dimensi, checksum SHA-256, artikel/penggunaan, kategori, caption dan atribusi bagi setiap penggunaan.
6. Mengukuhkan `scripts/import-public-snapshot.mjs` supaya sebelum sebarang permintaan rangkaian ia membandingkan semua rujukan imej dengan manifest, memeriksa laluan setempat selamat, saiz dan checksum. Memperluas ujian mock supaya checksum semua aset disahkan.
7. Menghasilkan laporan ini. Calon SQL tidak disentuh. Runbook kini mempunyai pembetulan postflight yang didokumenkan di atas. Tiga perubahan importer sedia ada tidak dipadam.

## B. Bukti ujian dan hasil

Semua ujian di bawah dijalankan pada salinan setempat sahaja:

- `npm run test:migration` — **20 pemeriksaan PASS** dalam PGlite, termasuk:
  - migrasi menolak bucket `newsroom-media` yang telah wujud;
  - fault injection menunjukkan ralat operasi RLS tidak ditelan dan DDL jadual awam dibatalkan;
  - remediation `rls_auto_enable` mengekalkan fungsi/event trigger, menolak EXECUTE untuk `anon`, `authenticated`, `service_role`, dan mengaktifkan RLS pada DDL awam yang berjaya;
  - RPC artikel/semakan dan kandungan laman atomik serta polisi, projection awam dan rollback diuji;
  - rollback menolak definisi polisi berubah atau bucket/policy yang bukan objek asal candidate.
- `npm run test:public-snapshot-import` — **PASS**:
  - 45 fail JPEG unik / 52 peletakan imej sepadan dengan manifest dan SHA-256;
  - dry-run merancang 14 artikel / 2 pengumuman tanpa writes;
  - mock apply menyimpan kandungan dan mengekalkan tetapan sedia ada;
  - rerun tidak mencipta artikel, review atau pengumuman pendua;
  - gate apply produksi menolak sebelum rangkaian jika backup/restore dan kelulusan CTO belum diakui;
  - key jenis secret dan host projek salah ditolak sebelum rangkaian.
- `identify -regard-warnings` pada **45 fail unik** — semuanya dinyahkod sebagai JPEG; tiada kegagalan.
- `npm run typecheck` — **PASS**.
- `git diff --check` — **PASS**.
- `npx --yes supabase@3.5.0 --version`, `db dump --help` dan `storage cp --help` — **PASS**; semak versi/parameter CLI tanpa menyambung ke produksi.
- `supabase init` dalam direktori sementara — **PASS**; percubaan `supabase start` dalam direktori itu — **BLOCKED** dengan `docker: command not found (podman also not found)`. Tiada container bermula dan tiada restore dibuat.
- Pengesahan checkout terkini turut menunjukkan `npm run lint` tiada ralat (27 amaran `<img>` sedia ada). Semakan build penuh terdahulu: `npm run build`, `npm run build:cloudflare` (build sahaja), E2E awam (7 lulus, 1 skip) dan lint. Tiada deployment dijalankan.

**Had bukti:** PGlite ialah simulasi PostgreSQL untuk migrasi dan polisi. Mock import bukan Supabase sebenar. Ujian imej mengesahkan bait fail setempat, bukan URL awam atau objek Storage produksi.

## C. Semakan statik calon SQL dan runbook

### `0004_editorial_baseline_hardened.sql`

- Calon menyatakan ia baseline segar sahaja, bukan rantaian legacy 0001/0002/0003. Ia menolak jika bucket `newsroom-media` sudah wujud; ini sepadan dengan tujuan mengelak pengambilan alih objek Storage sedia ada.
- Jadual editorial mempunyai RLS diaktifkan. Hak akses jadual diketatkan; public membaca projection yang dibenarkan, bukan jadual editorial mentah. Projection artikel menapis kepada status `published`, tarikh terbit yang telah tiba dan `deleted_at IS NULL`, serta allowlist medan. `recordMeta` ditapis. Site content awam hanya mendedahkan tetapan yang dibenarkan dan pengumuman aktif. Bucket Storage membenarkan bacaan awam dan write hanya melalui polisi Chief Editor.
- Fungsi `SECURITY DEFINER` yang ditakrif dalam candidate menetapkan `search_path=pg_catalog`, dimiliki `postgres`, memeriksa e-mel/role Chief Editor, menolak akses unauthenticated, dan revoke EXECUTE daripada `PUBLIC`/`anon` sebelum memberi hak minimum kepada `authenticated`. RPC artikel menulis artikel dan audit dalam satu transaksi; RPC site-content mengehadkan bentuk payload dan menghalang perubahan `organizationVerified` oleh editor.
- Calon tidak menghapus `ensure_rls` atau `public.rls_auto_enable()`. Namun, urutan keselamatan runbook ialah remediation dahulu; ini selari dengan finding ACL semasa. RLS aktif pada jadual yang diwujudkan secara eksplisit oleh migration juga, tetapi event trigger perlu kekal.
- Keserasian dengan keadaan produksi hanya boleh dinyatakan **bersyarat**. Snapshot baca sahaja terdahulu (2026-12-05) merekod project aktif/sihat, tiada jadual aplikasi `public`, migration list kosong, `auth.users` kosong dan bucket BBK tiada. Itu bukan keadaan hari ini. Sebelum pelaksanaan, ulang semakan ref, migration list, objek `public`, Auth, Storage, grants, event trigger dan hash. Sebarang drift bermaksud berhenti; jangan ubah baseline untuk “menyesuaikan” produksi.

### `rls_auto_enable_fail_closed.sql`

- Candidate mensyaratkan function body, MD5, owner, `SECURITY DEFINER`, `search_path`, ACL, overload dan event trigger semasa sama dengan snapshot audit. Ia menggunakan `CREATE OR REPLACE`, jadi OID yang dirujuk `ensure_rls` dikekalkan; ia tidak menggugurkan event trigger atau fungsi.
- Ia membuang EXECUTE efektif daripada `PUBLIC`, `anon`, `authenticated` dan `service_role`, tetapi mengekalkan pemilik `postgres`. Event trigger berjalan sebagai fungsi event-trigger berprivilej pemiliknya; ACL EXECUTE API role bukan alasan untuk menggugurkannya.
- Badan baharu tidak mempunyai `WHEN OTHERS` yang menyembunyikan kegagalan; jika `ALTER TABLE` atau pengesahan RLS gagal, DDL asal patut gagal dan rollback. Ini tingkah laku lebih ketat daripada fungsi semasa dan mesti diuji semula terhadap keadaan produksi yang tepat.

### `0004_rollback_empty_baseline.sql`

- Ia bukan pemulihan backup. Ia hanya teardown schema baseline kosong apabila preflight lulus: objek 0004 dan manifest dijumpai, bucket/timestamp/policy OID serta definisi polisi sama, kategori seed tidak berubah, tiada artikel/review/media, tiada objek Storage BBK, dan site-content kekal nilai awal.
- Ia melakukan `DELETE FROM public.editorial_roles` secara sengaja, menggugurkan jadual/view/RPC 0004 dan bucket `newsroom-media`; ia **tidak** memadam rekod `auth.users`. Ia tidak membatalkan perubahan Auth URL, credential, Cloudflare atau remediation `rls_auto_enable` yang berasingan.
- Gunakan hanya selepas kelulusan rollback khusus dan hanya jika data/content/media kosong. Jika ada kandungan atau preflight menolak, jangan ubah guard atau paksa rollback. Selepas kandungan wujud, guna forward-fix atau restore yang diluluskan.

### Runbook

Runbook mempunyai preflight read-only, hash check, langkah remediation RLS, install 0004 sebagai transaksi, postflight jadual/view/polisi/manifest, provisioning satu Editor rasmi, konfigurasi Auth, ujian portal dan pemisahan rollback schema daripada restore data. Ia juga mengingatkan bahawa PGlite bukan bukti restore produksi dan Storage object bytes perlu disandarkan berasingan. Laporan ini menambah prosedur logical backup/restore lokal dan gate imej.

## D. Kerja yang hanya disemak statik/simulasi dan perkara belum terbukti

1. **Backup produksi:** tiada dump production diambil. Tiada production checksum/off-site artifact atau decrypt offline.
2. **Restore:** PostgreSQL 17.12 dump/restore setempat menggunakan fixture sintetik lulus di GitHub Actions run 48509910654. Ia bukan restore daripada production-origin backup.
3. **Kemampuan backup pelan Free:** organisasi disahkan Free pada 10 Disember 2026. Supabase FAQ menyatakan tiada daily automatic backup di Free; manual CLI export masih tersedia. Tiada PITR diandaikan.
4. **DB hidup:** semakan read-only baharu 10 Disember 2026 mendapati 0 public app relations, 0 Auth users, 0 Storage buckets/objects, 0 migration history; `ensure_rls` kekal aktif dan hash `public.rls_auto_enable()` tidak berubah.
5. **ACL trigger live:** `public.rls_auto_enable()` kekal SECURITY DEFINER milik postgres, `search_path=pg_catalog`, dan EXECUTE berkesan untuk anon/authenticated/service_role ialah false. Backup-reader belum wujud.
6. **Storage live:** tiada upload atau polisi Storage diwujudkan; bucket/object/policy count kekal sifar. Security Advisor API memulangkan tiada lints; UI Dashboard masih perlu disemak.
7. **Auth:** tiada invite, pengguna, tetapan redirect atau login sebenar dibuat.
8. **Import:** mock sahaja; tiada data ditulis ke produksi.
9. **URL imej:** tiada HTTP GET/HEAD ke URL awam/Storage produksi dilakukan. Manifest hanya membuktikan fail sumber setempat sepadan checksum dan berjaya dinyahkod.
10. **Penerbitan dan atribusi:** importer mengekalkan `status: published` pada rekod sumber. Itu bermaksud jangan jalankan `--apply` sehingga keputusan imej, hak penggunaan dan syarat penerbitan di bahagian F/G ditutup.

## E. Arahan backup dan restore yang dicadangkan

### E1. Kaedah backup semasa — BBK application-schema dump

Projek BBK berada pada pelan Supabase **Free** (disahkan melalui rekod organisasi Supabase pada 10 Disember 2026). Free tidak menyediakan backup harian automatik atau PITR. Supabase mengesahkan manual export melalui CLI masih boleh dibuat; projek Free perlu mengurus salinan luar tapak sendiri. Rujukan: [Free-plan backup FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups) dan [Database Backups](https://supabase.com/docs/guides/platform/backups).

Laluan BBK yang kini diuji **bukan** `supabase db dump`. Supabase CLI 3.5.0 memasukkan `--role postgres` dalam arahan dump dan mencetuskan `SET ROLE postgres`, yang bercanggah dengan principal least-privilege tanpa keahlian role. Laluan semasa menggunakan imej `postgres:17.12-bookworm` dan `pg_dump` terus, tanpa `--role`, dengan schema allowlist sahaja:

- `public`
- `bbk_internal`
- `bbk_public_projection`

Principal `bbk_backup_reader` dicipta `NOLOGIN` tanpa password. Operator hanya mengaktifkannya selepas kelulusan melalui sesi interaktif `psql` (`\password bbk_backup_reader`, kemudian `ALTER ROLE bbk_backup_reader LOGIN;`). Ia `NOINHERIT BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`, tiada membership, tiada hak tulis/CREATE/ownership, dan dibenarkan SELECT hanya pada schema BBK. Semua transaksi remote dipaksa read-only dengan `PGOPTIONS=-c default_transaction_read_only=on`. Empat inventori managed state (Auth users, Storage buckets, Storage objects, large objects) dibaca melalui fungsi SECURITY DEFINER sempit milik `postgres`, bukan akses terus kepada schema Auth/Storage.

Backup ini ialah **application-schema logical backup pra-baseline**, bukan full Supabase project backup dan bukan sistem DR berterusan. Ia hanya lulus apabila baseline BBK belum dipasang: Auth users, semua Storage buckets/objects dan PostgreSQL large objects mesti sifar. Selepas `0001_bbk_editorial_production_baseline.sql` mencipta jadual aplikasi dan bucket `newsroom-media`, workflow ini tidak lagi sesuai dijalankan. Untuk keadaan post-baseline, laluan backup media sudah mempunyai implementasi list-only dan restore local yang diuji, tetapi workflow database berterusan/PITR, backup production-origin, decrypt offline dan restore berasingan masih belum dibuktikan. Ia tidak meliputi global role credentials, Auth settings/OAuth/SMTP, secrets, Edge Functions, DNS atau Cloudflare.

### E2. Provisioning dan dispatch operator

Ikut prosedur penuh dalam `supabase/GITHUB-ACTIONS-BACKUP-RESTORE-RUNBOOK.md`. Ringkasnya:

1. CTO/DBA meluluskan pembacaan read-only dan melantik operator.
2. Operator menjalankan `supabase/ops/bbk-backup-reader-provision.sql` dalam SQL Editor. Skrip itu mencipta role `NOLOGIN` tanpa menyimpan password.
3. Pada workstation diluluskan, operator menggunakan sesi TLS `psql` interaktif; jalankan `\password bbk_backup_reader`, kemudian `ALTER ROLE bbk_backup_reader LOGIN;`.
4. Simpan Session Pooler URI hanya dalam GitHub Environment secret `BBK_SUPABASE_DB_URL`. Jangan letak password/token dalam Git, URL, command argument atau log.
5. Sediakan Environment reviewer, secret `BBK_REHEARSAL_GATE`, variable project ref dan public age recipient. Dispatch workflow secara manual di branch `main` menggunakan confirmation string dan change reference yang ditetapkan.
6. Semak inventori, checksum dan keputusan restore; key custodian perlu decrypt ciphertext secara offline dan jalankan restore verification berasingan.

Tiada satu pun provisioning/dispatch produksi ini telah dilakukan. Jangan menjalankan skrip provisioning hanya untuk menguji; ia mengubah role/schema production.

### E3. Default ACL platform dan restore portability

Dump PostgreSQL boleh mengandungi `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` dan default ACL milik role platform lain. Role ini bukan pemilik aplikasi; operator tidak patut menjadi ahli role platform semata-mata untuk replay ACL tersebut. `scripts/ci/prepare-local-restore-dump.py` menyediakan SQL restore portable: ia mengekalkan semua default ACL milik `postgres`, membuang hanya pemilik platform yang disenaraikan secara eksplisit (`supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`) dan menolak pemilik yang tidak dikenali atau statement multiline. Dump raw hanya sementara di runner; portable SQL dan SHA-256 yang dienkripsi. Local Supabase Stack mengekalkan default ACL platformnya sendiri.

### E4. Storage bytes — laluan list-only dibina dan diuji pada Local; production belum diaktifkan

Jangan gunakan Supabase generated S3 Access Key/Secret Key sebagai credential backup baca sahaja. Dokumentasi Supabase menyatakan S3 keys memberi akses penuh semua operasi pada semua bucket dan memintas RLS: https://supabase.com/docs/guides/storage/s3/authentication. Itu bukan least-privilege.

Laluan list-only kini dibina pada `bbk_newsroom_media_backup_list`: `SELECT` hanya untuk `object.list`, bucket `newsroom-media`, JWT authenticated bukan anonymous, dan claim `app_metadata.bbk_storage_backup=true` yang hanya operator Auth Admin boleh tetapkan. Empat policy editor kekal seperti asal; policy kelima khusus untuk backup list sahaja.

Ujian native Supabase Local Stack pada run `48591546856` mengesahkan identiti backup sementara boleh menyenaraikan metadata, tidak boleh upload/delete, tidak boleh menaikkan claim melalui `user_metadata`, tiada editorial role/profile, serta media backup → restore round-trip mengesahkan SHA-256. Ia juga menyemak inventori stabil sebelum/selepas salinan dan had 5 GiB. Workflow manual selepas baseline `.github/workflows/bbk-storage-backup-restore.yml` dan orchestrator `scripts/ci/run-bbk-storage-backup-restore.sh` tersedia pada branch PR #5; ia menggunakan database reader read-only untuk kiraan, JWT list-only untuk sumber, encryption `age`, dan restore ke Supabase Local sahaja. Workflow belum berada di `main`, belum ada Environment/credentials yang disahkan dan belum didispatch terhadap production.

Pada audit read-only terkini 10 Disember 2026, production masih mempunyai 0 bucket dan 0 objek. Oleh itu tiada bytes BBK sebenar untuk dieksport sekarang. Backup database pra-baseline dan backup media pasca-baseline ialah dua aliran berasingan; database dump/PITR tidak memulihkan object bytes. Skrip media merakam keadaan semasa sahaja, bukan sejarah versioning.

### E5. Bukti ujian restore tempatan terkini

GitHub Actions run [48591546856](https://github.com/krtTBK-dev/bbk/actions/runs/48591546856), head yang diuji `722204e`, lulus sepenuhnya pada 10 Disember 2026. Native Supabase Local Stack menerima baseline production dan lima policy Storage setempat; identiti backup list-only dan media round-trip SHA-256 turut lulus. Ujian PostgreSQL 17.12 membina dump melalui principal `bbk_backup_reader` yang diaktifkan setempat, membuktikan RLS-protected rows terbaca, INSERT dan SET ROLE ditolak, ACL/trigger/data dipulihkan, dan default grants masa depan kekal. Ujian tambahan mengesahkan non-superuser CREATEROLE+BYPASSRLS boleh mencipta role BYPASSRLS, tetapi CREATEROLE tanpa BYPASSRLS tidak boleh. Ujian PGlite, importer 14 artikel/2 pengumuman/11 kategori, outbox, cron, static backup gates dan TypeScript juga lulus.

**Had bukti:** fixture PostgreSQL 17.12 mengandungi data sintetik. Ia membuktikan skrip dump/restore dan media backup diuji pada Local; ia bukan dump daripada database BBK production. Tiada backup produksi, artifact production, decrypt offline atau restore daripada snapshot production dilakukan. Tiada SQL atau deployment production dilakukan.

## F. Strategi kandungan dan imej

### Pemetaan kandungan

- Sumber tepat: `lib/public-fallback.ts` pada commit `5f7425d164f5325856f5b9a3a0489dd51b2143e0`.
- 14 artikel berstatus `published` dengan `publishedAt`, 2 pengumuman aktif. ID/slug/tajuk/body/summary/kategori/bureau/dates/credit/galleries/metadata disalin melalui RPC; lajur 0004 ialah identiti/status/timestamp dan kandungan penuh disimpan dalam `payload` JSONB.
- Kategori snapshot: `berita-komuniti`, `kesihatan-alam-sekitar`, `sukan-rekreasi`, `agama`, `pendidikan`. Kesemuanya wujud dalam seed kategori 0004; importer tetap memerlukan kategori aktif dalam backend sebelum sebarang write.
- Pengumuman disimpan dalam `editorial_site_content.payload.announcements`; RPC menerima field `id`, `text`, `active`, `priority`, `createdAt` dan `articleSlug` pilihan. Snapshot dua pengumuman tidak menggunakan `articleSlug`.
- Importer tidak memadam rekod. Konflik ID/slug, deleted row, isi berbeza atau review yang tidak sepadan menyebabkan ia berhenti. Article+review setiap satu atomik melalui RPC, tetapi 14 artikel dan pengumuman bukan satu transaksi keseluruhan. Jika proses berhenti di tengah, dry-run/rerun diperlukan dan operator menyemak hasil.
- Terdapat jurang race antara preflight dan RPC; penanda `BBK_EDITORIAL_WRITES_FROZEN=YES` hanyalah pengakuan environment, bukan mekanisme freeze. Sebelum produksi, freeze editorial writes secara operasi dan sahkan tiada perubahan serentak; pengumuman singleton juga mempunyai jendela antara read-check dan save.

### Inventori dan pemindahan imej

Manifest: `supabase/public-snapshot-storage-manifest.json`.

- 45 laluan fail unik menghasilkan 52 peletakan pada artikel; tujuh peletakan ialah penggunaan semula fail. Semua fail ialah JPEG yang wujud di bawah `public/`, saiz dan SHA-256 direkod, dan `identify -regard-warnings` berjaya menyahkod semuanya. Fail terbesar 451,526 bait, di bawah had bucket 10 MiB. Tiada semakan rangkaian/Storage dibuat.
- Laluan sasaran dicadangkan: `newsroom-media/public-snapshot/5f7425d164f5325856f5b9a3a0489dd51b2143e0/images/...`, mengekalkan hierarki/nama fail sumber. Path ini unik mengikut versi snapshot dan mengelakkan overwrite atas objek lain.
- MIME sasaran `image/jpeg`; nama metadata ialah laluan relatif sumber (contohnya `krt-laporan/tabika-04.jpg`), jenis `image`, saiz/checksum daripada manifest, kategori berdasarkan penggunaan. Artikel kekal menyimpan `imageCredit` asal. Manifest mengekalkan atribusi per artikel/penggunaan kerana beberapa imej dikongsi mempunyai teks kredit berlainan; jangan gabung atau pendekkan kredit tanpa semakan editor. Rekod media tunggal `credit` tidak dapat memodelkan pelbagai atribusi dengan kemas—pilih metadata yang tepat atau tambah sokongan multi-attribution melalui perubahan app berasingan yang diluluskan.
- Selepas bucket 0004 diwujudkan secara diluluskan, muat naik **45 objek sekali setiap path** menggunakan sesi Editor rasmi. `POST /api/editorial/media` semasa menghasilkan UUID path rawak dan bukan uploader bulk deterministik; ia tidak sesuai untuk path manifest ini. Sediakan dan semak script pemindahan berasingan yang menggunakan sesi Editor (bukan service-role), `upsert:false`, target project-ref yang dikunci, dry-run, pemeriksaan konflik dan hash, serta metadata per penggunaan. Jangan tulis uploader itu kepada produksi atau menjalankannya sebelum kelulusan. Sebelum mengganti rujukan artikel, untuk setiap path sahkan HTTP GET/HEAD awam berjaya, `Content-Type: image/jpeg`, saiz sama dan hash bait sama dengan manifest. Uji pautan dengan sesi anonymous dan semak tiada URL `data:`, path `localhost`, domain placeholder atau traversal.
- Kemudian ubah semua rujukan hero/additional bagi 14 artikel ke URL public Storage penuh yang dijana API Supabase; kekalkan urutan galeri, captions, credits dan metadata artikel. Simpan rekod review untuk perubahan editor. Jangan publish/aktifkan artikel sehingga setiap rujukan disahkan. Jangan gunakan hardcoded URL key atau service-role key dalam app.
- Jika Storage belum tersedia, pilihan sementara hanya sah jika deployment Cloudflare yang diluluskan benar-benar menyajikan fail statik `/images/...` tersebut; build setempat bukan bukti deployment. Uji setiap URL di hostname live sebelum kandungan berstatus published.

### Isu editorial/atribusi yang perlu diselesaikan

- Empat artikel awal mempunyai tujuh penggunaan imej tanpa caption dalam snapshot.
- Kredit `kajian-a1`/`kajian-a2` menyatakan foto asal tidak disertakan kerana kebenaran belum disahkan; snapshot menggunakan imej ilustrasi generik. Perlu keputusan Editor sama ada imej itu boleh diteruskan atau diganti.
- Kredit `kajian-a4` secara jelas menyatakan gambar ialah jalan, bukan aktiviti gotong-royong; `kajian-a5` menggunakan foto jalan sebagai konteks. `krt-markah-zon3-2026` menyatakan tiada gambar dokumentasi rasmi bagi data markah, tetapi merujuk foto minit mesyuarat. Semak supaya kapsyen/penempatan tidak memberi gambaran palsu bahawa ia foto aktiviti yang dilaporkan.
- Oleh sebab importer mengekalkan `published`, semua isu kebenaran/konteks/caption ialah **gate sebelum `--apply`**. Ujian checksum hanya menjamin fail tidak rosak; ia bukan pengesahan hak cipta atau ketepatan konteks.

---

## G. Urutan pengaktifan yang dicadangkan dan gate lulus

Urutan operasi berikut bermula hanya selepas backup dan restore rehearsal disahkan serta CTO mengeluarkan kelulusan berasingan untuk perubahan produksi. Langkah berkaitan imej perlu disusun semula secara bersyarat: jangan jalankan importer yang terus menerbitkan artikel sebelum imej sasaran boleh dicapai.

| Peringkat | Kerja | Syarat lulus sebelum bergerak |
|---|---|---|
| 1. Pra-pengaktifan | Sahkan ref projek, plan/backup, restore rehearsal, freeze window, operator, hash, keadaan DB/Auth/Storage/event trigger dan migration history pada hari perubahan. | Backup di luar projek, checksum sepadan, restore lokal berjaya, change record lengkap, baseline fresh sama dengan jangkaan runbook. Jika tidak: NO-GO. |
| 2. Isu keselamatan | Tinjau Security Advisor dan ACL. Selesaikan/rotasi secara diluluskan sebarang credential yang pernah terdedah dalam output alat; jangan gunakan semula nilai lama. Pasang remediation fail-closed sebelum baseline hanya selepas hash, exact precondition dan approval disahkan. | `ensure_rls` masih enabled dan menunjuk fungsi yang sama; owner/search_path kekal; `has_function_privilege` menunjukkan tiada EXECUTE efektif untuk `anon`, `authenticated`, `service_role`; tiada finding belum difahami. Jangan drop trigger/fungsi. |
| 3. Pemasangan migration | Jalankan hanya `supabase/production/0001_bbk_editorial_production_baseline.sql` yang hash dan byte-nya diluluskan sebagai satu transaksi melalui SQL Editor pada project ref yang disahkan. Jangan guna legacy `0004_editorial_baseline_hardened.sql`. | Transaksi commit tanpa ralat; preflight fresh-state menerima; tiada objek legacy/adopted; manifest `bbk_editorial_production_baseline` wujud tepat sekali. Jika gagal, semak transaksi/keadaan dan jangan jalankan rollback secara automatik. |
| 4. Pengesahan jadual/view/RPC/RLS | Jalankan `scripts/ci/assert-bbk-production-local-postflight.sql` pada rehearsal dan query postflight operator selepas production apply; uji kontrak RPC dengan identiti Editor dalam persekitaran yang diluluskan. | Semua 18 relasi (15 jadual + 3 view) wujud; kesemua 15 jadual `public` RLS-enabled; tepat 11 policy editorial `public` dan empat polisi Storage pada `storage.objects`; Storage readiness RPC true; projection views, grants anon/service-role, trigger `ensure_rls`, owner/search_path/EXECUTE dan manifest sepadan; 11 kategori dan satu site-content singleton. Tiada policy/grant spontan. |
| 5. Akaun Editor | Hanya selepas CTO mengesahkan alamat rasmi dan menyuruh operator Dashboard; signup kekal tutup. Jangan buat `auth.users` manual. | Satu akaun rasmi disahkan/confirmed, tiada akaun duplicate, satu role `chief_editor`; bukti role tanpa password/token. Tiada perubahan akaun dibuat dalam tugasan ini. |
| 6. Auth dan kebenaran | Tetapkan Site URL/redirect tepat kepada hostname kanonik yang disahkan; semak app environment public keys/URL; uji login, callback, reset dan logout sebagai Editor serta anonymous. | Tiada wildcard/localhost/preview; role check server berjaya; anonymous bukan editor; tiada secret/service-role dalam bundle; callback hanya destinasi dibenarkan. |
| 7. Imej dahulu untuk kandungan diterbitkan | Selepas bucket diwujudkan, pindah 45 objek daripada manifest, isi metadata dan kekalkan per-article attribution. Ini perlu mendahului import `published` atau mana-mana penerbitan. | 45/45 object paths wujud; checksum/saiz/MIME sepadan; public read sahaja; setiap URL HTTP berjaya; semua hak/konteks imej diluluskan. Jika memilih static path, sahkan asset live terlebih dahulu. |
| 8. Import kandungan | Dry-run pada ref yang dipastikan; semak konflik, kategori, settings, semua 14 artikel/2 notices dan status imej; freeze writes. Jalankan apply hanya selepas kelulusan khusus CTO. | Dry-run menunjukkan 14/2 atau padanan idempotent tepat; tiada konflik; backup dan gates masih sah; semua image URLs berfungsi. Selepas apply, query semula row counts, status, review rows dan site content; dry-run kedua tiada writes. |
| 9. Ujian portal editorial | Uji login, draf, simpan/edit, terbit, tarik balik, review, pengumuman, kategori dan imej dengan data ujian yang diluluskan. | Data kekal selepas refresh; penulisan gagal ditunjukkan sebagai gagal; audit atomik; URL media benar; anonymous tidak boleh mutate; tiada akses silang-origin. Rekod keputusan redacted. |
| 10. Ujian paparan awam | Uji API/view dan halaman awam dengan artikel kosong, artikel terbit, artikel unpublished, pengumuman aktif/inaktif, semua 45 imej serta medan sensitif. | Hanya content yang due/published/nondeleted dipaparkan; unpublished/retracted hilang; semua imej 200 dan dapat dinyahkod; tiada metadata dalaman terdedah; tiada fallback disalah anggap sebagai backend tersimpan. |
| 11. Persediaan Cloudflare | CTO/operator sahkan hostname, build ID, environment Worker dan aset statik; bina/semak release artifact tanpa deploy. | Environment public sepadan project ref, tiada service-role/credential tersembunyi, assets termasuk jika masih guna static paths, smoke-test pra-deploy lulus dan CTO beri arahan deployment berasingan. Tiada deploy dibuat oleh laporan ini. |

### Rollback dan pemulihan selepas pengaktifan

- Kegagalan sebelum transaksi migration commit: sahkan transaksi batal; jangan jalankan down migration secara rutin.
- Selepas 0004 tetapi sebelum data/Storage sebenar: rollback candidate hanya jika seluruh preflight empty-baseline menerima dan CTO memberi kelulusan khusus. Ia tetap memadam role row 0004 dan bucket milik baseline.
- Selepas artikel, review atau objek sebenar wujud: jangan guna `0004_rollback_empty_baseline.sql`. Pilih forward-fix atau pemulihan DB yang dirancang. Restore database ke titik lama boleh membuang transaksi selepas titik tersebut; pulihkan bytes Storage secara berasingan dan rekonsiliasi konfigurasi Auth/Cloudflare secara manual.

## Risiko yang menghalang GO

1. Tiada backup production-origin dengan checksum/off-site copy yang dibuktikan, tiada decrypt offline dan tiada restore daripada backup sebenar.
2. Restore fixture PostgreSQL 17.12 setempat lulus, tetapi ia menggunakan data sintetik; ia bukan pemulihan state production.
3. Laluan media list-only dan local restore sudah diuji, tetapi tiada backup bytes production sebenar, ciphertext production, decrypt offline atau restore daripada project production. Generated S3 admin keys masih dilarang untuk credential baca sahaja; GitHub Environment dan identiti backup production belum diwujudkan.
4. Backup-reader belum diwujudkan di production; Environment secrets/reviewer GitHub belum diverifikasi. Role provisioning, password dan LOGIN activation masih perlu kelulusan operator.
5. Auth Site URL/redirect, hostname kanonik dan Cloudflare production Worker belum disahkan/diubah. Tiada Auth user/Editor produksi diwujudkan.
6. PR #4 dan PR #5 kekal draft dan belum mendapat kelulusan/review bebas. PR #4 kini 56 commit di hadapan dan 0 di belakang `main`; PR #5 stacked di atas PR #4 dan 0 commit di belakang branch itu. Ujian pada head PR #4 selepas sync `main` lulus; PR #5 mewarisi tree kod yang telah lulus rehearsal, dengan perubahan selepasnya terhad kepada runbook, staging migration `0009` dan pembuangan `.pyc` cache. Semakan reviewer bebas masih wajib.
7. Importer mengekalkan status `published`; keputusan hak penggunaan, konteks/atribusi imej dan URL media masih perlu ditutup sebelum apply.
8. Security Advisor API kini memulangkan tiada lints dan ACL `public.rls_auto_enable()` sudah disahkan tidak boleh EXECUTE oleh anon/authenticated/service_role. Dashboard Security Advisor UI masih perlu diperiksa secara operator.
9. Audit terdahulu menunjukkan output `list_api_keys` pernah mengandungi material credential. Nilai tidak dimasukkan ke laporan ini; CTO/operator keselamatan masih perlu mengesahkan rotasi/revokasi yang diluluskan dan kemas kini dependent environment.
10. Tiada SQL production, Auth, Storage policy, Worker atau deployment dilakukan. **NO-GO** kekal sehingga backup production sebenar, Storage bytes, operator settings, branch sync, review dan approval selesai.

## Keputusan yang diperlukan daripada CTO

1. Luluskan atau tolak **pembacaan produksi untuk menghasilkan logical backup** oleh operator bernama, selepas credential-handling/keychain dan storan backup disahkan. Tiada dump diambil dalam tugasan ini.
2. Sahkan workstation/runner tempatan yang mempunyai Docker dan ruang disk untuk restore rehearsal (bukan projek awan kedua). Jika tiada, lantik persekitaran yang diluluskan; jangan waive bukti restore.
3. Arahkan proses pengesahan/rotasi credential yang pernah terdedah melalui saluran selamat; tiada nilai rahsia disertakan di sini.
4. Putuskan sama ada semua 14 artikel boleh terus diterbitkan selepas semakan hak/konteks imej, atau perlukan mode draf/hold sebelum image verification. Empat rujukan tanpa caption dan atribusi foto perlu keputusan Editor.
5. Pilih laluan aset: kekalkan path static hanya jika release Worker telah dibuktikan menyajikan semua 45 fail, atau pindahkan ke Storage dan luluskan format metadata multi-attribution bagi fail yang dikongsi.
6. Selepas bukti backup/restore, minta kelulusan berasingan untuk remediation ACL, pemasangan 0004, Auth Editor, import/Storage dan deployment Cloudflare. Laporan ini tidak memberikan autoriti tersebut.

---

## Rujukan Supabase

- [Database Backups](https://supabase.com/docs/guides/platform/backups) — perbezaan logical/physical, Free tier dan ketiadaan Storage object bytes dalam backup pangkalan data.
- [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) — arahan roles/schema/data, restore `psql`, isu Storage/Auth dan restore rehearsal.
- [Supabase CLI `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump) — flag `--role-only`, `--data-only`, `--remote`, pengecualian dan penapisan schema terurus.
- [Automated backups using GitHub Actions](https://supabase.com/docs/guides/deployment/ci/backups) — amaran bahawa data dump sensitif dan perlu disimpan di luar repo.
- [Download Objects](https://supabase.com/docs/guides/storage/management/download-objects) — eksport bulk Storage melalui S3-compatible endpoint dan pengasingan bytes daripada metadata pangkalan data.
