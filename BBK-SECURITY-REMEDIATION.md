# BBK — Peringkat 3: Cadangan Remediation Keselamatan Supabase

- **Status:** calon untuk semakan CTO sahaja — bukan migration yang diluluskan atau dijalankan
- **GitHub baseline:** `main` @ `a1086a8a1edc18bbf5426851fd1d6c1975365ab0`
- **Projek Supabase:** `mplzoqudbzrevhehghbc` (`ap-northeast-2`, PostgreSQL 17)
- **Fail asal:** `supabase/migrations/0001_initial_schema.sql`
- **Calon SQL:** `supabase/candidates/0002_security_remediation_candidate.sql`
- **Static tests:** `scripts/test_bbk_security_remediation.py`

> **PENTING — jangan jalankan.** Fail calon diletakkan di luar `supabase/migrations/` dengan sengaja. Ia memerlukan migration `0001` sudah berjaya digunakan, mengandaikan pelaksanaan sebagai `postgres`, dan akan mengubah grants, polisi, fungsi, view serta trigger jika dijalankan. Semakan audit mendapati jadual BBK belum wujud pada projek semasa; preflight calon akan berhenti jika `0001` belum dipasang. Tiada migration, DDL atau perubahan Supabase dijalankan dalam tugasan ini.

## 1. Asas dan penemuan audit yang ditangani

Pemeriksaan read-only terdahulu mengesahkan:

- Tiada 16 jadual BBK, custom type atau polisi aplikasi dalam `public`; senarai migration Supabase kosong.
- Default ACL untuk jadual `public` baharu memberi `anon` dan `authenticated` hak terlalu luas, termasuk `TRUNCATE`, `TRIGGER`, `REFERENCES` dan `MAINTAIN`. RLS tidak mengawal semua privilege tersebut.
- Polisi asal membaca terus dari jadual asas. `bureaus_public_read` membenarkan `USING (true)` walaupun jadual mempunyai medan `members`/`verified`; polisi artikel dan perniagaan pula menapis baris tetapi tidak menyembunyikan kolum dalaman/peribadi.
- `profiles.active` dan `reporters.active` tidak digunakan oleh fungsi role asal. Polisi kemas kini reporter tidak mengehadkan kolum yang berubah.
- Aplikasi BBK belum menggunakan Supabase SDK; state/auth prototaip masih disimpan dalam `localStorage`.

## 2. Skop perubahan calon SQL

`0002_security_remediation_candidate.sql` direka sebagai **migration susulan** kepada `0001`, bukan pengganti skema dan bukan arahan untuk digunakan sekarang. Ia:

1. **Gagal awal jika prasyarat tidak dipenuhi.** Memeriksa semua 16 jadual asas, `storage.objects`, role Supabase dan `current_user = 'postgres'`.
2. **Mengetatkan default ACL** untuk pencipta objek `postgres` dan `supabase_admin`: tiada grants automatik jadual/sequences kepada `PUBLIC`, `anon` atau `authenticated`; `service_role` hanya mendapat hak DML/sequence minimum yang disenaraikan.
3. **Mengunci helper role** dengan `search_path=pg_catalog`; `has_role`/`is_editor` mensyaratkan profil aktif dan `current_reporter_id` mensyaratkan profil serta reporter aktif. EXECUTE diberi secara eksplisit kepada role yang memerlukan fungsi RLS.
4. **Mengehadkan permukaan bacaan awam.** Mengalih polisi baca terus untuk artikel, media artikel, pengumuman, aktiviti, perniagaan dan produk. Menyediakan security-barrier views dengan kolum/predikat tetap; view direktori tidak mendedahkan `owner_name` atau `contact`, view artikel tidak mendedahkan `review_note`, `scheduled_at` atau `created_by`, dan view biro hanya memaparkan rekod `verified`.
5. **Memperincikan grants** pada jadual aplikasi dan mengehadkan kemas kini profil terus kepada `display_name`. `service_role` kekal role pelayan yang dipercayai dan tidak boleh digunakan pada klien.
6. **Menambah trigger guard** untuk menghalang reporter mengubah medan editor/penerbitan pada artikel atau medan selain status/pautan artikel pada assignment. Helper juga mengemas kini `updated_at` artikel/assignment.
7. **Mengehadkan laluan upload reporter** dalam polisi `storage.objects`. Calon tidak mencipta bucket dan tidak membolehkan bacaan awam fail Storage.
8. **Mengekalkan `rls_auto_enable()` tanpa mengubah ACL/event trigger sedia ada.** Fungsi itu perlu semakan berasingan di staging kerana ia digunakan oleh event trigger `ensure_rls`.

### Perubahan berbanding migration asal

