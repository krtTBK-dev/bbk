# BBK Editorial — staging gate (tiada perubahan produksi)

## Status

**Kod aplikasi + candidate backend dikemas kini; belum dipasang pada mana-mana Supabase. Backend tidak aktif dan belum production-ready. Jangan deploy, merge, pautkan CLI kepada produksi untuk `db push`, atau laksanakan SQL perubahan produksi. Audit katalog SELECT read-only untuk `rls_auto_enable()` telah dibuat atas arahan CTO; tiada DDL/DML dilakukan.** Candidate `candidates/0004_editorial_baseline_hardened.sql` dan rollback `candidates/0004_rollback_empty_baseline.sql` kekal di luar `supabase/migrations/`. Pelan staging berada di [`STAGING-VALIDATION-PLAN.md`](STAGING-VALIDATION-PLAN.md), pelan aktivasi tertangguh approval di [`PRODUCTION-ACTIVATION-PLAN.md`](PRODUCTION-ACTIVATION-PLAN.md), dan peta persistence/fungsi lokal di [`EDITORIAL-BACKEND-MAP.md`](EDITORIAL-BACKEND-MAP.md).

Snapshot audit read-only bertarikh 2026-12-05 merekodkan projek `mplzoqudbzrevhehghbc` sihat, migration history kosong, tiada relasi dalam `public`, `auth.users` kosong, tiada bucket Storage, signup dimatikan, `site_url=http://localhost:3000`, dan `uri_allow_list` kosong. Integrasi Supabase semasa mengesahkan servis sihat, migration list masih kosong dan Auth config di atas; ia tidak membaca SQL/jadual/users/buckets. Anggap inventori objek lama sebagai snapshot sehingga operator mengesahkannya semula. `public` ketika snapshot memberi USAGE tetapi bukan CREATE kepada role API. Default ACL `postgres` untuk objek baharu meluaskan hak `anon`, `authenticated` dan `service_role`; migration ini revoke ACL setiap objek sebelum grant khusus. Tiada tetapan/Auth/DB/Cloudflare produksi diubah.

Tiada projek staging muncul dalam senarai projek Supabase yang disambungkan. Oleh itu, keputusan di bawah ialah ujian pada PostgreSQL sementara PGlite — **bukan** validasi sebenar PostgREST/Supabase Auth dan bukan pensijilan keselamatan produksi. Projek staging sebenar masih wajib sebelum kelulusan pemasangan produksi.

## Ujian pangkalan data sementara — PASS

Jalankan dari root repo:

```sh
npm ci
npm run test:migration
```

`@electric-sql/pglite@0.3.16` menjalankan PostgreSQL 17.5 WASM secara lokal dalam proses Node; harness mencipta schema/function `auth` minimum dan role `anon`, `authenticated`, `service_role` tiruan. Tiada URL atau sambungan Supabase digunakan oleh ujian.

Keputusan yang diperoleh (PGlite PostgreSQL WASM, local only):

