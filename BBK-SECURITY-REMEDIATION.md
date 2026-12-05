# BBK — Peringkat 3: Cadangan Remediation Keselamatan Supabase

> **Laporan ini ialah snapshot sejarah Pusingan audit terdahulu dan telah digantikan untuk status semasa oleh `supabase/README.md`.** Penemuan legacy 0001/0002 dan kenyataan bahawa Auth signup dibuka atau state newsroom dibaca dari localStorage tidak menggambarkan kod/projek yang disahkan pada 2026-12-05. Audit semasa: signup disabled; migrations `[]`; tiada relasi `public`, pengguna Auth atau Storage bucket; app tidak membaca/menulis `localStorage` newsroom. Jangan laksanakan arahan lama dalam dokumen ini.

- **Status:** calon untuk semakan CTO sahaja — bukan migration yang diluluskan atau dijalankan
- **Audit baseline:** `main` @ `a1086a8a1edc18bbf5426851fd1d6c1975365ab0`
- **Branch kerja Arena:** `arena/645367b9-bbk` (bercabang daripada `main` @ `1b4c23a280246e397dd06ac72d6d28d13d0a2402`)
- **Projek Supabase:** `mplzoqudbzrevhehghbc` (`ap-northeast-2`, PostgreSQL 17)
- **Fail asal:** `supabase/migrations/0001_initial_schema.sql`
- **Calon SQL:** `supabase/candidates/0002_security_remediation_candidate.sql`
- **Static tests:** `scripts/test_bbk_security_remediation.py`

> **PENTING — jangan jalankan.** Fail calon diletakkan di luar `supabase/migrations/` dengan sengaja. Ia memerlukan migration `0001` sudah berjaya digunakan, mengandaikan pelaksanaan sebagai `postgres`, dan akan mengubah grants, polisi, fungsi, view serta trigger jika dijalankan. Semakan audit mendapati jadual BBK belum wujud pada projek semasa; preflight calon akan berhenti jika `0001` belum dipasang. Tiada migration, DDL atau perubahan Supabase dijalankan dalam tugasan ini.

## 1. Asas dan penemuan audit yang ditangani

Pemeriksaan read-only terdahulu mengesahkan:

- Tiada 16 jadual BBK, custom type atau polisi aplikasi dalam `public`; senarai migration Supabase kosong.
- Default ACL global (merentas schema) dan schema-specific untuk objek `public` baharu memberi `anon` dan `authenticated` hak terlalu luas, termasuk `TRUNCATE`, `TRIGGER`, `REFERENCES` dan `MAINTAIN`. RLS tidak mengawal semua privilege tersebut.
- Polisi asal membaca terus dari jadual asas. `bureaus_public_read` membenarkan `USING (true)`; combined dengan grant SELECT kepada `authenticated`, ia mendedahkan medan seperti `verified_by`/`verified_at`. Polisi artikel dan perniagaan pula menapis baris tetapi tidak menyembunyikan kolum dalaman/peribadi.
- `profiles.active` dan `reporters.active` tidak digunakan oleh fungsi role asal. Polisi kemas kini reporter tidak mengehadkan kolum yang berubah.
- Pengurusan `user_roles` memerlukan admin sedia ada; database semasa tiada pengguna Auth. Tiada prosedur bootstrap pertama yang terhad dan boleh diaudit.
- Snapshot sejarah ketika laporan ini ditulis: aplikasi belum menggunakan Supabase SDK dan menyimpan state prototaip dalam `localStorage`. Ini bukan status semasa.

## 2. Skop perubahan calon SQL

`0002_security_remediation_candidate.sql` direka sebagai **migration susulan** kepada `0001`, bukan pengganti skema dan bukan arahan untuk digunakan sekarang. Ia:

