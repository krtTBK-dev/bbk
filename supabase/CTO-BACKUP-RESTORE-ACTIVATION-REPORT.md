# Laporan CTO BBK — Backup, pemulihan dan persediaan pengaktifan Supabase

**Tarikh semakan:** 2026-12-05

**Projek sasaran:** `mplzoqudbzrevhehghbc`

**Branch:** `arena/645367b9-bbk`

**Commit asas kerja:** `a8b11475c84ce977acf409f7d46e6876f9a42f0b`

**Keputusan operasi:** **NO-GO buat masa ini.** Laporan ini ialah persediaan teknikal sahaja. Tiada arahan dalam laporan ini telah dijalankan terhadap produksi.

> **Keputusan owner:** bucket `newsroom-media` menggunakan public-read. Setiap objek yang dimuat naik boleh dicapai umum, jadi hanya bahan yang diluluskan untuk diterbitkan patut dimuat naik. Polisi tulis/padam hendaklah menghadkan akses kepada Ketua Editor.
>
> **Skop release MVP:** portal production menyasarkan Ketua Editor sahaja dengan baseline `0004_editorial_baseline_hardened.sql`. Ciri RBAC fasa kedua mesti kekal dimatikan pada production sehingga disokong oleh schema production yang sepadan.
>
> **Status:** Supabase yang diperiksa masih kosong daripada migration editorial, tabel aplikasi dan bucket `newsroom-media`; tiada perubahan production dibuat dalam semakan ini.

## Ringkasan untuk keputusan CTO

- Projek Free tidak boleh dianggap mempunyai backup automatik, PITR atau ujian restore yang tersedia. Kaedah logical backup yang disyorkan ialah tiga dump berasingan menggunakan Supabase CLI (`roles.sql`, `schema.sql`, `data.sql`), disimpan di luar Git dalam storan diluluskan dan disulitkan. Ia memerlukan Docker untuk menjalankan `supabase db dump`.
- Sandbox ini tiada Docker/Podman atau klien PostgreSQL (`pg_dump`, `pg_restore`, `psql`); executable global Supabase CLI juga tiada. CLI `3.5.0` diuji sementara melalui `npx`, tetapi local stack gagal bermula kerana Docker/Podman tiada. PGlite tersedia untuk rehearsal SQL sahaja, bukan restore penuh Supabase. Oleh itu restore backup sebenar **belum diuji**.
- Restore rehearsal yang praktikal tanpa projek Supabase kedua ialah Supabase local stack pada mesin operator dengan Docker. Ia tidak mengubah produksi dan tidak mencipta projek awan. Operator masih perlu menyediakan mesin itu, mengambil backup selepas kelulusan, dan menjalankan rehearsal.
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

1. **Backup produksi:** tiada dump diambil. Tiada bukti fail backup, checksum, off-site/encrypted storage atau kandungan sebenar dump.
2. **Restore:** tiada restore sebenar dijalankan. `supabase start` diuji pada direktori sementara dan berhenti sebelum container bermula kerana Docker/Podman tiada; klien `psql`/`pg_dump`/`pg_restore` juga tiada. PGlite tidak boleh memulihkan tiga fail Supabase CLI lengkap bersama Auth/Storage managed schemas.
3. **Kemampuan backup pelan Free:** tidak disahkan di Dashboard. Jangan andaikan backup automatik atau PITR. Dokumentasi Supabase menyarankan projek Free mengeksport data dengan CLI dan menyimpan salinan luar tapak.
4. **DB hidup:** keputusan semasa daripada audit lama ialah snapshot sahaja. Tiada semakan produksi baharu dibuat dalam tugasan ini kerana CTO melarang tindakan terhadap produksi sementara menunggu kelulusan.
5. **RPC/schema live:** migrasi diuji dalam PGlite, bukan project BBK. Tiada migration atau SQL produksi dijalankan.
6. **Storage live:** tiada upload, senarai bucket atau pengesahan URL produksi dilakukan. Bucket dan objek sedia ada tidak diubah.
7. **Auth:** tiada invite, pengguna, tetapan redirect atau login sebenar dibuat.
8. **Import:** mock sahaja; tiada data ditulis ke produksi.
9. **URL imej:** tiada HTTP GET/HEAD ke URL awam/Storage produksi dilakukan. Manifest hanya membuktikan fail sumber setempat sepadan checksum dan berjaya dinyahkod.
10. **Penerbitan dan atribusi:** importer mengekalkan `status: published` pada rekod sumber. Itu bermaksud jangan jalankan `--apply` sehingga keputusan imej, hak penggunaan dan syarat penerbitan di bahagian F/G ditutup.