- Candidate baseline, RLS/ACL, rollback fail-closed, view awam, RPC kandungan laman, soft-delete artikel, polisi Storage dan pemilikan bucket melalui manifest diuji pada DB sementara.
- `anon`: boleh membaca view awam sahaja; tidak boleh membaca jadual editorial, memanggil helper/RPC, atau menulis.
- `authenticated` tanpa role: RLS memulangkan 0 rekod; RPC ditolak.
- UUID yang mempunyai role tetapi JWT email tidak sepadan tetap ditolak.
- Ketua Editor tepat: boleh membaca jadual editorial dan memanggil RPC; tidak boleh INSERT/UPDATE jadual artikel/sejarah secara terus.
- Pengguna authenticated lain cuba menukar artikel sedia ada: RPC ditolak, kandungan dan sejarah tidak berubah.
- RPC menyimpan artikel + sejarah semakan; ujian sengaja menghasilkan duplicate review ID selepas upsert artikel dan mengesahkan tajuk artikel kembali kepada nilai asal serta tiada sejarah separa.
- View awam tidak mendedahkan `sources`, `imageSourceUrl`, `reporterId`, `assignmentId`, `editorFlags`, `reviewNote` atau `scheduledAt`. `recordMeta` hanya mengandungi `jenis`, `tarikh`, `masa`, `tempat`, `penganjur`; medan `pengerusi`, `pencatat`, `hadir`, `dokumen` dan kunci tambahan tidak muncul.
- RPC simpan tetapan/pengumuman menolak panggilan bukan editor dan nilai organizationVerified yang diubah editor; public view hanya memulangkan pengumuman aktif.
- Fungsi soft-delete menandakan artikel dipadam, menyembunyikannya daripada bacaan biasa dan mencipta review audit dalam transaksi yang sama.
- Polisi mock Storage membenarkan bacaan objek awam bucket newsroom-media dan menolak penulisan anon/pengguna biasa.
- Candidate 0004 tidak mencipta atau memanggil `public.rls_auto_enable()`. Function sebenar pada projek Supabase diaudit dengan SELECT read-only; ia dimiliki event trigger `ensure_rls`. Definisi, ACL efektif, dependency dan remediation approval-only direkod di [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). Tiada perubahan DDL/DML dibuat.
- Migration menolak bucket `newsroom-media` prasedia (walaupun konfigurasinya sama) supaya rollback tidak mengambil alih resource luar. Manifest dalaman mengikat timestamp bucket dan OID empat polisi Storage yang dicipta candidate; rollback juga membandingkan nama, target, operasi, permissive mode, roles, USING dan WITH CHECK untuk setiap policy.
- Rollback berjaya dengan empat policy definitions asal; ia ditolak untuk USING/WITH CHECK/role yang diubah, bucket diganti, dan policy yang di-drop/recreate walaupun definisinya sama (OID asing). Semua kes itu PGlite lokal; rollback Supabase sebenar belum diuji. Rollback empty-baseline mengekalkan baris `auth.users`.
- Rehearsal event-trigger lokal mengesahkan ACL EXECUTE API roles boleh direvoke tanpa mematikan event trigger postgres-owned; simulasi ini bukan perubahan atau ujian pada Supabase sebenar.

Harness ini bukan emulator PostgREST: staging mesti mengesahkan penerbitan view/API, JWT Auth sebenar, grant schema/cache PostgREST, dan redirects Auth sebelum produksi.

## Klasifikasi medan dan projection awam

| Medan | Klasifikasi | Pendedahan |
|---|---|---|
| `sources` | Dalaman — nota sumber/temu bual; boleh mengandungi identiti atau maklumat bukan untuk atribusi | Tidak dipaparkan oleh UI awam atau `public_editorial_articles`; hanya editor berautentikasi melihat payload asal |
| `publicSources` | Atribusi awam yang disemak Ketua Editor | Dibenarkan dalam allow-list view dan dipaparkan sebagai “Rujukan” jika diisi |
| `recordMeta` | Metadata dokumen campuran | View membina objek baharu dengan allow-list string sahaja: `jenis`, `tarikh`, `masa`, `tempat`, `penganjur`. `pengerusi`, `pencatat`, `hadir`, `dokumen` dan kunci lain dikecualikan |
| `imageSourceUrl` | URL asal/rujukan dalaman; mungkin pautan peribadi atau ber-token | Tidak dihantar ke view awam dan tiada pautan dipaparkan. `imageCredit` yang disahkan kekal sebagai kredit awam |
| `editorFlags`, `reviewNote`, `assignmentId`, ID wartawan, `scheduledAt` | Workflow/dalaman | Tidak berada dalam projection awam |
| `lead`, `editorPick`, `specialReport`, `photoStory`, `sponsored` | Penanda paparan editorial | Kekal dalam allow-list kerana susun atur awam memerlukannya; semak semula jika model paparan berubah |

Paparan artikel awam tidak lagi memaparkan `sources` mentah atau URL asal gambar. Borang editor memisahkan nota temu bual dalaman daripada `publicSources` yang diluluskan.

## Model akses RLS/ACL

