# Runbook: GitHub Actions hosted Ubuntu backup/restore rehearsal

**Status: disediakan sahaja — belum dijalankan, belum diuji pada runner GitHub, dan belum disambungkan ke Supabase.**

Workflow manual yang disediakan:

- `.github/workflows/bbk-supabase-backup-restore.yml`
- `scripts/ci/supabase-backup-restore-rehearsal.sh`
- `scripts/ci/assert-bbk-local-postflight.sql`

Workflow hanya mempunyai `workflow_dispatch`; job dihadkan kepada ref `main`, memerlukan frasa pengesahan dan menggunakan GitHub Environment `bbk-backup-restore-approval`. Ia tidak menulis kepada remote DB. Semua restore dan candidate migration diarahkan ke Supabase Local Stack sementara. **Jangan jalankan sebelum CTO meluluskan backup baca sahaja ini dan pemilik repo menyediakan environment/credential yang dihuraikan di bawah.** Kelulusan untuk menjalankan backup baca sahaja bukan kelulusan migrasi atau perubahan produksi.

## Perlindungan dan skop

1. `permissions: contents: read`; tiada permission tulis kandungan repo, token Supabase, `service_role` key, ataupun Supabase access token digunakan.
2. Tiada trigger push, pull request, schedule, `repository_dispatch` atau `workflow_call`.
3. Job hanya berjalan jika `github.ref == refs/heads/main`, input confirmation tepat, dan job melepasi deployment protection pada Environment `bbk-backup-restore-approval`.
4. Environment rahsia mesti mengandungi DB URI peranan bacaan sahaja. Jangan letak URI di repository/org-level secret. `BBK_REHEARSAL_GATE` menghalang job tersilap berjalan jika Environment belum disediakan.
5. Audit `psql` jauh menetapkan `PGOPTIONS='-c default_transaction_read_only=on'` dan hanya menjalankan query baca. Namun, semakan sumber Supabase CLI `3.5.0` mendapati ketiga-tiga skrip dump menggunakan `pg_dump --role "postgres"` atau `pg_dumpall --role "postgres"`. `bbk_backup_reader` guard menolak role membership `postgres`; oleh itu CLI dump dan strict read-only role **tidak serasi dalam versi reka bentuk ini**. Jangan provision secret atau melonggarkan guard. `PGOPTIONS` juga tidak terbukti dihantar kepada tool-container CLI.
6. Backup dump SQL disimpan sementara pada runner ephemeral dengan `umask 077`, dimasukkan ke archive dan disulitkan menggunakan `age` **sebelum** artifact upload. Artifact hanya menerima fail `.age`, checksum ciphertext dan `result.json` yang tidak mengandungi data jadual/URI/kunci.
7. Artifact retention ditetapkan tujuh hari. Repo BBK adalah public; anggap nama artifact, saiz dan ciphertext boleh dilihat umum. Tanpa private age identity, payload sepatutnya tidak boleh dibaca. Jangan gunakan semula age identity untuk sistem lain.
8. `actions/checkout@v4` dan `actions/upload-artifact@v4` dipin kepada commit SHA yang telah disemak dalam sesi penyediaan. Supabase CLI dipin `3.5.0`; runner `ubuntu-24.04` masih imej hosted yang diurus GitHub.
9. Local Stack menggunakan direktori projek dan volume sementara yang baharu. `supabase stop --no-backup` dipanggil pada cleanup; VM GitHub runner juga ephemeral.
10. Kegagalan mana-mana audit, restore, perbandingan, postflight, Storage gate atau enkripsi menyebabkan job gagal. Jika tiga dump berjaya tetapi restore gagal, workflow cuba tetap menyulitkan dump untuk artifact supaya kegagalan rehearsal tidak memadam hasil backup. Cleanup memadam direktori plaintext secara best-effort selepas artifact upload; ini bukan secure erase pada media runner.

## GitHub repository setup — perlu dibuat oleh owner/admin

Tetapan Actions/secrets repo tidak dapat disahkan semasa penyediaan (`403 Resource not accessible by integration`). Repo telah disahkan public, default branch `main`; tiada andaian dibuat bahawa permission atau secrets telah disediakan.