1. **Gagal awal jika prasyarat tidak dipenuhi.** Memeriksa semua 16 jadual asas, `storage.objects`, role Supabase dan `current_user = 'postgres'`.
2. **Mengetatkan default ACL global dan schema-specific** bagi pencipta objek `postgres` dan `supabase_admin`. Global `REVOKE` membuang grant diwarisi; `IN SCHEMA public` diulang berasingan. Global revoke termasuk `service_role` kerana ACL global dan schema-specific digabungkan: `REVOKE IN SCHEMA public` tidak boleh membatalkan privilege yang diwarisi daripada default global. Ini diperlukan supaya grant `service_role` boleh diberi semula secara terhad pada `public`; ia turut mengubah default untuk objek masa depan yang dicipta kedua-dua role itu dalam schema bukan-BBK.
3. **Mengunci helper role** dengan `search_path=pg_catalog`; `has_role`/`is_editor` mensyaratkan profil aktif dan `current_reporter_id` mensyaratkan profil serta reporter aktif. EXECUTE diberi secara eksplisit kepada role yang memerlukan fungsi RLS.
4. **Mengehadkan permukaan bacaan awam.** Mengalih polisi baca terus untuk `bureaus`, artikel, media artikel, pengumuman, aktiviti, perniagaan dan produk. Jadual asas `bureaus` hanya boleh dibaca editor melalui polisi `bureaus_editor_write`; tiada lagi polisi SELECT awam di jadual asas. Bacaan umum melalui `public_bureaus` sahaja, yang memaparkan rekod verified dan tidak membawa `verified_by`/`verified_at`. View direktori turut mengecualikan `owner_name`/`contact`, manakala view artikel mengecualikan `review_note`, `scheduled_at` dan `created_by`.
5. **Menyediakan bootstrap admin pertama yang terkawal** melalui `public.bootstrap_first_admin(...)`: hanya sesi `postgres`, tepat satu pengguna Auth yang emailnya disahkan, email sasaran mesti sepadan, tiada admin sedia ada, dan change-reference wajib. Fungsi mencipta profil/peranan dan menulis rekod audit atomik; EXECUTE tidak diberi kepada `PUBLIC`, `anon`, `authenticated` atau `service_role`.
6. **Memperincikan grants** pada jadual aplikasi dan mengehadkan kemas kini profil terus kepada `display_name`. `service_role` kekal role pelayan yang dipercayai dan tidak boleh digunakan pada klien.
7. **Menambah trigger guard** untuk menghalang reporter mengubah medan editor/penerbitan pada artikel atau medan selain status/pautan artikel pada assignment. Helper juga mengemas kini `updated_at` artikel/assignment.
8. **Mengehadkan laluan upload reporter** dalam polisi `storage.objects`. Calon tidak mencipta bucket dan tidak membolehkan bacaan awam fail Storage.
9. **Mengekalkan `rls_auto_enable()` tanpa mengubah ACL/event trigger sedia ada.** Fungsi itu perlu semakan berasingan di staging kerana ia digunakan oleh event trigger `ensure_rls`.

### Perubahan berbanding migration asal

| Area | Migration asal `0001` | Calon `0002` |
|---|---|---|
| Grants/default ACL | Tiada `GRANT`/`REVOKE`; global dan schema-specific default ACL terlalu luas | Global revokes bagi `PUBLIC`, API roles dan `service_role`, diulang `IN SCHEMA public`; service-role grants khusus hanya pada schema aplikasi |
| Bacaan awam | Polisi pada jadual asas; sesetengahnya mendedahkan semua kolum | View awam dengan medan terpilih dan syarat penerbitan/pengesahan |
| Biro | `bureaus_public_read USING (true)` bersama SELECT grant kepada `authenticated` | Tiada public-read policy pada jadual asas; SELECT asas hanya dipenuhi oleh polisi editor; bacaan umum melalui `public_bureaus` tanpa `verified_by`/`verified_at` |
| Artikel/perniagaan | Row filter sahaja; kolum dalaman/peribadi masih boleh dipilih | View mengecualikan `review_note`, `owner_name`, `contact` dan medan dalaman lain |
| Bootstrap admin | Tiada prosedur untuk keadaan auth kosong | Fungsi operator-only dengan precondition satu user disahkan, admin belum wujud, dan audit reference |
| Profiles | Polisi self-read sedia ada tiada privilege `SELECT` API yang sepadan | `authenticated` mendapat `SELECT`; polisi RLS `profiles_self_read` mengehadkan kepada profil sendiri atau editor |
| Role aktif | Flag `active` tidak diperiksa helper | Helper hanya mengenali profil/reporter aktif |
| Perubahan oleh reporter | RLS mengawal baris/status, bukan keseluruhan set kolum | Trigger menyekat perubahan field editor/penerbitan dan assignment |
| Storage | Reporter upload hanya perlu mempunyai reporter ID | Upload reporter dikaitkan dengan owner dan prefix reporter |
| Status pelaksanaan | Skema asal belum digunakan pada projek | Calon sahaja; tidak diletakkan dalam folder migration automatik |

## 3. Prosedur bootstrap admin pertama (cadangan operasi; belum dijalankan)

Audit read-only mendapati `auth.users` kosong dan signup dibuka pada konfigurasi semasa. Oleh itu bootstrap SQL **tidak patut dipanggil** sehingga CTO meluluskan langkah operasi terkawal berikut:

1. CTO keluarkan change/ticket reference yang boleh diaudit.
2. Dalam perubahan berasingan yang diluluskan, sekat signup awam sementara sebelum jemputan pertama dibuat. Perubahan konfigurasi ini **tidak dibuat** oleh kerja ini.
3. Jemput satu akaun staf yang dikenal pasti melalui saluran pentadbiran Auth yang dipercayai. Sahkan alamat email sasaran dan tunggu sehingga email Auth disahkan.
4. Pastikan hanya seorang pengguna Auth wujud. Jalankan `public.bootstrap_first_admin(target_user_uuid, expected_email, display_name, change_reference)` hanya daripada SQL session `postgres`. Routine mengunci transaksi, mengesahkan `session_user`, satu-satunya akaun Auth, email disahkan/sepadan, tiada profil/peranan terdahulu dan tiada admin sedia ada.
5. Routine mencipta `profiles`, memberi satu role `admin`, dan menulis `role_bootstrap_audit` dalam transaksi sama. Audit merekod `target_user_id`, `session_user` operator dan change reference. Jika mana-mana prasyarat gagal, keseluruhan panggilan gagal dan tiada promosi separa.
6. Sahkan role serta audit row melalui pemeriksaan pentadbir yang diluluskan. Tetapkan semula dasar signup kepada konfigurasi yang CTO luluskan dalam perubahan Auth berasingan.

**Pencegahan self-promotion:** tiada EXECUTE kepada `PUBLIC`, `anon`, `authenticated` atau `service_role`; hanya `postgres` diberikan EXECUTE, dan fungsi turut menolak sesi selain `session_user = 'postgres'`. Fungsi tidak menyediakan endpoint/RPC untuk pengguna aplikasi. Dengan auth user count semasa sifar, ia akan menolak panggilan sehingga langkah jemputan terkawal berlaku.

**Perkara belum diselesaikan dalam calon:** fungsi `rls_auto_enable()` dikekalkan untuk elak risiko memutuskan event trigger tanpa staging test. Bucket `newsroom-media`, signed URL bagi media awam, endpoint complaints/analytics, integrasi Auth dan sambungan aplikasi tidak dibina di sini. Ini memerlukan keputusan CTO serta reka bentuk runtime berasingan.

## 4. Ujian keselamatan dan keputusan

### Ujian statik yang dijalankan — PASS

1. **Parser PostgreSQL (Pglast):** 109 statement peringkat atas berjaya diparse. Ini mengesahkan tatabahasa SQL luaran, bukan kesahihan runtime objek atau badan PL/pgSQL terhadap database sebenar.
2. **Static test suite:** `python -m unittest discover -s scripts -p 'test_bbk_security_remediation.py' -v` — **13 ujian lulus**:
   - calon berada di luar folder migration automatik dan berlabel “DO NOT RUN”;
   - preflight meliputi semua 16 jadual asas;
   - global dan `IN SCHEMA public` default ACL diuji berasingan untuk `postgres` serta `supabase_admin` bagi tables, sequences dan functions;
   - grant `SELECT` pada `profiles` diuji bersama polisi `profiles_self_read` asal, yang mengehadkan bacaan kepada pemilik profil atau editor;
   - polisi baca awam pada jadual sensitif dibuang;
   - view awam menapis baris dan mengecualikan kolum dalaman/peribadi yang ditetapkan;
   - tiada grant `SELECT` terus kepada `anon` pada jadual asas artikel/biro/perniagaan;
   - helper definer meminimumkan search path dan memeriksa flag `active`;
   - trigger reporter ditakrif dan dipasang pada jadual yang betul;
   - polisi upload mengikat prefix reporter dan calon tidak mencipta bucket;
   - jadual asas biro hanya menggunakan polisi editor, view awam menapis rekod dan mengecualikan `verified_by`/`verified_at`;
   - bootstrap pertama memerlukan sesi `postgres`, seorang Auth user disahkan, tiada admin, dan menulis audit; tiada grant EXECUTE kepada API roles;
   - calon menyasarkan polisi `bureaus_public_read` asal yang tidak terhad.

### Ujian integrasi yang dirancang — NOT RUN

Ujian ini **tidak** dijalankan kerana calon tidak dilaksanakan dan projek semasa belum mempunyai jadual `0001`. Global `REVOKE` turut mengubah default privilege `service_role` untuk objek **masa depan** yang dicipta `postgres` atau `supabase_admin` dalam schema bukan-BBK; ia tidak mengubah ACL objek bukan-BBK sedia ada. Sebelum keputusan akhir, staging mesti merekod baseline ACL, inventori Supabase-enabled services/workflows yang bergantung pada dua creator roles tersebut, dan lulus smoke/regression selepas rehearsal. Jangan anggap ujian objek disposable sahaja membuktikan workflow tidak terjejas.