| Aktor | Jadual editorial/site-content | View awam | Tulis artikel/sejarah/settings | Metadata/Storage media |
|---|---|---|---|---|
| `PUBLIC` | Tiada | Tiada | Tiada | Tiada |
| `anon` | Tiada | Artikel terbit + site settings dan pengumuman aktif sahaja | Tiada | Baca objek bucket awam sahaja; tiada tulis |
| `authenticated` tanpa role/email sah | ACL SELECT wujud pada beberapa jadual tetapi RLS menapis semua baris | Ya, projection awam | Tiada grant direct; RPC menolak | RLS menolak metadata dan upload |
| Akaun email tepat + confirmed + satu baris `chief_editor` | SELECT editorial; SELECT site content | Ya | RPC `save_editorial_change`, `delete_editorial_article`, `save_editorial_site_content` sahaja | CRUD metadata melalui API; upload hanya bucket newsroom-media |
| `service_role` | Tiada grant BBK eksplisit oleh candidate | Tiada | Tiada; tidak digunakan aplikasi | Tiada policy BBK |
| `postgres` | Pemilik/operasi migrasi | Pemilik view | Pemilik RPC | Pemilik objek |

Schema `public` sendiri tidak diberi CREATE kepada API roles; direct table writes artikel/review/site-content tiada grant. Artikel/review disimpan melalui RPC atomik. Media metadata mempunyai grant INSERT/UPDATE tetapi RLS editor sahaja; Storage policy mengehadkan tulis kepada bucket newsroom-media dan helper Ketua Editor.

### Fungsi SECURITY DEFINER dan pemilikan

- `public.is_bbk_chief_editor()`, `save_editorial_change(jsonb,jsonb)`, `delete_editorial_article(text,text)`, dan `save_editorial_site_content(jsonb)` menggunakan `SECURITY DEFINER`, `SET search_path = pg_catalog`, nama objek qualified dan owner `postgres`.
- Helper menyemak JWT email tepat bersama `auth.users.email_confirmed_at` dan role row. Editor API juga memeriksa e-mel sah dan baris peranan.
- Save artikel+review, soft-delete+review dan site-content masing-masing menggunakan satu RPC transaksional. `PUBLIC`, `anon`, `service_role` tiada EXECUTE; `authenticated` sahaja diberi EXECUTE dan identiti disemak di dalam fungsi.
- `rls_auto_enable()` tidak ditakrifkan atau dipanggil dalam candidate. RLS diaktifkan secara eksplisit pada setiap jadual editorial; polisi `storage.objects` juga dinyatakan eksplisit. Audit read-only sebenar menemukan function event-trigger dengan dependency; lihat [`RLS-AUTO-ENABLE-AUDIT.md`](RLS-AUTO-ENABLE-AUDIT.md). Tiada perintah perubahan dijalankan.
- `editorial_roles` hanya menerima `chief_editor`, unique index membenarkan paling banyak seorang. Tidak ada RPC/bootstrap awam.
- API artikel menggunakan RPC tersebut. Endpoint sejarah hanya GET; POST memulangkan 405. Artikel tidak boleh ditulis melalui table REST secara terus.
- Ujian sementara mengesahkan owner, `prosecdef`, `proconfig`, EXECUTE ACL, RLS, direct-write denial dan atomic rollback. Ujian owner `postgres` masih perlu diulang pada projek staging sebenar serta identiti role yang digunakan oleh CLI.

## Keadaan fungsi aplikasi (belum backend live)

- Login/logout, session refresh melalui Supabase SSR cookies, pemulihan kata laluan dan password update tersedia dalam aplikasi; akses admin/API menyemak akaun disahkan dan role chief_editor. Tiada signup UI, demo user atau service-role key frontend.
- Cipta/simpan draf, edit, lulus, publish, unpublish/retract, jadual metadata, arkib, correction dan soft-delete menggunakan PostgreSQL RPC `save_editorial_change` / `delete_editorial_article`; review audit dipersist bersama. Delete tidak memusnahkan row/history.
- Settings portal dan announcements disimpan melalui `save_editorial_site_content`; view awam hanya mendedahkan settings yang dibenarkan serta announcements aktif. UI menunggu kejayaan backend sebelum state berubah.
- Media metadata dan upload JPEG/PNG/WebP/GIF max 10 MiB menggunakan bucket `newsroom-media`; Storage object policy membenarkan public read sahaja dan Chief Editor writes. Metadata insert gagal → route cuba membersihkan objek upload.
- Kategori ialah senarai tetap dalam `lib/data.ts`; pilihan kategori artikel disimpan dalam payload artikel. CRUD kategori tidak disediakan.
- Penjadualan hanya menyimpan status/timestamp; tiada cron publisher. UI dengan jelas minta editor menerbitkan manual. Media+metadata juga bukan satu transaksi PostgreSQL/Storage lintas-servis.
- Semua operasi di atas bergantung kepada migration 0004 yang belum dipasang dan akaun/role yang belum diprovision. Nilai env deployment tidak diperiksa/diubah dalam fasa ini; `.env.example` kekal kosong. Maka belum ada fungsi yang boleh dianggap berjalan pada backend live.

