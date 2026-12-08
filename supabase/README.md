# BBK Editorial Supabase — status dan operator docs

**Status:** schema editorial fasa kedua telah direkodkan pada projek staging terpencil `xoilwpfffnhzemvftwxs` melalui migration `20261208000000` dan pembetulan bootstrap `20261208010000` (disemak melalui migration history Supabase pada 2026-12-05). Live inspection mendapati akaun Chief Editor, Assistant Chief Editor dan Journalist aktif, tetapi empat polisi Storage `newsroom-media` belum wujud; jangan anggap upload media berfungsi sehingga polisi editor dipasang melalui Dashboard dan diuji. Ini bukan bukti acceptance live lulus: Auth, Worker dan ujian browser masih perlu disahkan melalui `.github/workflows/bbk-editorial-staging-validation.yml`. Production `mplzoqudbzrevhehghbc` belum diubah atau disahkan dan deployment production masih tersekat tanpa secret GitHub yang diperlukan.

## Dokumen autoritatif

- **Runbook aktivasi produksi**: [`PRODUCTION-ACTIVATION-RUNBOOK.md`](PRODUCTION-ACTIVATION-RUNBOOK.md). Inilah arahan operasi semasa, termasuk backup, keputusan staging-optional, remediation `rls_auto_enable`, migration, satu akaun rasmi, Auth URL, acceptance tests dan pemulihan.
- **Audit fungsi terdahulu**: [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md).
- **Migration candidate**: [`candidates/0004_editorial_baseline_hardened.sql`](candidates/0004_editorial_baseline_hardened.sql); jangan apply tanpa approval dan hash verification.
- **Rollback empty-baseline sahaja**: [`candidates/0004_rollback_empty_baseline.sql`](candidates/0004_rollback_empty_baseline.sql).
- **Remediation fail-closed yang belum dijalankan**: [`candidates/rls_auto_enable_fail_closed.sql`](candidates/rls_auto_enable_fail_closed.sql).
- [`PRODUCTION-ACTIVATION-PLAN.md`](PRODUCTION-ACTIVATION-PLAN.md) ialah pointer ke runbook semasa. [`STAGING-VALIDATION-PLAN.md`](STAGING-VALIDATION-PLAN.md) ialah pilihan ujian staging, bukan prasyarat mutlak aktivasi menurut arahan CTO terbaru.

## Ujian lokal

Jalankan `npm run test:migration`. Ia menggunakan PGlite lokal, tiada koneksi Supabase. Suite meliputi migration editorial, polisi/rollback Storage fail-closed dan simulasi fail-closed `rls_auto_enable` dengan DDL berjaya serta fault injection yang sengaja abort DDL. Hasil ini bukan ujian Supabase, Auth, Cloudflare, Security Advisor atau bukti backup/restore sebenar.

## Snapshot projek untuk konteks sahaja

Snapshot read-only terdahulu projek `mplzoqudbzrevhehghbc` merekodkan servis sihat, migration history kosong, schema public tanpa relasi aplikasi, Auth user kosong, tiada bucket Storage BBK, signup disabled, email enabled, auto-confirm disabled, Site URL localhost dan redirect allow-list kosong. Ia bukan inventori live hari aktivasi. Operator mesti ulang preflight read-only dalam runbook dan berhenti jika ada drift.

## Batas sistem

- Candidate baseline mensyaratkan fresh schema dan menolak bucket `newsroom-media` yang sedia ada.
- Migration mengaktifkan RLS secara eksplisit pada jadual editorial; ia tidak mencipta event trigger `rls_auto_enable`.
- App env yang dijangka: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_MEDIA_BUCKET`. Jangan letak service-role key pada app.
- SQL remediation fail-closed memperketat behavior event trigger live. Ia candidate sahaja dan hanya untuk pelaksanaan selepas approval CTO; jangan jalankan sebahagian transaksi.
- Rollback SQL hanya sah untuk keadaan empty/default yang memenuhi guard. Selepas kandungan sebenar wujud, utamakan forward repair atau pemulihan backup/PITR yang diputuskan CTO/DBA; pulihkan object Storage bytes secara berasingan daripada database.