| Ujian | Hasil yang mesti dibuktikan pada staging selepas kelulusan | Keputusan sekarang |
|---|---|---|
| Profiles SELECT/RLS | Pengguna membaca profil sendiri; tidak boleh membaca profil pengguna lain; editor boleh membaca profil mengikut `is_editor()`; `anon` tiada SELECT | NOT RUN |
| Global default ACL & workflow | Bandingkan `pg_default_acl` sebelum/selepas; cipta table/sequence/function ujian dalam schema scratch menggunakan kedua-dua creator role; semak privilege terbitan. Kemudian jalankan smoke/regression bagi setiap Supabase service dan workflow yang digunakan projek (contohnya Auth, Storage, Realtime serta DDL/migration automation jika diaktifkan) dan buktikan operasi tidak terjejas | NOT RUN |
| Grants/default ACL public | Semak objek ujian yang dicipta oleh `postgres`/`supabase_admin` di dalam `public`; tiada privilege luas kepada `anon`/`authenticated`, service-role DML hanya pada `public` | NOT RUN |
| Biro base RLS/view | Anon dan authenticated biasa tidak boleh baca `public.bureaus` (termasuk `verified_by`/`verified_at`); editor boleh; view awam hanya beri kolum terpilih untuk verified | NOT RUN |
| Bootstrap admin | API roles tidak boleh EXECUTE; panggilan `postgres` gagal bagi 0 atau >1 Auth user, email tidak disahkan/tidak sepadan, admin sedia ada atau replay; satu panggilan sah menghasilkan satu audit row | NOT RUN |
| View artikel | Anon melihat artikel `published` dengan `published_at <= now()` sahaja; tidak boleh baca `review_note`/`created_by` | NOT RUN |
| Direktori | Biro belum disahkan tidak kelihatan; `owner_name` dan `contact` tidak boleh dipilih daripada view awam | NOT RUN |
| Polisi staff | Pengguna biasa tidak membaca complaints/review dalaman; editor/reporter hanya mendapat rekod yang dibenarkan | NOT RUN |
| Guard artikel | Reporter tidak boleh menerbitkan, menetapkan medan editor, atau mengubah artikel reporter lain | NOT RUN |
| Guard assignment | Reporter hanya boleh mengubah status/pautan artikel sendiri; pautan artikel orang lain ditolak | NOT RUN |
| Active flags | Profil/reporter tidak aktif tidak lagi memenuhi helper `is_editor`/`current_reporter_id` | NOT RUN |
| Storage | Upload reporter di luar prefix miliknya ditolak; tiada akses fail awam tanpa polisi/signed URL yang diluluskan | NOT RUN |
| Event trigger | Selepas perubahan ACL helper, `ensure_rls` masih berfungsi untuk DDL dan RLS diaktifkan | NOT RUN |
| Rollback/rehearsal | Calon boleh diaplikasi/rollback pada salinan disposable tanpa data produksi | NOT RUN |

**Keputusan ujian:** statik lulus; tiada dakwaan ujian runtime, RLS, Storage atau role-switched telah lulus. Calon belum diuji pada database PostgreSQL sebenar.

## 5. Risiko yang memerlukan semakan CTO

1. Global default ACL berkuat kuasa merentas schema hanya bagi objek masa depan yang dicipta oleh `postgres` dan `supabase_admin`. Revokes `service_role` dikekalkan kerana default ACL global tidak boleh dineutralkan oleh schema-specific REVOKE; implikasi kepada objek bukan-BBK masa depan mesti diterima secara eksplisit. Kelulusan akhir bergantung pada inventori dependency, perbandingan `pg_default_acl`, dan lulus smoke/regression semua Supabase-enabled workflows di staging; ujian ini belum dijalankan.
2. Penggunaan `postgres` sebagai owner security-barrier views dan interaksi view dengan RLS perlu disahkan pada staging.
3. Grants kepada `authenticated` masih memerlukan ujian role-switched bagi setiap polisi; `service_role` mempunyai `BYPASSRLS` dan mesti kekal server-only.
4. Trigger guard mesti diuji dengan `auth.uid()`/`auth.role()` bagi konteks PostgREST sebenar, termasuk service-role backend.
5. `rls_auto_enable()` mempunyai ACL EXECUTE yang luas pada projek semasa. Calon sengaja tidak mengubahnya sebelum kesan terhadap event trigger dibuktikan.
6. Bootstrap pertama memerlukan signup awam ditutup sementara melalui perubahan Auth berasingan yang diluluskan. Signup kini dibuka; jika terdapat lebih/kurang daripada satu akaun Auth, fungsi gagal secara sengaja.
7. Public media belum disediakan: view artikel/media tidak sama dengan akses kepada byte dalam bucket peribadi. Reka bentuk signed URL/endpoint perlu kelulusan berasingan.
8. Pelaksanaan `0001` dan kemudian calon ini ialah keputusan berasingan; audit mengesahkan database semasa belum memenuhi prasyarat calon.

## 6. Penghantaran Git

Fail ini disediakan untuk semakan CTO bersama calon SQL dan ujian statik. Branch Arena bagi sesi ini ditetapkan dan tidak boleh diganti dengan branch baharu; oleh itu penghantaran Git berada pada branch sesi aktif, bukan branch remediation baharu. Tiada merge atau deployment dibuat.
