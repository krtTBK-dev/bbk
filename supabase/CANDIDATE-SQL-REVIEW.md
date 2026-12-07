# Semakan penyelarasan candidate SQL, runbook dan risiko

**Status:** semakan dokumen/byte pada checkout branch semasa sahaja. Tiada SQL produksi dijalankan; tiada hash dianggap sebagai kelulusan. Runbook produksi ialah urutan operasi; dokumen ini merekodkan candidate yang sepadan dengannya dan perubahan tingkah laku yang perlu diterima secara eksplisit.

## Candidate byte semasa

| Peranan | Fail | SHA-256 checkout ini | Saranan |
|---|---|---|---|
| Baseline editorial fresh | `candidates/0004_editorial_baseline_hardened.sql` | `3a522621bc6713473cc8084d94f9a5742b16db104b11cb7fd1a52bd8ea792343` | Candidate fresh-schema sahaja; kekalkan di luar migrations sehingga approval |
| Rollback baseline kosong | `candidates/0004_rollback_empty_baseline.sql` | `3129c41b7196162b98d445963093539900e09c5c6e56abbc19469175f0867317` | Candidate khusus jika guard empty-state lulus; bukan undo umum |
| Remediation event trigger | `candidates/rls_auto_enable_fail_closed.sql` | `63243cbcf2cda933ea08800d3e2a14a6d8d73472a6008d17fbafec095a25f493` | Candidate semasa untuk semakan CTO; jangan gunakan snippet grant-only lama |

Hash lama yang tercatat dalam versi terdahulu runbook/staging plan ialah `bea4c19…`, `e83c0c3…`, dan `b401171…`; semua berbeza daripada byte checkout semasa. Bagi rollback, digest sumber `HEAD` sama dengan digest checkout semasa (`3129c41…`), jadi hash terdahulu runbook tidak mengesahkan fail yang ada. Baseline juga berbeza daripada sumber `HEAD` pada header keselamatan: staging dinyatakan pilihan, dan gate isolated rehearsal/read-only preflight/backup/hash/security dinyatakan. Remediation semasa menambah precondition MD5 badan fungsi dan ACL yang dinormalisasi; perubahan ini substantif kepada guard, bukan usaha mengubah hash untuk mendapatkan approval. **Jangan luluskan berdasarkan nombor hash lama atau nombor baharu sahaja.** Reviewer/operator mesti mengira semula hash pada artifact release yang betul, membaca keseluruhan SQL, merekod resolusi komen dan memperoleh approval baharu untuk byte tepat. Runbook dan staging plan kini dipautkan kepada hash checkout semasa.

## Perbandingan tingkah laku dengan runbook

### Baseline `0004_editorial_baseline_hardened.sql`

- Memerlukan schema awam fresh; ia tidak menggabungkan chain legacy `0001/0002`. Menolak mengambil alih bucket `newsroom-media` sedia ada. Transaksi memasang jadual kategori, artikel, media, review, roles, site-content dan install manifest; seed hanya kategori/site settings awal, bukan berita KRT.
- Mengaktifkan RLS pada setiap jadual; menyekat `CREATE` awam/API roles; memberi grants minimum untuk view/RPC yang memang diperlukan. Public view hanya mendedahkan artikel published/due/non-deleted melalui projection yang menapis fields dalaman; site-content view menapis pengumuman tidak aktif. RPC `SECURITY DEFINER` melakukan semakan identiti editor dan operasi article+review secara atomik. `anon` boleh SELECT view awam, bukan jadual editorial. Authenticated tanpa role editor tidak patut mendapat bacaan/tulisan private. Storage bucket public-read hanya untuk imej; penulisan/padam terhad kepada Chief Editor melalui Storage policies.
- Risiko/impak: policy/RLS/grant tersalah drift boleh membocorkan field atau menghalang editor; definer RPC ialah sempadan keistimewaan yang mesti terus diuji. Ia menambah data seed taxonomy/site settings tetapi bukan berita rasmi. Jika transaksi gagal sebelum commit, SQL mengandungi `BEGIN/COMMIT`; sahkan state sebelum retry. Preflight fresh-state dan bukti audit mesti dipenuhi—jangan menyesuaikannya untuk schema yang telah berubah.

### Rollback `0004_rollback_empty_baseline.sql`