## E. Arahan backup dan restore yang dicadangkan

### E1. Kaedah backup disyorkan

Gunakan **Supabase CLI `db dump`**, bukan `pg_dump` mentah sebagai pilihan pertama. CLI menjalankan `pg_dump` dengan penapis khusus Supabase; dump mentah boleh memasukkan objek dalaman terurus atau gagal pada kebenaran. Backup disimpan di luar repo, pada volum diluluskan yang disulitkan, dengan akses fail terhad. Fail SQL mengandungi data sensitif (termasuk e-mel dan kemungkinan password hash Auth); jangan commit, upload ke repo awam atau simpan di bucket projek yang sama.

Supabase CLI backup guide semasa menyenaraikan tiga fail: roles, schema, data. `schema.sql` tidak semestinya membawa definisi penuh schema terurus Supabase (`auth`, `storage`); `data.sql` perlu diperiksa untuk memahami baris data yang benar-benar dieksport bagi versi CLI itu. `auth.users` ialah data pangkalan data dan boleh terdapat dalam dump data; anggap fail itu sangat sulit. Customisasi dalam schema terurus, event trigger, Auth settings, API keys, SMTP/OAuth, fungsi Edge dan konfigurasi projek tidak boleh diandaikan dipulihkan hanya dengan tiga dump. Supabase Storage object bytes **tidak** termasuk; metadata DB bukan fail asal.

### E2. Backup selepas kelulusan eksplisit CTO

**Jangan jalankan blok ini sebelum CTO meluluskan pembacaan produksi dan operator dilantik.** Arahan berikut tidak meletakkan password, connection URI, access token atau service key dalam command line. `supabase login` perlu menggunakan keychain sistem operasi; jika CLI akan menyimpan token sebagai fail plaintext kerana keychain tiada, hentikan dan sediakan mesin/keychain yang diluluskan.

Pada mesin operator yang dipercayai, pasang Supabase CLI, Docker dan klien PostgreSQL. Gunakan connect string **Session pooler** jika sambungan terus IPv6 tidak tersedia. Jalankan dalam shell baharu:

```bash
set -euo pipefail
umask 077

PROJECT_REF='mplzoqudbzrevhehghbc'
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_ROOT="$HOME/bbk-secure-backups"   # mesti pada storan disulitkan yang diluluskan
BACKUP_DIR="$BACKUP_ROOT/$STAMP"
CLI_WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/bbk-supabase-cli.XXXXXX")"

install -d -m 700 "$BACKUP_ROOT"
mkdir -m 700 "$BACKUP_DIR"  # gagal jika timestamp/sandaran itu sudah wujud
trap 'rm -rf "$CLI_WORKDIR"' EXIT

# Sediakan config CLI dalam direktori sementara, bukan repo BBK.
(cd "$CLI_WORKDIR" && supabase init)

# Login secara interaktif; jangan tampal token ke command/URL.
supabase login

# Link ke ref yang ditetapkan. Jika CLI meminta DB password, masukkan secara
# interaktif; jangan gunakan --password/-p atau URI yang mengandungi password.
(cd "$CLI_WORKDIR" && supabase link --project-ref "$PROJECT_REF")

# Tiga bahagian logical backup yang disyorkan Supabase.
(cd "$CLI_WORKDIR" && supabase db dump --remote="$PROJECT_REF" \
  --role-only --file "$BACKUP_DIR/roles.sql")
(cd "$CLI_WORKDIR" && supabase db dump --remote="$PROJECT_REF" \
  --file "$BACKUP_DIR/schema.sql")
(cd "$CLI_WORKDIR" && supabase db dump --remote="$PROJECT_REF" \
  --data-only --use-copy \
  --exclude storage.buckets_vectors \
  --exclude storage.vector_indexes \
  --file "$BACKUP_DIR/data.sql")

# Sahkan output tidak kosong dan simpan checksum; jangan paparkan isi SQL.
test -s "$BACKUP_DIR/roles.sql"
test -s "$BACKUP_DIR/schema.sql"
test -s "$BACKUP_DIR/data.sql"
sha256sum "$BACKUP_DIR/roles.sql" "$BACKUP_DIR/schema.sql" "$BACKUP_DIR/data.sql" \
  > "$BACKUP_DIR/SHA256SUMS"
chmod 600 "$BACKUP_DIR"/*
```

