# Fasa 4 — pelan validasi Supabase staging

## Keputusan semasa: BLOCKED / belum ada staging

Pemeriksaan senarai projek Supabase yang boleh dicapai pada 2026-12-05 memulangkan **satu projek sahaja**: `mplzoqudbzrevhehghbc` (`krtTBK-dev's Project`, `ap-northeast-2`, ACTIVE_HEALTHY). Itu projek produksi yang dilarang untuk fasa ini. Tiada projek staging berasingan ditemui.

Tiada projek baharu/branch dicipta, tiada SQL dijalankan, tiada akaun atau tetapan Auth diubah, dan tiada deploy dibuat. Jangan gunakan `create_project`, `create_branch`, `create_migration`, `execute_query`, atau `push_branch` sehingga prasyarat dan kebenaran pemilik projek jelas. Khususnya, jika staging memerlukan pelan berbayar, dapatkan kelulusan pemilik dahulu; jangan cuba bypass sekatan pelan melalui branch/projek lain.

## Hash calon yang akan diuji

Hash SHA-256 fail pada workspace semasa:

- Migration `candidates/0004_editorial_baseline_hardened.sql`: `e33f05baa23da19e90e4c0b41740355370b59cf68da80146a9e4e3f575472e56`
- Rollback `candidates/0004_rollback_empty_baseline.sql`: `1cb7e306a147a148581d640ba362890ff1e64d674e2583940a04fdb80d9ab774`

Hash dihitung daripada byte calon semasa pada 2026-12-05. Kira semula sebelum sebarang staging/produksi; perubahan selepas hash ini membatalkan bukti terdahulu.

## Pilihan terkawal jika staging khusus belum tersedia

Tiada satu pun pilihan di bawah dijalankan; semuanya memerlukan keputusan/kelulusan CTO sebelum sebarang perubahan DB produksi.

1. **Utamakan Supabase database branch daripada projek sedia ada** hanya jika branching sudah tersedia pada pelan semasa tanpa kos/upgrade dan CTO meluluskan penciptaan branch. Branch itu mesti mempunyai database/API/Auth berasingan yang disahkan (jangan andaikan Auth terasing); target ref bukan `mplzoqudbzrevhehghbc`; tidak pernah push/merge branch ke parent. Jika fungsi memerlukan entitlement/plan berbayar, berhenti dan minta kelulusan kos — jangan cuba bypass.
2. **Pilihan terhad: schema scratch dalam DB produksi** hanya dengan kelulusan CTO bertulis yang menyatakan SQL tepat, tempoh, operator, backup dan prosedur cleanup. Ia perlu menggunakan schema/identiti test berasingan, tanpa `auth.users`, tanpa Storage bucket, tanpa mengubah Auth/REST schema exposure. Kandidat 0004 mensasarkan `public`/`storage` dan JWT Auth sebenar; memindah/menamakan semula objek akan menguji salinan yang diubah, bukan migration final. Oleh itu ini hanya boleh jadi pemeriksaan PostgreSQL/RLS terhad dan **tidak** membuktikan PostgREST, login, media Storage, redirects, browser persistence atau kelayakan produksi.
3. Jika tiada branch terasing tanpa kos, kekalkan ujian PGlite/regression dan tunggu approval/persediaan staging; jangan jadikan production `public` sebagai sandbox secara automatik. PGlite menunjukkan kemajuan kod tetapi tidak menutup release gate.

## Keperluan untuk membuka gate

1. Projek Supabase staging **berasingan**, ref yang bukan `mplzoqudbzrevhehghbc`, projek kosong atau disposable, dan akses operator kepada Database/Auth/REST. Pemilik perlu mencipta projek itu atau memberi kebenaran jelas untuk tindakan yang mungkin berbayar. Jangan clone/sentuh produksi.
2. Identiti test khusus staging untuk anonymous, user authenticated biasa, Ketua Editor staging dan akaun kedua; alamat e-mel di bawah kawalan pemilik atau mail sink staging. Jangan guna akaun rasmi produksi. Tiada kata laluan dikongsi/ditulis ke repo atau log.
3. Auth staging dengan email provider dan reset email berfungsi; signup kekal disabled selepas provisioning test accounts. Sediakan cara reset/buang akaun ujian selepas ujian.
4. Dedicated staging Worker hostname/preview atau hostname bukan produksi yang memetakan callback aplikasi kepada konfigurasi Supabase staging. Contoh hostname perlu ditentukan dan dimiliki pemilik. Jangan hantar session/token atau recovery link ke `https://bbk.krtbukitkepayang.workers.dev` jika hostname itu masih menjalankan aplikasi/konfigurasi produksi.
5. Jika staging tidak boleh dibuat pada pelan sedia ada, minta keputusan pemilik mengenai projek staging percuma yang tersedia atau kebenaran kos/upgrade. Jangan bertindak berdasarkan andaian.
6. Semakan SQL bebas oleh reviewer PostgreSQL/Supabase yang bukan penulis calon; rekod identiti/kelayakan reviewer, hash fail yang disemak, komen dan resolusi. Ujian staging sahaja bukan semakan bebas.