- Runbook menghadkannya kepada baseline tepat yang dicipta candidate, tiada artikel/review/media objek, tiada perubahan site settings, serta role/bucket/policy definitions/OID dan manifest sama dengan jangkaan. Ia fail-closed apabila ekspresi `USING`/`WITH CHECK`, role grant, objek bucket atau policy identity berbeza.
- Jika lulus, ia memadam editorial role rows dan policies, bucket `newsroom-media`, views, RPC dan jadual, termasuk semua isi jadual tersebut; ia mengekalkan `auth.users` tetapi **bukan** semua konfigurasi Auth atau bytes Storage. Oleh itu ia tetap operasi destruktif schema/data dan hanya sesuai untuk baseline kosong yang telah disahkan. Selepas kandungan/editorial media sebenar wujud: jangan jalankan; gunakan forward-fix atau restore terancang. Restore DB boleh membuang transaksi selepas restore point; bytes object-storage mesti dipulihkan berasingan.

### `rls_auto_enable_fail_closed.sql` dan `ensure_rls`

- Audit live baca sahaja mendapati `public.rls_auto_enable()` ialah `SECURITY DEFINER`, owner `postgres`, `search_path=pg_catalog`, MD5 badan `c44fb229ea8a6b0afd04a0a33261c16c`; `ensure_rls` enabled dan bergantung padanya untuk tag `CREATE TABLE`, `CREATE TABLE AS`, `SELECT INTO`. Effective EXECUTE sebelum remediation termasuk `PUBLIC`, `anon`, `authenticated`, `service_role`, selain owner. Tiada bukti perlu RPC/API terus.
- Candidate ini menolak perubahan identity/body/ACL/owner/security metadata/trigger sebelum apa-apa penggantian, menggantikan catch-and-log dengan lookup ketat, enable RLS dan post-verification tanpa menelan exception, revoke EXECUTE daripada `PUBLIC` serta tiga API roles, lalu mengesahkan owner dan trigger masih wujud. Semua operasi berada dalam satu transaksi; mismatch/failure dijangka rollback.
- Behavioral change yang penting: mana-mana DDL yang mencetuskan `ensure_rls` pada jadual `public` akan gagal secara atomik jika fungsi tidak dapat mengenal pasti jadual atau mengesahkan RLS. Ini menguatkan fail-closed, tetapi berpotensi menghentikan migration/tooling yang sah dan memerlukan forward repair. Fungsi/event trigger tidak dibuang/dimatikan. Candidate tidak mengubah RLS/grants baseline itu sendiri.
- ACL guard menggunakan array ACL item yang disusun untuk elak bergantung pada susunan teks `proacl`; rehearsal PGlite berjaya pada fixture yang sepadan. Perbezaan grantor/ACL yang tidak sama dengan audit akan sengaja menolak remediation, bukan cuba membetulkannya secara automatik.
- Dokumen audit terdahulu mengandungi snippet grant-only yang tidak mengubah body swallow-error. Ia kini ditandakan lapuk; `candidates/rls_auto_enable_fail_closed.sql` ialah satu-satunya candidate yang dirujuk runbook. Jangan jalankan snippet lama.

## Recovery dan keputusan

Belum ada bukti Dashboard untuk masa/ID snapshot, retention/PITR window, restore control, operator restore, rehearsal, atau eksport bytes Storage yang boleh disahkan. Status pemulihan sebenar ialah **BELUM DISAHKAN**; jangan menyebut SQL/Git copy, backup DB, atau PGlite sebagai bukti restore. Ikuti seksyen backup/recovery bernombor dalam `PRODUCTION-ACTIVATION-RUNBOOK.md`: dokumentasikan bukti DB restore secara berasingan daripada manifest+checksum Storage bytes. Projek Supabase aktif/sihat tidak membuktikan backup boleh dipulihkan.

**Keputusan disyorkan kini: NO-GO.** Kekalkan candidate/hash di atas sebagai versi semakan semasa sahaja. Gates masih termasuk independent full-SQL review, approval hash/risiko function remediation, bukti backup/restore DB dan Storage yang berasingan, fresh read-only preflight, Security Advisor follow-up, release/config/browser acceptance dan keputusan CTO. Staging bukan prasyarat mutlak; ia bukan alasan untuk melangkau gates.