1. Di **Settings → Environments**, cipta environment tepat `bbk-backup-restore-approval`.
2. Tetapkan **Required reviewers** kepada CTO/pemilik operasi yang diluluskan; aktifkan **Prevent self-review**; nyahaktifkan bypass pentadbir jika polisi repo membenarkannya. Hadkan deployment branch kepada `main`.
3. Dalam Environment itu sahaja, tambah secret `BBK_REHEARSAL_GATE` dengan nilai tepat `BBK-CTO-APPROVED-ENVIRONMENT`. Ia ialah sentinel untuk menolak run tanpa konfigurasi environment; kelulusan reviewer tetap diperlukan.
4. Tambah secret Environment `BBK_SUPABASE_DB_URL` (spesifikasi di bawah). Jangan cipta repository-level secret dengan nama sama.
5. Tambah Environment variable `BBK_PROJECT_REF` bernilai `mplzoqudbzrevhehghbc` dan `BBK_BACKUP_AGE_RECIPIENT` bernilai recipient public age key yang diluluskan.
6. Semak semula Environment reviewers, branch rule, sentinel dan lokasi secret sebelum sebarang dispatch. Nama Environment dalam YAML tidak membuktikan bahawa required reviewers sudah diset.

## Credential DB — jangan sediakan tanpa kelulusan

`BBK_SUPABASE_DB_URL` dijangka URI Supabase **Session Pooler** melalui TLS:

- username bentuk: `bbk_backup_reader.mplzoqudbzrevhehghbc`
- database: `postgres`
- port: `5432`
- `sslmode=require` atau `sslmode=verify-full`
- password URL-encoded, disimpan hanya sebagai Environment secret.

Jangan gunakan `postgres`, `service_role`, JWT service-role, atau Supabase personal/access token. Peranan `bbk_backup_reader` belum diwujudkan dan tidak patut diwujudkan tanpa kelulusan DBA/CTO. Jangan simpan password/URI di log atau run output.

### Penemuan privilege daripada sumber CLI (blocker)

Sumber rasmi Supabase CLI tag `v3.5.0` bagi `pg-dump.scripts.ts` menunjukkan schema dan data pipeline menjalankan `pg_dump --role "postgres"`; role pipeline menjalankan `pg_dumpall --roles-only --role "postgres" --no-role-passwords`. `--role postgres` menyebabkan klien PostgreSQL meminta `SET ROLE postgres`. Login perlu mempunyai keahlian/kuasa untuk bertukar kepada role tersebut. Skrip tempatan pula mensyaratkan `current_user = bbk_backup_reader` dan menolak membership `postgres`. Maka **role strict-read-only yang dimaksudkan tidak boleh menjalankan arahan CLI ini sebagaimana skrip ditulis**; dump roles ialah arahan pertama yang akan gagal. Ini disimpulkan daripada source code, bukan ujian terhadap database.

Keperluan baca biasa bagi `pg_dump` termasuk `CONNECT` pada database, `USAGE` pada schema dan bacaan (`SELECT`) untuk semua jadual/sequence yang dieksport serta akses katalog. Data dump CLI v3.5.0 turut boleh merangkumi data `auth` dan metadata `storage` (schema tersebut tidak dikecualikan dalam data pipeline), jadi skop bacaan lebih luas dan mengandungi data sangat sensitif. Dengan RLS, kelengkapan semua baris mungkin memerlukan table ownership/BYPASSRLS atau kaedah lain yang belum disahkan. `pg_dumpall --no-role-passwords` mengelakkan pembacaan role password hash, tetapi ia tidak mengatasi `--role postgres` yang CLI tambahkan.

Tiada senarai privilege yang boleh menjadikan `bbk_backup_reader` serasi dengan pipeline stock sambil kekal tanpa kuasa `postgres`; pemberian membership `postgres` akan membatalkan objektif minimum-privilege dan skrip semasa sendiri menolaknya. **Jangan tambah membership/BYPASSRLS/grant tambahan.** Sebelum pelaksanaan, reka semula panggilan dump yang tidak memaksa `--role postgres`, tentukan skop objek yang benar-benar perlu dibackup, dan buktikan dengan sumber lokal/fixture tanpa credential produksi.

