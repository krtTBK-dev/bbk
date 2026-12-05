# Pelan pilihan validasi Supabase staging

> **Bukan gate wajib aktivasi:** arahan CTO terbaru membenarkan keputusan aktivasi terus ke projek produksi selepas risk acceptance, backup, preflight dan gate dalam [`PRODUCTION-ACTIVATION-RUNBOOK.md`](PRODUCTION-ACTIVATION-RUNBOOK.md). Dokumen ini hanya prosedur jika CTO memilih staging.

## Keadaan staging: belum ada projek staging

Pemeriksaan senarai projek Supabase yang boleh dicapai pada 2026-12-05 memulangkan **satu projek sahaja**: `mplzoqudbzrevhehghbc` (`krtTBK-dev's Project`, `ap-northeast-2`, ACTIVE_HEALTHY). Itu projek produksi yang dilarang untuk fasa ini. Tiada projek staging berasingan ditemui.

Tiada projek baharu/branch dicipta, tiada DDL/DML dijalankan, tiada akaun atau tetapan Auth diubah, dan tiada deploy dibuat. Satu `SELECT` katalog read-only dijalankan khusus untuk audit `public.rls_auto_enable()`; hasil ada di [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). Tiada tool perubahan projek/migration digunakan. Khususnya, jika staging memerlukan pelan berbayar, dapatkan kelulusan pemilik dahulu; jangan cuba bypass sekatan pelan melalui branch/projek lain.

## Hash calon yang akan diuji

Hash SHA-256 fail pada workspace semasa:

- Migration `candidates/0004_editorial_baseline_hardened.sql`: `1de446aceadf9bc63c9109977298db28e1fad0fb8850498daa6bf41c4ca25dc4`
- Rollback `candidates/0004_rollback_empty_baseline.sql`: `3129c41b7196162b98d445963093539900e09c5c6e56abbc19469175f0867317`
- Fail-closed remediation `candidates/rls_auto_enable_fail_closed.sql`: `63243cbcf2cda933ea08800d3e2a14a6d8d73472a6008d17fbafec095a25f493`

Ini ialah SHA-256 byte calon checkout semasa untuk cross-reference sahaja, belum semakan/kelulusan atau bukti ujian staging. Kira semula sebelum sebarang staging/produksi; perubahan selepas hash ini membatalkan bukti terdahulu. Runbook produksi ialah source of truth untuk candidate dan gate; jangan pilih versi lama berdasarkan hash di dokumen lain.

## Pilihan terkawal jika staging khusus belum tersedia

Tiada pilihan dijalankan. Di bawah arahan CTO semasa, **jangan jalankan apa-apa SQL produksi termasuk scratch schema**.

1. Utamakan projek Supabase staging berasingan atau database branch hanya jika DB, Auth, REST dan Storage benar-benar terasing serta target ref bukan `mplzoqudbzrevhehghbc`. Database branch tidak dianggap mengasingkan Auth/Storage tanpa pengesahan provider.
2. Jika branch/projek staging memerlukan entitlement atau kos, berhenti dan minta kelulusan kos/penyediaan daripada pemilik; jangan cuba bypass.
3. Jika tiada staging terasing, teruskan hanya ujian lokal dan semakan kod. PGlite menunjukkan kemajuan kod tetapi tidak menutup release gate dan bukan alasan untuk menggunakan production sebagai sandbox.

## Keperluan untuk membuka gate

1. Projek Supabase staging **berasingan**, ref yang bukan `mplzoqudbzrevhehghbc`, projek kosong atau disposable, dan akses operator kepada Database/Auth/REST. Pemilik perlu mencipta projek itu atau memberi kebenaran jelas untuk tindakan yang mungkin berbayar. Jangan clone/sentuh produksi.
2. Akaun rasmi staging yang berasingan untuk Ketua Editor dan (hanya jika memang sudah tersedia/diizinkan) authenticated tanpa role. Jangan cipta wartawan/demo/akaun tambahan; jangan guna akaun rasmi produksi. Anonymous boleh diuji tanpa akaun. Tiada kata laluan dikongsi/ditulis ke repo atau log.
3. Auth staging dengan email provider dan reset email berfungsi; signup kekal disabled. Provision hanya akaun yang diluluskan melalui operator dan buang/reset staging mengikut prosedur pemilik.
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