## Prosedur pelaksanaan apabila prasyarat tersedia

### A. Rekod identiti dan preflight

- Sahkan ref projek melalui dashboard/API dan simpan nama, ref, region, pelan/status, tarikh dan operator. Pastikan ia bukan ref produksi di atas.
- Rekod migration history, jadual/views/indeks, Auth users, Auth URL config, RLS dan bucket awal staging. Semua mesti jelas/isolated; jika schema sedia ada tidak kosong, hentikan dan rancang reset staging yang diluluskan.
- Kira semula SHA-256 migration dan rollback; bandingkan diff dengan fail yang disemak bebas. Simpan bukti sebelum eksekusi.
- Jalankan `npm ci`, `npm run typecheck`, `npm run build`, `npm run test:migration`. Keputusan PGlite ialah lapisan awal sahaja, bukan staging gate.

### B. Pasang migration staging sahaja

- Gunakan Supabase CLI dengan `--project-ref <STAGING_REF>` yang telah disahkan, atau mekanisme migration staging yang diluluskan. Pastikan target/ref kelihatan pada output sebelum execute.
- Pasang hanya salinan migration yang hash-nya direkodkan. Catat nama/timestamp version yang dipasang dan output penuh.
- Jangan guna `db push`, dashboard SQL editor, connector `create_migration` atau `execute_query` terhadap ref produksi. Tiada penggunaan produksi dibenarkan dalam pelan ini.

### C. Pengesahan katalog/ACL/RLS

Kumpul hasil query read-only dan bandingkan dengan SQL calon:

- Objek: lima jadual `editorial_*`, dua public views, empat fungsi definer, bucket `newsroom-media`, Storage policies dan semua indeks yang dijangka.
- Constraints/FK/check: role hanya `chief_editor`, satu role maksimum, identiti payload artikel/review, status, published timestamp, FK `auth.users`, article-review FK dan singleton site-content row.
- RLS enabled setiap jadual; senaraikan policies/perintah/grantee/qual termasuk storage.objects; tiada policy tersirat atau grant tidak dijangka.
- `pg_proc`: owner `postgres`, `prosecdef=true`, `proconfig` menetapkan `search_path=pg_catalog`; semak body, `EXECUTE` ACL dan schema privileges.
- View owner/grants/definition: anon hanya SELECT view; projection dan filter artikel published/due/non-deleted tepat. Semak PostgREST schema cache dan akses endpoint sebenar.
- Indeks termasuk unique/partial indexes; tiada grant direct INSERT/UPDATE/DELETE pada artikel/review; service role tidak diberi grant eksplisit oleh candidate.

### D. Ujian melalui REST/Auth/app (bukan SQL sahaja)

Gunakan Supabase URL/anon key staging dan akaun ujian sahaja. Untuk setiap kes simpan timestamp, actor, request/response/status (redact bearer tokens, cookies, passwords dan personal data), bukti DB read-only selepas tindakan, dan hasil PASS/FAIL/BLOCKED.