## Kunci enkripsi dan pemulihan

1. Key custodian menjana age identity di luar repo dan GitHub Actions; simpan private identity dalam password manager/HSM/offline backup yang diluluskan. Jangan tambah private key ke runner, GitHub secret, repo, artifact atau log.
2. Masukkan hanya recipient public key sebagai `BBK_BACKUP_AGE_RECIPIENT` Environment variable.
3. Artifact ciphertext tidak boleh dipulihkan oleh workflow. Custodian muat turun `.age` dan `.sha256` daripada run yang diluluskan, sahkan checksum ciphertext dahulu, kemudian decrypt **pada host terkawal/offline**:

   ```sh
   sha256sum --check bbk-db-backup-RUN_ID.tar.gz.age.sha256
   age --decrypt --identity /path/secure/age-identity.txt \
     --output bbk-db-backup-RUN_ID.tar.gz \
     bbk-db-backup-RUN_ID.tar.gz.age
   tar -tzf bbk-db-backup-RUN_ID.tar.gz
   ```

4. Manifest checksum dalaman (`SHA256SUMS`) berada dalam archive. Selepas decryption, ekstrak hanya pada volum disulitkan yang dibenarkan, kemudian jalankan `sha256sum --check SHA256SUMS` dalam direktori kandungan archive.
5. Perlu ada **ujian pemulihan kunci offline** yang dicatat oleh custodian sebelum CTO menerima run sebagai backup yang boleh dipulihkan. Workflow hanya mengesahkan ciphertext dibuat; ia tidak mempunyai private key dan tidak membuktikan ciphertext boleh didekripsi.
6. Artifact Actions 7 hari ialah bukti rehearsal sementara, bukan penyimpanan backup jangka panjang/offsite. Sebelum polisi retensi dipersetujui, jangan menganggap artifact sebagai salinan pemulihan rasmi.

## Aliran database yang dijadualkan (belum dijalankan)

1. Preflight sahkan project ref tepat, format session-pooler URI, `ensure_rls` dan `public.rls_auto_enable()` berpadanan fingerprint yang telah disemak. Sebarang drift menghentikan kerja sebelum dump.
2. Query jauh merekod katalog `public`, fungsi, polisi dan event trigger serta kiraan `storage.objects`; tiada kandungan jadual atau `auth.users` dibaca oleh query audit ini.
3. Tiga dump berasingan:
   - `roles.sql` — Supabase CLI `db dump --role-only`.
   - `schema.sql` — schema yang CLI eksport; Supabase CLI mengecualikan schema terurus dan menapis event trigger.
   - `data.sql` — `--data-only --use-copy`, mengecualikan `storage.buckets_vectors` dan `storage.vector_indexes`.

   Dalam source CLI `v3.5.0`, data pipeline tidak mengecualikan schema `auth` dan `storage` secara umum; ia boleh mengandungi `auth.users` (PII/password hash) dan metadata baris Storage. Anggap semua dump sebagai data sangat sensitif. Storage bytes objek tidak disimpan oleh SQL dump. `roles.sql` menggunakan `--no-role-passwords`, jadi password login role tidak boleh dipulihkan daripada fail ini.
4. Periksa semula fingerprint sumber selepas dump; perubahan katalog ketika dump menjadikan audit gagal.
5. Pulihkan ketiga dump ke Postgres Supabase Local Stack sementara menggunakan `psql --single-transaction`, roles → schema → data. Fungsi `public.rls_auto_enable()` yang wujud dalam schema dump dan satu fixture reviewed `ensure_rls` hanya dipasang pada local stack selepas fingerprint remote sepadan. Supabase CLI memang menggugurkan event trigger dari schema dump; workflow tidak menganggap trigger itu pulih secara automatik.
6. Bandingkan fingerprint katalog sumber dengan local restore sebelum migration candidate.
7. Jalankan `rls_auto_enable_fail_closed.sql` kemudian `0004_editorial_baseline_hardened.sql` hanya pada Local Stack. Hash file mesti sama dengan hash yang ditanam dalam skrip; hash mismatch menghentikan ujian.
8. `assert-bbk-local-postflight.sql` mengesahkan jadual, view, RLS, fungsi dan metadata keselamatan fungsi, nama polisi `public`/Storage, metadata bucket, seed kategori, manifest install dan status `ensure_rls`.
9. Dump, fingerprint/metadata dan keputusan status dimasukkan ke archive, disulitkan dengan age; hanya ciphertext/checksum/status selamat dimuat naik sebagai artifact.