## Prosedur staging yang wajib sebelum produksi

1. Cipta/kenal pasti projek **staging berasingan**; sahkan ref bukan `mplzoqudbzrevhehghbc`. Jangan guna production ref untuk ujian.
2. Pastikan staging kosong, signup dimatikan, Auth URL redirect menggunakan domain staging sahaja, dan ada backup/snapshot. Simpan migration sebagai satu timestamp file baharu yang dihasilkan oleh Supabase CLI; jangan salin legacy 0001/0002 ke `supabase/migrations/`.
3. Jalankan `npm ci && npm run test:migration`. Semak candidate dan rollback diff terhadap fail yang diuji.
4. Gunakan Supabase CLI pada staging sahaja: `supabase link --project-ref <STAGING_REF>`, kemudian `supabase db push --dry-run --linked`; pastikan satu-satunya pending migration ialah baseline ini. Semak owner, ACL, RLS, fungsi, view dan schema cache selepas `supabase db push --linked` staging.
5. Sediakan Auth staging dengan signup off dan URL staging. Jemput/aktifkan **akaun rasmi sahaja** melalui dashboard/email; jangan gunakan akaun Editor demo. Jangan letak kata laluan dalam repo, skrip, log atau chat.
6. Uji staging: anonymous API/view, akaun rasmi sign-in, create draft, read-after-write, edit, review dan audit row dalam DB, publish, URL awam, role kedua tanpa hak (jika diwujudkan sebagai akaun Auth biasa, jangan beri role), update yang gagal/duplicate review, callback/reset password, dan buka URL sama dalam browser bersih kedua.
7. Sahkan artikel awam tidak mengandungi `sources`, `imageSourceUrl`, atau subfield `recordMeta` dalaman. Sahkan percubaan write terus ke jadual ditolak.
8. Simpan output SQL grants/policies, migration list, test evidence dan approval. Jika mana-mana pemeriksaan gagal, hentikan; jangan salin migration ke folder produksi.

PGlite telah menguji tingkah laku PostgreSQL fungsi/ACL/RLS dengan role/auth shim, tetapi belum menggantikan langkah 4–8.

## Auth produksi dan provisioning akaun — prosedur sahaja, belum dilakukan

Konfigurasi Auth yang dibaca read-only semasa masih `site_url=http://localhost:3000`, redirect allow-list kosong, signup disabled, email enabled, auto-confirm disabled dan password minimum 6 aksara. Jangan ubah sekarang. Hostname Cloudflare kanonik belum disahkan; jangan anggap URL contoh/preview sebagai production. Urutan URL/redirect, password policy minimum 12, invite satu akaun rasmi, dan SQL grant role guarded diterangkan secara tunggal di [`PRODUCTION-ACTIVATION-PLAN.md`](PRODUCTION-ACTIVATION-PLAN.md). Tiada akaun dicipta, Auth diubah atau password disimpan oleh agent.

## Arahan pemasangan produksi berurutan — approval gate sahaja

**Jangan jalankan sekarang.** Prosedur berautoriti, hash, read-only preflight, remediation amaran `rls_auto_enable()`, backup, migration staging/produksi, provisioning role, Auth URLs, acceptance dan rollback berada di [`PRODUCTION-ACTIVATION-PLAN.md`](PRODUCTION-ACTIVATION-PLAN.md). Skrip acceptance staging ialah `npm run test:editorial-acceptance`; checklist browser sepuluh kes berada di [`STAGING-VALIDATION-PLAN.md`](STAGING-VALIDATION-PLAN.md).

