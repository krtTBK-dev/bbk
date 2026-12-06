# Ketua Editor — E2E Supabase staging

Ujian ini menjalankan aliran browser → API app → Supabase untuk profil Ketua Editor, artikel/review, kategori, tetapan portal, pengumuman dan media. Ia hanya untuk aplikasi serta projek Supabase staging yang berasingan daripada production; ia tidak menjalankan atau mengaktifkan Migration 0004.

## Prasyarat

Sediakan deployment aplikasi staging yang menggunakan projek Supabase staging yang sama, serta akaun rasmi Ketua Editor yang disahkan dan mempunyai role `chief_editor` dalam projek itu. Pada runtime aplikasi staging (bukan hanya runner), tetapkan `BBK_DEPLOYMENT_ENVIRONMENT=staging`; endpoint `/api/editorial/identity` membaca runtime Supabase URL, canonical app host dan environment deployment yang digunakan aplikasi. Runner menolak jika identity endpoint tidak mengesahkan projek, host permintaan, canonical host dan environment staging yang sepadan. Sebagai guard tambahan terhadap custom domain, senarai production host wajib dibekalkan dan hostname sasaran mesti sama dengan hostname staging yang diluluskan serta tidak tersenarai sebagai production. Nilai environment kosong/tidak dikenali ditolak.

Simpan semua nilai rahsia melalui environment/secret manager; jangan commit `.env` atau letak password/key dalam chat.

Environment yang diperlukan:

- `BBK_E2E_APP_URL` — origin HTTPS aplikasi staging.
- `BBK_E2E_STAGING_APP_HOST` — hostname staging yang diluluskan; mesti sepadan tepat dengan host `BBK_E2E_APP_URL`.
- `BBK_E2E_PRODUCTION_APP_HOSTS` — senarai wajib semua hostname production, dipisahkan koma, termasuk custom domain; runner menolak host sasaran yang tersenarai walaupun metadata environment tersalah konfigurasi.
- `BBK_E2E_SUPABASE_URL` — URL HTTPS projek Supabase staging.
- `BBK_E2E_PROJECT_REF` — ref yang mesti sepadan dengan hostname URL Supabase.
- `BBK_E2E_SUPABASE_ANON_KEY` — publishable/anon key staging.
- `BBK_E2E_STAGING_RECOVERY_SERVICE_ROLE_KEY` — service-role key staging untuk pembersihan *metadata media ujian sahaja*; ia disahkan terhadap projek staging dan tidak dipass kepada proses Playwright/browser.
- `BBK_E2E_EDITOR_EMAIL` dan `BBK_E2E_EDITOR_PASSWORD` — akaun ujian Ketua Editor yang disahkan.
- `BBK_E2E_STAGING_MUTATION_APPROVAL=I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET` — pengesahan eksplisit bahawa target bukan production dan data ujian dibenarkan.

Runner menolak ref production BBK, memeriksa identiti runtime app dan role sebelum ujian, serta menyimpan snapshot sebelum perubahan. Run ID unik membolehkan pemulihan mengenal pasti artikel dan media ujian; snapshot turut menyimpan kategori asal, profil Auth dan kandungan portal. Pemulihan soft-delete artikel ujian (baris/audit dikekalkan), mengembalikan kategori asal, membuang objek Storage dan metadata media ujian, memulihkan metadata profil serta kandungan portal, kemudian membaca semula kategori/profil/portal untuk pengesahan. Recovery service-role key digunakan hanya pada proses runner untuk membuang row media yang dicipta oleh run ID itu dan tidak diberikan kepada proses Playwright atau aplikasi. Jika mana-mana langkah gagal, snapshot dikekalkan dan runner keluar dengan status gagal.

## Jalankan

```sh
npm run test:e2e:staging-editor
```

Jika proses ujian terhenti dan meninggalkan `.bbk-editorial-staging-recovery.json` (fail ini diabaikan Git), gunakan environment projek yang sama dan jalankan mod pemulihan sahaja:

```sh
BBK_E2E_STAGING_RECOVER_ONLY=1 npm run test:e2e:staging-editor
```

Mod pemulihan memeriksa bahawa ref sepadan dengan snapshot, memulihkan kandungan portal, mengesahkan data baca balik, kemudian membuang snapshot. Jika pemulihan gagal, fail snapshot dikekalkan untuk cubaan pemulihan seterusnya. Jangan mulakan ujian baharu selagi snapshot tertangguh.

Ujian ini menghasilkan rekod ujian sementara. Jalankan hanya pada staging khusus yang boleh menerima data ujian; Migration 0004 dan production kekal di luar skop.