| Area | Migration asal `0001` | Calon `0002` |
|---|---|---|
| Grants/default ACL | Tiada `GRANT`/`REVOKE`; default ACL projek terlalu luas | Revokes default dan grants eksplisit least-privilege |
| Bacaan awam | Polisi pada jadual asas; sesetengahnya mendedahkan semua kolum | View awam dengan medan terpilih dan syarat penerbitan/pengesahan |
| Biro | `bureaus_public_read USING (true)` | Hanya `verified = true` |
| Artikel/perniagaan | Row filter sahaja; kolum dalaman/peribadi masih boleh dipilih | View mengecualikan `review_note`, `owner_name`, `contact` dan medan dalaman lain |
| Role aktif | Flag `active` tidak diperiksa helper | Helper hanya mengenali profil/reporter aktif |
| Perubahan oleh reporter | RLS mengawal baris/status, bukan keseluruhan set kolum | Trigger menyekat perubahan field editor/penerbitan dan assignment |
| Storage | Reporter upload hanya perlu mempunyai reporter ID | Upload reporter dikaitkan dengan owner dan prefix reporter |
| Status pelaksanaan | Skema asal belum digunakan pada projek | Calon sahaja; tidak diletakkan dalam folder migration automatik |

**Perkara belum diselesaikan dalam calon:** fungsi `rls_auto_enable()` dikekalkan untuk elak risiko memutuskan event trigger tanpa staging test. Bucket `newsroom-media`, signed URL bagi media awam, endpoint complaints/analytics, integrasi Auth dan sambungan aplikasi tidak dibina di sini. Ini memerlukan keputusan CTO serta reka bentuk runtime berasingan.

## 3. Ujian keselamatan dan keputusan

### Ujian statik yang dijalankan — PASS

1. **Parser PostgreSQL (Pglast):** 97 statement peringkat atas berjaya diparse. Ini mengesahkan tatabahasa SQL luaran, bukan kesahihan runtime objek atau badan PL/pgSQL terhadap database sebenar.
2. **Static test suite:** `python -m unittest discover -s scripts -p 'test_bbk_security_remediation.py' -v` — **10 ujian lulus**:
   - calon berada di luar folder migration automatik dan berlabel “DO NOT RUN”;
   - preflight meliputi semua 16 jadual asas;
   - default ACL untuk `postgres` dan `supabase_admin` menarik grants `anon`/`authenticated`;
   - polisi baca awam pada jadual sensitif dibuang;
   - view awam menapis baris dan mengecualikan kolum dalaman/peribadi yang ditetapkan;
   - tiada grant `SELECT` terus kepada `anon` pada jadual asas artikel/biro/perniagaan;
   - helper definer meminimumkan search path dan memeriksa flag `active`;
   - trigger reporter ditakrif dan dipasang pada jadual yang betul;
   - polisi upload mengikat prefix reporter dan calon tidak mencipta bucket;
   - calon menyasarkan polisi `bureaus_public_read` asal yang tidak terhad.

### Ujian integrasi yang dirancang — NOT RUN

Ujian ini **tidak** dijalankan kerana calon tidak dilaksanakan dan projek semasa belum mempunyai jadual `0001`:

| Ujian | Hasil yang mesti dibuktikan pada staging selepas kelulusan | Keputusan sekarang |
|---|---|---|
| Grants | `anon`/`authenticated` tiada `TRUNCATE`, `TRIGGER`, `MAINTAIN` pada jadual BBK; `service_role` hanya tersedia di backend | NOT RUN |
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

## 4. Risiko yang memerlukan semakan CTO

1. Penggunaan `postgres` sebagai owner security-barrier views dan interaksi view dengan RLS perlu disahkan pada staging.
2. Grants kepada `authenticated` masih memerlukan ujian role-switched bagi setiap polisi; `service_role` mempunyai `BYPASSRLS` dan mesti kekal server-only.
3. Trigger guard mesti diuji dengan `auth.uid()`/`auth.role()` bagi konteks PostgREST sebenar, termasuk service-role backend.
4. `rls_auto_enable()` mempunyai ACL EXECUTE yang luas pada projek semasa. Calon sengaja tidak mengubahnya sebelum kesan terhadap event trigger dibuktikan.
5. Public media belum disediakan: view artikel/media tidak sama dengan akses kepada byte dalam bucket peribadi. Reka bentuk signed URL/endpoint perlu kelulusan berasingan.
6. Pelaksanaan `0001` dan kemudian calon ini ialah keputusan berasingan; audit mengesahkan database semasa belum memenuhi prasyarat calon.

## 5. Penghantaran Git

Fail ini disediakan untuk semakan CTO bersama calon SQL dan ujian statik. Branch Arena bagi sesi ini ditetapkan dan tidak boleh diganti dengan branch baharu; oleh itu penghantaran Git berada pada branch sesi aktif, bukan branch remediation baharu. Tiada merge atau deployment dibuat.