**Nota operator:** semak syntax `supabase db dump --help` bagi versi CLI yang dipasang; dokumentasi CLI berubah antara versi utama. Simpan versi CLI, Postgres source version, project ref, UTC, saiz dan checksum dalam change record terkawal. Jangan simpan connection URL/password atau token dalam log. Jika `supabase link`/dump meminta kredensial selain prompt interaktif, jangan tukar kepada argumen command; hentikan dan selesaikan kaedah credential dengan DBA. Pastikan backup benar-benar berada di luar repo (`git status` bersih daripada dump) dan salinan luar tapak boleh dibaca.

### E3. Komponen backup dan hadnya

| Komponen | Logical dump CLI | Perkara perlu diketahui |
|---|---|---|
| Takrif objek pangkalan data pengguna (`public`, jadual, view, index, constraint, function, policy/grant yang disertakan oleh CLI) | `schema.sql` | Periksa fail selepas dump. CLI menapis schema terurus; jangan andaikan setiap customization `auth`/`storage` atau event trigger direkod tanpa bukti dalam fail. |
| Data jadual | `data.sql` | Mengandungi data yang dipilih CLI; treat sebagai PII/rahsia. Pastikan row counts dibandingkan dengan inventori sebelum/senarai checksum backup. |
| Role/grant database yang boleh dieksport | `roles.sql` | Password custom LOGIN role tidak dijamin; sediakan reset credential secara berasingan selepas restore. |
| Rekod Auth dalam PostgreSQL, contohnya `auth.users` | Bergantung pada data dump yang dihasilkan/ditapis versi CLI; Supabase mendokumenkan bahawa data dump boleh merangkumi `auth.users` dan password hashes | Periksa kandungan tanpa mencetak data peribadi. Jangan menganggap Auth Dashboard settings turut dibackup. |
| Metadata Storage dalam pangkalan data | Mungkin wujud dalam data dump mengikut jadual/penapis CLI | Metadata bukan objek fail; simpan inventori dan manifest berasingan. |
| Byte imej/dokumen dalam Storage | **Tidak** | Eksport dan checksum secara berasingan. Pemulihan SQL sahaja tidak menghidupkan fail yang hilang. |
| Auth URL config, signup, provider/OAuth, SMTP, API keys/JWT, Edge Functions, Realtime config, add-ons, Cloudflare Worker/env/DNS, root encryption key | **Tidak dijamin/di luar logical DB dump** | Rekod konfigurasi bukan rahsia secara terkawal dan pulih melalui prosedur operator yang berasingan. Jangan salin rahsia dalam laporan. |
| Backup automatik/PITR Free | **Tidak diandaikan** | Bukti Dashboard diperlukan untuk mengesahkan kelayakan, retention dan restore point; tiada bukti itu dalam tugasan ini. |