- Objek: lima jadual operasi `editorial_*` + `editorial_install_manifest`, dua public views, empat fungsi definer, bucket `newsroom-media`, empat Storage policies dan semua indeks yang dijangka. Manifest mengikat timestamp bucket dan OID polisi kepada baseline untuk rollback; rollback membandingkan target, permissive mode, operasi, roles, USING dan WITH CHECK.
- Constraints/FK/check: role hanya `chief_editor`, satu role maksimum, identiti payload artikel/review, status, published timestamp, FK `auth.users`, article-review FK dan singleton site-content row.
- RLS enabled setiap jadual; senaraikan policies/perintah/grantee/qual termasuk storage.objects; tiada policy tersirat atau grant tidak dijangka.
- `pg_proc`: owner `postgres`, `prosecdef=true`, `proconfig` menetapkan `search_path=pg_catalog`; semak body, `EXECUTE` ACL dan schema privileges.
- View owner/grants/definition: anon hanya SELECT view; projection dan filter artikel published/due/non-deleted tepat. Semak PostgREST schema cache dan akses endpoint sebenar.
- Indeks termasuk unique/partial indexes; tiada grant direct INSERT/UPDATE/DELETE pada artikel/review; service role tidak diberi grant eksplisit oleh candidate.

### D. Ujian penerimaan Supabase/App (bukan SQL sahaja)

Skrip live tersedia di `scripts/test-editorial-supabase-acceptance.mjs` (`npm run test:editorial-acceptance`). Ia **bukan** ujian PGlite. Skrip memerlukan staging sebenar melalui environment injection rahsia (jangan simpan password dalam shell history, `.env`, repo atau log):