## Storage — laluan berasingan dan had semasa

Bytes objek Supabase Storage **tidak** termasuk dalam tiga dump database. Workflow merekod kiraan `storage.objects` sebagai semakan berasingan dan menandakan `pass_empty_zero_object_bytes_to_copy` hanya jika kiraan tepat sifar. Ia sengaja gagal jika ada objek, kerana eksport bytes, metadata objek, muat naik ke Local Storage dan checksum selepas restore belum diimplementasi atau diuji dalam workflow ini.

Oleh itu:

- Jika run yang diluluskan membuktikan sifar objek, laluan Storage dilaporkan sebagai **empty/no-op**, bukan bukti backup bytes sebenar.
- Jika satu atau lebih objek ditemui, job gagal dan status membezakan Storage non-empty daripada kejayaan. Jangan anggap database dump atau manifest imej setempat sebagai Storage backup.
- Sebelum Storage non-empty boleh disokong, perlu kelulusan tambahan untuk reka bentuk object export/read-only credential, pemeliharaan metadata serta MIME/cache headers, pemulihan ke bucket Local Stack, perbandingan inventory dan checksum bytes. Gunakan laluan berasingan daripada SQL dump dan kekalkan artifact encrypted.
- Storage bucket metadata/custom policy mungkin berada dalam schema terurus yang CLI tidak dump. Candidate 0004 mencipta bucket tempatan `newsroom-media` semasa rehearsal, tetapi ini bukan pemulihan metadata produksi.

## Kriteria penerimaan run (selepas kelulusan sahaja)

Jangan laporkan “backup/restore berjaya” melainkan semua berikut dibuktikan dalam GitHub run dan direkodkan bersama run ID:

- ref dan gate mengesahkan BBK; reviewer environment meluluskan run;
- dump roles/schema/data tidak kosong, checksum dalaman lulus selepas offline decrypt;
- audit sumber kekal sama sebelum/selepas dump;
- local restore dan fingerprint sumber/local lulus;
- remediation + candidate 0004 hanya lulus pada Local Stack, SQL postflight lulus;
- Storage kiraan sifar (atau laluan bytes berasingan yang diluluskan/diimplementasi kemudian);
- ciphertext checksum dan decryption offline oleh key custodian lulus;
- semakan log tidak menemukan URI, credential atau plaintext dump;
- artifact retention/offsite policy dan custodian key recovery diterima CTO.

Laporan run yang mempunyai restore/postflight gagal tetapi backup ciphertext berjaya hanya boleh menyatakan: **dump dibuat dan disulitkan; rehearsal restore gagal**. Jangan labelkan ia backup yang telah diuji pulih.

## Arahan operator — bukan arahan untuk dijalankan sekarang

1. Dapatkan kelulusan CTO/DBA bertulis untuk snapshot DB baca sahaja, skop data, masa dan custodian.
2. Sahkan status Environment, readonly credential, age public recipient/private recovery dan retensi artifact.
3. Di GitHub UI: **Actions → BBK manual Supabase backup and local restore rehearsal → Run workflow** pada branch `main`; masukkan `BBK-READONLY-BACKUP-LOCAL-RESTORE` dan rujukan kelulusan. Reviewer Environment perlu meluluskan.
4. Pantau hanya status output yang disaring. Jangan aktifkan debug/trace dan jangan muat turun artifact ke peranti yang tidak diluluskan.
5. Custodian melengkapkan checksum/decrypt offline dan mengeluarkan rekod bukti berasingan kepada CTO.
6. Jangan jalankan production migration, importer, Auth/Storage change, `supabase db push`, deploy atau tindakan `workflow_dispatch` lain sebagai sebahagian run ini.

