# Sambungan Supabase — Konfigurasi Belum Aktif

Dokumen ini menyatakan dengan tepat **apa yang sudah ada**, **apa yang belum disambungkan**, dan **apa yang perlu dilakukan** sebelum portal boleh berjalan atas backend sebenar.

> Status keseluruhan: **TIADA INTEGRASI AKTIF.** Aplikasi versi ini menyimpan semua data dalam `localStorage` pelayar. `/admin` menggunakan pemilihan peranan demo tanpa kata laluan. Semua tindakan editorial berfungsi pada tahap UI sahaja.

---

## 1. Apa yang sudah disediakan dalam repositori

| Perkara | Lokasi | Status |
| --- | --- | --- |
| Skema jadual + enum | `supabase/migrations/0001_initial_schema.sql` | Ditulis, belum dijalankan |
| Polisi RLS untuk 16 jadual | Fail yang sama | Ditulis, belum diuji pada Supabase |
| Fungsi bantuan `has_role`, `is_editor`, `current_reporter_id` | Fail yang sama | Ditulis |
| Polisi storan `newsroom-media` | Hujung fail | Ditulis, bucket belum dibuat |
| Templat pembolehubah persekitaran | `.env.example` | Ada, nilai kosong |

## 2. Apa yang BELUM ada

- Projek Supabase (URL, anon key, service role key) — **belum dibuat dan belum dimasukkan**.
- Klien Supabase (`@supabase/supabase-js`, `@supabase/ssr`) — **belum dipasang**.
- Adapter data: `context/newsroom.tsx` masih membaca/menulis `localStorage`.
- Auth UI: tiada halaman log masuk, tiada middleware sesi, tiada `auth.users` sebenar.
- Middleware perlindungan `/admin`.
- Endpoint pelayan untuk `complaints` dan `analytics_events`.
- Jadual penerbitan sebenar (`pg_cron` atau edge function berjadual).

## 3. Langkah penyambungan (urutan disyorkan)

1. **Cipta projek Supabase** dan jalankan migration:
   ```bash
   supabase link --project-ref <ref>
   supabase db push          # atau tampal fail SQL dalam SQL Editor
   ```
2. **Cipta bucket** `newsroom-media` (private), kemudian jalankan blok polisi storan di hujung migration.
3. **Pasang klien**:
   ```bash
   npm install @supabase/supabase-js @supabase/ssr
   ```
4. **Tetapkan env** pada hos (bukan dalam Git):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>   # hanya pelayan
   ```
5. **Buat akaun staf** melalui Supabase Auth (jemputan e-mel), kemudian masukkan baris dalam `profiles`, `user_roles` dan `reporters` mengikut peranan.
6. **Tulis semula `NewsroomProvider`** supaya operasi CRUD memanggil Supabase dan bukan `localStorage`. Elakkan mengekalkan dua sumber kebenaran.
7. **Tambah middleware** yang menyemak sesi pada `/admin/*` dan mengalih keluar pengguna tanpa peranan editor/reporter.
8. **Uji RLS** dengan tiga akaun sebenar: editor, wartawan A, wartawan B.
   - Wartawan B **tidak boleh** membaca atau mengemas kini artikel wartawan A.
   - Wartawan **tidak boleh** menetapkan `status = 'published'`.
   - Pembaca tanpa sesi **tidak boleh** membaca artikel `pending_review` atau `complaints`.
9. **Pindahkan penjadualan** daripada pemprosesan klien kepada `pg_cron`/edge function.
10. **Aktifkan semula `robots.index`** hanya selepas domain rasmi dan pengesahan editorial dibuat.

## 4. Keputusan reka bentuk penting

- **Artikel awam** mesti `status = 'published'` **dan** `published_at <= now()`. Dikuatkuasakan oleh polisi RLS *dan* `constraint published_requires_timestamp`.
- **Wartawan tidak boleh menerbitkan**: polisi `articles_reporter_update` menghadkan status yang dibenarkan. Hanya `articles_editor_all` membenarkan `published`, `scheduled`, `archived`, `retracted`.
- **Data aduan tiada polisi awam**. Penghantaran mesti melalui endpoint pelayan dengan validasi, had kadar dan pemadaman data.
- **Kunci perkhidmatan** tidak boleh berada dalam pembolehubah `NEXT_PUBLIC_*`.
- **Keahlian biro** mempunyai lajur `verified`; halaman awam hanya memaparkan nama ahli apabila `verified = true`.

## 5. Risiko yang perlu diterima pemilik projek

| Risiko | Kesan | Mitigasi |
| --- | --- | --- |
| Semua kandungan demo hilang bila localStorage dibersihkan | Portal kosong pada peranti baharu | Migrasi ke Supabase sebelum pelancaran |
| Tiada pengesahan identiti editor | Sesiapa yang membuka `/admin` boleh mencuba aliran kerja | Auth + middleware sebelum pelancaran |
| Analitik hanya pada satu pelayar | Keputusan editorial tersasar | Acara pelayan atau alat analitik sah |
| Tiada semakan lesen imej automatik | Risiko hak cipta | Gantikan dengan foto sendiri + kredit |