Untuk customisasi `auth`/`storage`, gunakan fail migration yang disimpan sebagai source-of-truth serta semakan diff/inventori berasingan. Bagi keadaan semasa, `ensure_rls` dan `public.rls_auto_enable()` mesti ditangkap dalam rekod semakan dan kekal pada restore/release plan; jangan bergantung pada andaian bahawa filtered `schema.sql` memuatkannya.

**Backup byte Storage (berasingan):** audit read-only terdahulu mendapati bucket `newsroom-media` belum wujud dan tiada objek BBK. Jadi tiada bytes BBK untuk disalin dalam keadaan yang direkod itu; sahkan semula selepas kelulusan. Selepas bucket/objek diwujudkan pada masa depan, dan hanya selepas CTO meluluskan konfigurasi Storage, eksport senarai bucket/object metadata dan muat turun bytes ke lokasi disulitkan luar projek. Supabase mendokumenkan endpoint S3-compatible untuk bulk copy; operator boleh guna AWS CLI/rclone dengan profile credential tersimpan selamat, bukan argumen rahsia. Contoh bentuk arahan selepas operator mendapat endpoint/region/profile yang diluluskan:

```bash
aws s3 sync "s3://newsroom-media/" "$BACKUP_DIR/storage/newsroom-media/" \
  --endpoint-url "https://$PROJECT_REF.supabase.co/storage/v1/s3" \
  --region "$AWS_REGION" --profile bbk-supabase-storage
```

Simpan bersama salinan itu manifest `bucket`, `object key`, saiz, MIME/cache metadata yang relevan dan SHA-256 bait setempat. Kunci S3 Storage dibuat melalui Dashboard dan perlu disimpan dalam keychain/credential store yang diluluskan; jangan cipta atau gunakan kunci sekarang. Restore rehearsal bagi bytes perlu ke Supabase local stack/bucket tempatan berasingan; bandingkan jumlah, key dan checksum sebelum menganggapnya pulih. Untuk pemulihan hosted sebenar, jangan `sync` terus ke bucket produksi tanpa inventory/semakan collision dan kelulusan khusus; DB restore sahaja tidak memulihkan bytes.

### E4. Restore rehearsal tanpa projek awan kedua

Persekitaran yang disyorkan ialah **Supabase local stack** pada workstation operator dengan Docker, CLI, `psql` dan ruang cakera mencukupi. Ini instance tempatan, bukan projek awan kedua. Jangan jalankan pada DB produksi. Lakukan selepas backup diluluskan dan checksum disahkan:

```bash
set -euo pipefail
umask 077

RESTORE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bbk-restore-test.XXXXXX")"
trap 'cd /; supabase stop --workdir "$RESTORE_DIR" 2>/dev/null || true; rm -rf "$RESTORE_DIR"' EXIT

(cd "$RESTORE_DIR" && supabase init)
(cd "$RESTORE_DIR" && supabase start)

# psql meminta password local secara interaktif tanpa memasukkannya
# dalam argv atau shell history. Ini bukan credential produksi.

# Semak checksum sebelum restore.
(cd /lokasi/backup/yang/diluluskan && sha256sum -c SHA256SUMS)

# Restore hanya ke localhost Supabase local stack. Jika satu fail gagal,
# --single-transaction + ON_ERROR_STOP membatalkan transaksi; jangan cuba
# membaiki fail backup secara senyap. psql meminta password local secara interaktif.
psql --password --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
  --single-transaction --set ON_ERROR_STOP=1 \
  --file /lokasi/backup/yang/diluluskan/roles.sql \
  --file /lokasi/backup/yang/diluluskan/schema.sql \
  --command 'SET session_replication_role = replica' \
  --file /lokasi/backup/yang/diluluskan/data.sql

# Pemeriksaan asas setempat; tambah row counts yang direkod sebelum dump.
psql --password --host 127.0.0.1 --port 54322 --username postgres --dbname postgres \
  --set ON_ERROR_STOP=1 \
  --command 'SELECT count(*) AS auth_users FROM auth.users;'
```

