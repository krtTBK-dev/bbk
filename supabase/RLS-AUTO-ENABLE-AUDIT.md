# Audit read-only `public.rls_auto_enable()` — Supabase BBK

**Target:** `mplzoqudbzrevhehghbc`  
**Kaedah:** SELECT katalog read-only melalui integrasi Supabase. Tiada DDL, DML, perubahan ACL, trigger, function, Auth, bucket atau Cloudflare dilakukan.  
**Keputusan:** function diperlukan oleh event trigger `ensure_rls`; jangan buang. Direct EXECUTE API roles tidak diperlukan dan remediation berasaskan bukti disediakan di bawah untuk approval CTO sahaja.

## Definisi dan metadata yang ditemui

Satu overload sahaja: `public.rls_auto_enable()`; return `event_trigger`; bahasa `plpgsql`; owner `postgres`; `SECURITY DEFINER`; `search_path=pg_catalog`.

Definisi yang dibaca melalui `pg_get_functiondef` mengandungi aliran berikut: fungsi iterasi hasil `pg_event_trigger_ddl_commands()` yang tag DDL-nya `CREATE TABLE`, `CREATE TABLE AS` atau `SELECT INTO`, dan objeknya table/partitioned table. Ia memproses objek dalam schema `public`, memperoleh nama relasi daripada katalog, lalu menjalankan `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`. Ralat dalam operasi itu ditangkap (`WHEN OTHERS`) dan dilog, tidak dipropagasikan. Tiada DDL atau invocation dibuat semasa audit.

### Effective EXECUTE ACL semasa

Database ACL `proacl` yang dibaca:

```text
= X/postgres
postgres = X/postgres
anon = X/postgres
authenticated = X/postgres
service_role = X/postgres
```

`X` ialah EXECUTE. `has_function_privilege` mengesahkan `anon=true`, `authenticated=true`, `service_role=true`; owner `postgres` juga boleh execute. Grant ke `PUBLIC` bermakna hak turut diwarisi role API walaupun tiada grant langsung.

## Pemanggil dan keperluan

Catalog dependency dan event trigger yang ditemui:

- Event trigger `ensure_rls`; event `ddl_command_end`; enabled code `O` (origin/enabled).
- Pemilik event trigger: `postgres`.
- Tags: `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`.
- Ia menunjuk `public.rls_auto_enable()`; tiada trigger pada jadual (table triggers) yang menggunakan fungsi ini.
- Carian source `pg_proc` tidak menemukan badan function/procedure lain yang menyebut `rls_auto_enable`; catalog dependency yang didapati ialah event trigger di atas.

Fungsi ini masih diperlukan **sebagai sasaran event trigger**: ia mengaktifkan RLS pada jadual baharu di `public` yang diwujudkan melalui tag DDL tersebut. Tiada bukti ia diperlukan sebagai RPC/API function. Event trigger dibuat dan dimiliki `postgres`, jadi tiada keperluan memberi EXECUTE langsung kepada `anon`, `authenticated` atau `service_role` untuk event trigger berfungsi.

**Catatan risiko body:** jika `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` gagal, blok `WHEN OTHERS` hanya menulis log dan menelan exception; DDL asal boleh terus selesai. Ini tidak diubah dalam remediation grant ini dan patut disemak berasingan sebelum menganggap trigger sebagai jaminan fail-closed.

## Remediation yang dicadangkan — belum dijalankan

The earlier grant-only SQL below was an incomplete proposal: it did not correct the swallowed RLS-operation errors and did not guard the function body/initial ACL. Do not execute that older snippet. The sole current SQL candidate is [`candidates/rls_auto_enable_fail_closed.sql`](candidates/rls_auto_enable_fail_closed.sql), with the current-checkout SHA-256 recorded in [`PRODUCTION-ACTIVATION-RUNBOOK.md`](PRODUCTION-ACTIVATION-RUNBOOK.md).

That candidate preserves `public.rls_auto_enable()` and the enabled `ensure_rls` event trigger; preflights the audited body MD5, normalized initial ACL, owner, `SECURITY DEFINER`, fixed search path, overload count, and trigger metadata; replaces swallowed errors with strict catalog lookup, RLS enablement, and post-verification that propagate failures; and revokes EXECUTE from `PUBLIC`, `anon`, `authenticated`, and `service_role`, while retaining owner execution. Any mismatch or DDL failure aborts the transaction. This intentionally changes behavior: a public-table DDL event will now fail atomically if the trigger cannot identify/enable/verify RLS, potentially blocking legitimate schema changes until repaired. It does not disable or remove `ensure_rls`.

This candidate is not approved or executed. CTO/operator must review the complete SQL and hash, confirm the exact live state and recovery path, and approve the change before execution.

### Status Security Advisor

- `anon_security_definer_function_executable`: **underlying condition disahkan wujud** melalui effective privilege dan `proacl`; belum dibaiki.
- `authenticated_security_definer_function_executable`: **underlying condition disahkan wujud** melalui effective privilege dan `proacl`; belum dibaiki.
- Dashboard Security Advisor tidak di-query/refreshed dalam pemeriksaan ini. Status paparan warning selepas remediation belum boleh diketahui kerana remediation belum dijalankan. Selepas kelulusan dan pelaksanaan oleh operator, refresh Advisor dan rekod keputusan; jangan menandakan tertutup lebih awal.

## Simulasi lokal

`npm run test:migration` menambah rehearsal PGlite: beri EXECUTE awal kepada API roles, revoke akses itu, sahkan hanya owner masih execute dan event trigger masih mengaktifkan RLS apabila role authenticated membuat DDL. Ini **simulasi lokal PostgreSQL**, bukan eksekusi atau ujian fungsi live Supabase.
