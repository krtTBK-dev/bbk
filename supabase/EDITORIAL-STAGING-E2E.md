# Ketua Editor — E2E Supabase staging

Ujian ini menjalankan aliran browser → API app → Supabase untuk profil Ketua Editor, artikel/review, kategori, tetapan portal, pengumuman dan media. Ia hanya untuk aplikasi serta projek Supabase staging yang berasingan daripada production; ia tidak menjalankan atau mengaktifkan Migration 0004.

## Prasyarat

Sediakan deployment aplikasi staging yang menggunakan projek Supabase staging yang sama, serta akaun rasmi Ketua Editor yang disahkan dan mempunyai role `chief_editor` dalam projek itu. Simpan semua nilai rahsia melalui environment/secret manager; jangan commit `.env` atau letak password/key dalam chat.

Environment yang diperlukan:

- `BBK_E2E_APP_URL` — origin HTTPS aplikasi staging.
- `BBK_E2E_SUPABASE_URL` — URL HTTPS projek Supabase staging.
- `BBK_E2E_PROJECT_REF` — ref yang mesti sepadan dengan hostname URL Supabase.
- `BBK_E2E_SUPABASE_ANON_KEY` — publishable/anon key staging.
- `BBK_E2E_EDITOR_EMAIL` dan `BBK_E2E_EDITOR_PASSWORD` — akaun ujian Ketua Editor yang disahkan.
- `BBK_E2E_STAGING_MUTATION_APPROVAL=I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET` — pengesahan eksplisit bahawa target bukan production dan data ujian dibenarkan.

Runner menolak ref production BBK, memeriksa identiti dan role sebelum ujian, dan menyimpan snapshot portal sebelum perubahan. Ia memulihkan tetapan/pengumuman melalui RPC dan membaca semula row untuk memastikan padanan snapshot—walaupun ujian Playwright gagal.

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