- `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `BBK_EXPECTED_PROJECT_REF` (mesti sama dengan ref daripada URL; ref produksi diketahui akan ditolak)
- `BBK_ACCEPTANCE_STAGING_CONFIRMATION=I_HAVE_VERIFIED_THIS_IS_NONPRODUCTION`
- `BBK_APP_URL` (origin Worker/app staging sebenar)
- `BBK_ACCEPTANCE_EDITOR_EMAIL=krtbukitkepayang@gmail.com` dan `BBK_ACCEPTANCE_EDITOR_PASSWORD`
- Pilihan sahaja: `BBK_ACCEPTANCE_UNAUTHORIZED_EMAIL` + `BBK_ACCEPTANCE_UNAUTHORIZED_PASSWORD` untuk akaun tanpa role yang memang telah tersedia. Skrip tidak mencipta akaun.

Skrip melakukan login Auth, role check, akses anon/RPC negatif, draf/edit/publish/unpublish/archive, view REST + app API + halaman portal awam, settings/announcement dengan restore nilai asal, upload/read Storage PNG kecil, metadata persistence, logout/login semula dan pemeriksaan state DB. Ia enggan project ref produksi yang diketahui; operator tetap wajib mengesahkan ref sebenar bukan produksi. Jalankan **hanya** pada staging disposable kerana ia menulis artikel/review audit, metadata media dan announcement; ia cuba soft-delete/cleanup serta restore site-content. Semak residual records selepas run. Tidak ada skrip ini dijalankan sekarang kerana tiada staging/credential sebenar.

Jangan menyalin nilai rahsia ke command literal/history. Operator gunakan secret manager/environment injection, contoh konseptual sahaja:

```sh
npm run test:editorial-acceptance
```

Selain skrip, lengkapkan checklist browser di bawah. Untuk setiap kes simpan timestamp, actor, hasil/status, bukti DB read-only selepas tindakan dan PASS/FAIL/BLOCKED; redact bearer tokens, cookies, passwords, recovery links serta personal data.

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
11. **Keselamatan URL:** set `NEXT_PUBLIC_SITE_URL` dan Auth staging hanya kepada hostname staging bukan produksi untuk kitaran ujian penuh. Semak callback/code exchange, open-redirect rejection dan reset path. Jangan gunakan hostname Cloudflare produksi, hantar token ujian ke app produksi, atau ubah Cloudflare produksi.

### D2. Checklist penerimaan UI wajib (sepuluh kes CTO)

Jalankan di app staging dalam browser. Skrip HTTP menguji banyak backend paths, tetapi tidak menggantikan login UI, session cookie atau browser kedua.

1. Login `/login` sebagai Chief Editor staging rasmi; pastikan email confirmed dan `/admin` boleh dibuka.
2. Cuba tanpa session: admin/API mutasi ditolak. Jika akaun authenticated tanpa role sedia ada, pastikan ia juga ditolak; jangan cipta akaun tambahan hanya untuk test.
3. Dalam UI, cipta artikel dan simpan sebagai draf; reload dan pastikan draf muncul.
4. Edit draf tersimpan, simpan, reload dan pastikan tajuk/body baharu kekal.
5. Publish melalui UI; pastikan artikel muncul pada portal awam, API/view awam dan halaman slug.
6. Unpublish kembali ke draft/retracted lalu archive; sahkan ia hilang daripada portal dan public view.
7. Tukar tetapan portal yang dibenarkan, cipta announcement, togglekannya inactive dan padam; reload, pastikan settings kekal dan announcement inactive tidak awam.
8. Upload PNG/JPEG kecil, pastikan Storage public URL boleh dicapai; cuba anon upload (mesti ditolak), upload fail MIME palsu/oversize (mesti ditolak), dan semak status bucket UI.
9. Logout, login semula; semua artikel, audit, settings, announcement dan metadata kekal.
10. Buka portal dalam browser profile/peranti kedua tanpa session editor; artikel published, settings/announcement aktif sama dengan browser pertama, tiada draf atau medan dalaman.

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
| Kegagalan transaksi, unauthorized, rollback di Supabase | **BLOCKED / belum diuji** | PGlite menguji rollback asal serta refusal untuk expression/role/bucket/policy diganti; itu tetap bukan hasil Supabase |
| Redirect Auth Cloudflare BBK | **BLOCKED / belum diuji** | Domain produksi tidak boleh menerima token ujian tanpa bukti ia memetakan aplikasi staging; tiada staging hostname dikonfigurasi |
| Semakan keselamatan SQL bebas | **BLOCKED / belum dilakukan** | Perlukan reviewer bebas; parse SQL dan ujian penulis bukan pengganti |
| PGlite regression suite | **PASS — local only** | `npm run test:migration`; tidak dikira sebagai staging pass |
| Acceptance runner syntax | **PASS — local only** | `node --check scripts/test-editorial-supabase-acceptance.mjs`; runner live belum dijalankan |
| `public.rls_auto_enable()` sebenar / dua Security Advisor warning | **SELECT audit PASS; remediation BLOCKED** | Definisi, owner, SECURITY DEFINER, search_path, ACL efektif dan event-trigger dependency dibaca. EXECUTE `anon`/`authenticated` disahkan; perubahan SQL belum diluluskan/dijalankan dan Advisor belum di-refresh. Lihat `RLS-AUTO-ENABLE-AUDIT.md` |
| Media UI runtime / actual Storage bucket | **BLOCKED / belum diuji** | Kod menyemak metadata Storage melalui sesi editor; tiada app deployment/bucket staging untuk probe sebenar |

## Keputusan akhir

**Tidak layak dipertimbangkan untuk produksi pada masa ini.** Tiada validasi Supabase sebenar atau semakan bebas berlaku. PGlite sekarang turut menguji RPC site-content/delete dan Storage policy shim, tetapi itu tetap ujian local sahaja. Tiada dakwaan PASS dibuat bagi kes yang disekat.

Langkah seterusnya ialah pemilik menyediakan/menetapkan projek Supabase staging bukan produksi serta hostname Worker staging dan identiti ujian; jika memerlukan kos/plan berbayar, dapatkan kelulusan kos secara eksplisit dahulu. Selepas itu jalankan seksyen A–E, tanpa menggunakan ref produksi dan tanpa deployment produksi.