Gantikan `/lokasi/backup/yang/diluluskan` dengan path sebenar pada mesin operator; jangan masukkan path/rahsia pengguna ke Git. Selepas restore berjaya, bandingkan row counts, objek `public`, grants, functions, policies, RLS flags, extensions dan objek Auth/Storage yang memang dijangka. Jalankan query postflight dalam `PRODUCTION-ACTIVATION-RUNBOOK.md` terhadap **local stack** dan semak `ensure_rls`/function definition. Uji `pg_dump` restore dengan snapshot kosong sahaja belum membuktikan kandungan masa depan boleh dipulihkan; selepas migration dan import yang diluluskan, ambil backup baharu dan ulang restore rehearsal terhadap salinan itu.

**Restore rehearsal sebenar belum boleh dibuat di sandbox ini.** CLI `3.5.0` boleh dijalankan sementara melalui `npx`, tetapi `supabase start` gagal sebelum container bermula dengan `docker: command not found (podman also not found)`; tiada socket Docker atau klien `psql`/`pg_dump`/`pg_restore`. PGlite tidak menyediakan service Auth/Storage penuh atau laluan restore CLI tersebut. Jalan praktikal ialah operator menggunakan workstation/runner terasing yang diluluskan dengan Docker; tiada projek Supabase awan kedua diperlukan. Jika syarat CTO bermaksud restore mesti diuji pada projek hosted tanpa mewujudkan projek kedua, syarat itu tidak boleh dipenuhi tanpa menyentuh produksi; jangan menyebutnya sebagai terbukti.

---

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
| 3. Pemasangan migration | Jalankan hanya `0004_editorial_baseline_hardened.sql` yang hash-nya diluluskan sebagai satu transaksi melalui SQL Editor pada ref yang disahkan. | Transaksi commit tanpa ralat; tiada objek legacy/adopted; setiap objek ialah baseline candidate. Jika gagal, semak transaksi/keadaan dan jangan jalankan rollback secara automatik. |
| 4. Pengesahan jadual/view/RPC/RLS | Jalankan semua query postflight runbook dan uji kontrak RPC dengan identiti Editor dalam persekitaran yang diluluskan. | Semua 10 relasi (7 jadual + 3 view) dan manifest seperti jangkaan; tujuh jadual RLS enabled; enam policy `public` dan empat polisi Storage tepat; view hanya medan dibenarkan; enam fungsi owner/search_path/EXECUTE tepat; kategori seed dan settings singleton tepat. Tiada grant spontan. |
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

1. Tiada backup produksi dengan checksum/retention/restore point yang dibuktikan dan tiada restore rehearsal berjaya.
2. Tooling restore yang diperlukan tiada dalam sandbox; perlu workstation/runner Docker terasing.
3. Finding terdahulu menunjukkan `public.rls_auto_enable()` mempunyai EXECUTE efektif kepada `anon`, `authenticated` dan `service_role`; ia belum diremediasi. `ensure_rls` perlu dikekalkan.
4. Audit lama menemukan output `list_api_keys` mengandungi material credential. Tiada nilai direkod dalam laporan ini; nilai terlibat tidak boleh digunakan semula. CTO/operator keselamatan perlu memutuskan rotasi/revokasi diluluskan dan kemas kini dependent app/environment sebelum pengaktifan.
5. Status sebenar DB/Auth/Storage hari ini belum disahkan semula; snapshot 2026-12-05 bukan keadaan semasa.
6. Auth Site URL/redirect sebelum ini `localhost` dan allow-list kosong; mesti disemak pada hari perubahan.
7. Importer menerbitkan artikel terus, bukan status draf. Syarat imej, atribusi dan deployment belum dibuktikan; dry-run tidak menguji HTTP Storage.
8. Ujian migration hanya PGlite; tiada staging/restore stack sebenar dan tiada local Supabase acceptance E2E.
9. Free plan tidak memberi andaian backup automatik/PITR; jangan gunakan ketiadaan error pada migration test sebagai bukti pemulihan.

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