## Bukti semasa penyediaan dan perkara belum dibuktikan

- Workflow dan skrip disediakan pada branch kerja sahaja; tiada remote repo push, dispatch, produksi connect, backup, restore atau deploy dibuat.
- GitHub repo disahkan public dan default branch `main`.
- Tetapan Actions/secrets tidak dapat diperiksa: API dan `gh secret list` pulang `403 Resource not accessible by integration`. Kehadiran environment, secrets, reviewers dan permission Actions belum disahkan.
- Supabase CLI `3.5.0`, `db dump --help`, `storage cp --help` dan `init` pernah disemak tanpa produksi. Local Stack rehearsal dalam sandbox tidak dapat dimulakan kerana Docker/Podman tiada. Ini bukan bukti workflow berjalan pada GitHub hosted runner.
- Workflow belum dilint/diuji dalam GitHub. Tiada bukti database credential role wujud, pg_dump berjaya dengan role minimum, trigger restore fixture diterima atau backup boleh dipulihkan.
- Storage non-empty bytes export/restore **belum disokong**. Data dump boleh membawa `auth.users` dan metadata Storage, tetapi restore keserasian Auth/Storage serta Auth provider/configuration belum diuji. `roles.sql` tidak membawa password role.
- Semakan statik semasa tidak menjamin aksi CLI ataupun GitHub Environment terset dengan betul. Tiada kelulusan CTO dianggap telah diberi.

## Rujukan teknikal (reka bentuk sahaja)

- [Supabase CLI `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump) — peranan, schema/data dan pilihan eksklusi.
- [Supabase CLI v3.5.0 dump scripts](https://github.com/supabase/cli/blob/v3.5.0/apps/cli/src/command-internal/pg-dump.scripts.ts) dan [environment builder](https://github.com/supabase/cli/blob/v3.5.0/apps/cli/src/command-internal/pg-dump.env.ts) — semakan statik `--role postgres`, `--no-role-passwords` dan schema filter. Ini bukan ujian koneksi.
- [PostgreSQL `pg_dumpall`](https://www.postgresql.org/docs/current/app-pg-dumpall.html) — makna `--no-role-passwords` dan akses katalog.
- [Supabase automated backups with GitHub Actions](https://supabase.com/docs/guides/deployment/ci/backups) — tiga dump dan restore rehearsal; dokumentasi turut menerangkan risiko backup plaintext.
- [Supabase platform backups](https://supabase.com/docs/guides/platform/backups) — database backup tidak menggantikan salinan bytes objek Storage.
- [GitHub-hosted runners](https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners/about-github-hosted-runners) — VM hosted dan kitar hayat runner.
- [GitHub Actions secrets](https://docs.github.com/en/actions/concepts/security/secrets) dan [deployment environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) — skop secrets dan reviewer gate.
- [GitHub workflow events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch) — `workflow_dispatch` memerlukan workflow pada default branch dan boleh memilih ref; condition dalam YAML ialah tambahan, bukan pengganti Environment protection.
- [GitHub Actions repository settings and retention](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository) — polisi retention artifact/log.


## Addendum — default-branch and credential compatibility recheck (2026-12-11)

The GitHub default branch `main` currently lacks this workflow file and the required `scripts/ci/supabase-backup-restore-rehearsal.sh` / `scripts/ci/assert-bbk-local-postflight.sql` dependencies. The same files exist only on `bbk-mvp-staging`, while this workflow is explicitly gated to run on and check out `main`. It is therefore not currently runnable as a production backup operation.

The planned `bbk_backup_reader` credential is also incompatible with stock Supabase CLI v3.5.0 dump commands that specify `--role postgres`. Keep the strict read-only credential check; do not add postgres membership, BYPASSRLS or broader grants to make the stock command pass. Redesign and locally rehearse the dump mechanism first.

**Status:** do not dispatch or promote this workflow yet. No production backup, database restore, Storage object-byte export, or production SQL was performed.