Arahan CTO terkini melarang SQL produksi, perubahan Auth, provisioning akaun dan Cloudflare/deployment tanpa approval berasingan. Jangan guna kaedah schema scratch produksi. Backend kekal **BELUM AKTIF** sehingga migrasi, akaun rasmi dan acceptance Supabase sebenar selesai.

## Rollback dan pemulihan

- Migration 0004 ialah satu transaksi; jika DDL gagal sebelum COMMIT, perubahan migration sepatutnya rollback. Sahkan migration history selepas kegagalan sebelum retry.
- Jika baseline berjaya tetapi **tiada kandungan editorial/site-content, tiada objek Storage, dan tetapan masih nilai awal**, hentikan app writes dan rollback aplikasi terlebih dahulu. `0004_rollback_empty_baseline.sql` menolak rollback selepas mana-mana data/setting berubah, memeriksa semua object serta bucket dan mengekalkan Auth users. Ujinya lulus pada PGlite untuk keadaan kosong dan menolak keadaan berisi. Bekukan writes, eksport/snapshot, pulihkan melalui PITR/backup yang disahkan atau keluarkan forward-fix migration. Jangan padam akaun Auth sebagai sebahagian rollback DB.
- Selepas pemulihan, sahkan migration ledger, object inventory, roles, public view, dan tingkah laku API sebelum membuka writes semula.

## Checklist selepas pemasangan (belum dijalankan)

- [ ] Migration ledger hanya memuat migration yang diluluskan; tiada legacy 0001/0002.
- [ ] RLS enabled pada semua jadual editorial; ACL jadual/sequence/function dan view tepat seperti matrix.
- [ ] Owner RPC/view `postgres`; `search_path=pg_catalog`; EXECUTE hanya `authenticated` untuk helper/RPC dan helper memeriksa exact email + role.
- [ ] Anonymous hanya boleh `SELECT` projection awam; GET memulangkan artikel published/due/non-deleted sahaja.
- [ ] Artikel + review berjaya commit bersama; duplicate/invalid review meninggalkan kedua-duanya tidak berubah.
- [ ] Direct article/review writes, wrong-email JWT, authenticated non-editor, dan role tidak sah ditolak.
- [ ] `sources`, `imageSourceUrl`, `recordMeta` sensitif, IDs/flags/notas dalaman tiada dalam JSON awam.
- [ ] Account rasmi disahkan; tepat satu role `chief_editor`; signup kekal disabled.
- [ ] Auth callback/recovery berfungsi pada origin Workers HTTPS yang tepat; tiada redirect wildcard.
- [ ] Login rasmi → draft → edit → review → publish → URL awam → browser/peranti kedua lulus.
- [ ] Backup, runbook rollback, operator, dan release approval direkodkan sebelum deployment.

## Risiko terbuka

1. Tiada Supabase staging tersedia; belum ada bukti PostgREST/Auth/JWT/session/Storage sebenar. PGlite bukan bukti production safety.
2. Tiada scheduled publishing worker. `scheduledAt` ialah metadata sahaja dan portal tidak menerbitkan sendiri pada waktu yang ditetapkan.
3. Taksonomi kategori statik; tiada kategori CRUD, assignments/reporters, inbox, analytics, calendar, homepage/identity editing dalam skop single-editor.
4. Supabase URL/key app belum dikonfigurasi dalam deployment dan akaun rasmi/role belum dicipta; login/publishing belum boleh berfungsi live.
5. Upload file dan metadata berada pada servis berasingan, bukan transaksi silang-servis; route ada cleanup compensating action tetapi ini belum diuji di Storage Supabase sebenar.
6. Candidate mengandaikan `public` kosong dan bucket ID `newsroom-media` belum wujud atau sudah sepadan tepat. Perbezaan memerlukan hentikan pemasangan, bukan override automatik.
7. Semakan bebas SQL dan uji staging belum selesai; **candidate belum boleh dianggap selamat/production-ready**.