1. **Anon:** GET public view/API memulangkan hanya published, due, non-deleted artikel dan allow-list; query jadual private, RPC dan direct writes ditolak.
2. **Authenticated bukan editor:** sign-in sebenar; RLS private reads empty/denied; RPC ditolak; direct writes ditolak; JWT email salah walaupun role row dipasang dalam DB test tetap ditolak.
3. **Ketua Editor staging:** login, refresh/token persistence, buka `/admin`, panggil GET artikel/review, simpan artikel melalui UI (API route → RPC), periksa hasil persist dan satu review row.
4. **Dua sesi/peranti:** Sesi A simpan/edit artikel, sesi B (browser profile/peranti lain) refresh dan lihat perubahan daripada DB staging; tiada local-only state. Uji editor sesi lain mengakses endpoint yang dibenarkan. Uji settings dan announcements selepas reload.
5. **Artikel:** cipta draf, baca balik, edit, publish, semak public GET; unpublish ke status bukan-published dan pastikan hilang daripada view awam. Pastikan save failure tidak mengemas kini UI seolah-olah berjaya.
6. **Atomic failure/delete:** guna input valid artikel tetapi review dengan ID duplikat/constraint gagal melalui RPC/API app; respons error, baca semula dan pastikan artikel/review kekal nilai asal tanpa rekod separa. Uji delete menghasilkan soft-delete dan rekod review bersama. Uji rollback SQL candidate hanya pada DB staging disposable yang kandungan, settings dan objek Storage dikosongkan/dipulihkan kepada nilai awal, selepas operator menyemak preflight. Jangan rollback staging berisi tanpa backup/kelulusan.
7. **Pendedahan data:** masukkan nilai sentinel sensitif unik ke `sources`, `imageSourceUrl`, `recordMeta.pengerusi/pencatat/hadir/dokumen` dan kunci tambahan; request REST public dan paparan UI mestilah tidak mengandungi sentinel itu. Uji `publicSources` dan subset allow-list kekal dipaparkan.
8. **Media/site content:** upload imej yang dibenarkan, reject MIME palsu/oversize, baca semula metadata selepas refresh, public URL boleh dicapai, anon tidak boleh upload, authenticated bukan editor ditolak; simpan settings/announcement, toggle dan delete, pastikan public view menapis announcement inactive.
9. **Auth:** login, logout, reload/refresh persistence, invalid credentials, reset email dan set semula password. Jangan simpan link token/password dalam bukti.
10. **Akses tanpa izin:** pengguna lain cuba update artikel sedia ada melalui aplikasi dan endpoint terus; verify status error/tiada perubahan DB serta tiada review row.
11. **Keselamatan URL:** set `NEXT_PUBLIC_SITE_URL` dan Auth staging hanya kepada hostname staging bukan produksi untuk kitaran ujian penuh. Semak callback/code exchange, open-redirect rejection dan reset path. Uji hostname Cloudflare produksi hanya selepas ada pengesahan domain itu memetakan app staging tanpa menyentuh deploy/konfigurasi produksi; jika tidak, tandakan ujian exact production hostname BLOCKED. Jangan arahkan token ujian ke app produksi.

### E. Semakan bebas dan keputusan

Reviewer bebas mesti menyemak hash SQL final sebelum/selepas staging. Tutup setiap finding dengan perubahan dan ujian semula; perubahan SQL memerlukan hash baharu serta ulang seluruh suite. Final report mesti menyertakan ref staging, SHA, migration version, evidence redacted, hasil per-case, reviewer dan status setiap risiko.

## Matriks hasil semasa

| Kes wajib | Hasil sekarang | Sebab/bukti |
|---|---|---|
| Pasang migration pada Supabase staging | **BLOCKED / belum diuji** | Tiada projek staging dalam senarai; satu-satunya projek ialah produksi dan tidak disentuh |
| Jadual/indeks/constraints/view/fungsi/grants/RLS sebenar | **BLOCKED / belum diuji** | Perlu PostgreSQL Supabase staging, bukan PGlite |
| Anon/authenticated/Ketua Editor melalui PostgREST | **BLOCKED / belum diuji** | Tiada REST/Auth staging credentials/identities |
| Login, JWT, session persistence, logout, password recovery | **BLOCKED / belum diuji** | Tiada Auth staging; tiada akaun produksi dibuat |
| RPC melalui aplikasi staging | **BLOCKED / belum diuji** | Tiada staging URL/keys dan tiada staging Worker |
| Draft/edit/publish/unpublish/public view | **BLOCKED / belum diuji** | Perlu aplikasi tersambung ke staging sebenar |
| Dua sesi/peranti | **BLOCKED / belum diuji** | Tiada deployment/browser staging dengan shared backend |
| Kegagalan transaksi, unauthorized, rollback di Supabase | **BLOCKED / belum diuji** | Sudah diuji pada PGlite sahaja; bukti itu bukan hasil Supabase |
| Redirect Auth Cloudflare BBK | **BLOCKED / belum diuji** | Domain produksi tidak boleh menerima token ujian tanpa bukti ia memetakan aplikasi staging; tiada staging hostname dikonfigurasi |
| Semakan keselamatan SQL bebas | **BLOCKED / belum dilakukan** | Perlukan reviewer bebas; parse SQL dan ujian penulis bukan pengganti |
| PGlite regression suite | **PASS — local only** | `npm run test:migration`; tidak dikira sebagai staging pass |

## Keputusan akhir

**Tidak layak dipertimbangkan untuk produksi pada masa ini.** Tiada validasi Supabase sebenar atau semakan bebas berlaku. PGlite sekarang turut menguji RPC site-content/delete dan Storage policy shim, tetapi itu tetap ujian local sahaja. Tiada dakwaan PASS dibuat bagi kes yang disekat.

Langkah seterusnya ialah pemilik menyediakan/menetapkan projek Supabase staging bukan produksi serta hostname Worker staging dan identiti ujian; jika memerlukan kos/plan berbayar, dapatkan kelulusan kos secara eksplisit dahulu. Selepas itu jalankan seksyen A–E, tanpa menggunakan ref produksi dan tanpa deployment produksi.
