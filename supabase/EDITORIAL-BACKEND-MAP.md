# Peta penyimpanan editorial BBK

**Skop operasi:** seorang Ketua Editor sahaja. Ini inventori tingkah laku kod, bukan bukti backend live. Production masih belum menerima migration/role/konfigurasi app; tiada data operasi patut dianggap telah tersimpan sebelum aktivasi diluluskan.

## Dipersist ke Supabase apabila migration 0004 dan app dikonfigurasi

| Aliran | API/objek | Sifat persistence |
|---|---|---|
| Artikel: cipta draf, edit, submit/review, publish/unpublish, schedule metadata, archive/retract/correction | `PUT /api/editorial/articles` → RPC `save_editorial_change`; jadual `editorial_articles` + `editorial_reviews` | Artikel dan review/audit satu transaksi DB. Public view hanya published/due/non-deleted. Schedule tidak auto-publish (tiada cron). |
| Soft-delete artikel | `DELETE /api/editorial/articles` → `delete_editorial_article` | Row artikel dikekalkan dan review audit direkod atomik. |
| Tetapan portal dan announcement add/toggle/delete | `PUT /api/editorial/site-content` → `save_editorial_site_content`; `editorial_site_content` | RPC menolak edit `organizationVerified`; public view menapis announcement inactive dan allow-list settings. |
| Metadata aset manual melalui URL HTTPS | `/api/editorial/media` PUT; `editorial_media` | Metadata persist. URL HTTPS bukan upload Storage. Data URI ditolak. |
| Upload/ganti imej | `/api/editorial/media` POST → Storage bucket `newsroom-media` + metadata DB | JPEG/PNG/WebP/GIF sehingga 10 MiB. Penggantian menyimpan salinan byte asal dalam memori sebelum overwrite; jika metadata gagal, Storage dan metadata dipulihkan berasingan dan route lapor jika salah satu rollback gagal. Upload baharu cuba membersihkan objek jika insert metadata gagal. Storage dan DB bukan transaksi atomik. |
| Sembunyi aset media dari pustaka | `/api/editorial/media` DELETE | Soft-delete metadata; objek Storage dikekalkan supaya pautan artikel tidak rosak. |
| Akaun Ketua Editor dan role | Supabase Auth + `editorial_roles` | Akaun manual diundang; role manual satu baris. Tiada signup/bootstrap awam. |
| Kategori: cipta/edit dan nyahaktifkan | `/api/editorial/categories` → RPC `save_editorial_category` / `deactivate_editorial_category`; jadual `editorial_categories` | RPC menguatkuasakan slug unik, kategori aktif terakhir dan slug yang sedang digunakan artikel. Kegagalan Supabase dilapor sebagai 503; input tidak sah 400; kategori tiada 404. |

`context/newsroom.tsx` hydrate artikel, site content, media dan reviews daripada API tanpa cache. Mutation artikel/site content menukar state UI hanya selepas API berjaya. Tiada sumber `localStorage` untuk kandungan editorial.

## Belum menggunakan backend — tidak diperlukan untuk operasi single-editor

| State/fungsi konteks | Kod semasa | Keputusan skop |
|---|---|---|
| Assignments (`createAssignment`, `updateAssignmentStatus`) | `setState` memori sahaja | Tiada aliran tugasan wartawan dibina; jangan gunakan sebagai rekod operasi. |
| Reporter profiles (`updateReporter`, `addReporter`, `removeReporter`) dan `activeRole`/`activeReporterId` simulator | `setState` memori sahaja | Tiada akaun wartawan, pendaftaran, CRUD atau peranan wartawan. Server hanya mengenal Chief Editor. |
| Bureaus (`verifyBureauInformation`) | `setState` memori sahaja | Tiada pengurusan biro; `organizationVerified` dikawal operator di DB/RPC dan bukan UI ini. |
| Inbox/mesej (`addMessage`, `markMessageRead`) | `setState` memori sahaja | Tiada inbox editorial; form awam tidak menjadi tiket atau disimpan backend dalam skop ini. |
| Analytics (`trackEvent`) | No-op | Tiada tracking/persistence/angka rekaan. |
| Assignment status update dalam `saveReport` | Artikel boleh dipersist, assignment state tidak | Tiada workflow tugasan yang boleh dijanjikan; artikel memakai identiti “Ketua Editor” pada backend. |

State-tempatan ini hanya API context untuk legasi UI, bermula kosong (tiada data demo). Ia hilang apabila provider dimuat semula dan **bukan** rekod yang boleh dipulihkan. Jangan aktifkan menu/CTA yang menawarkannya sebagai operasi sebenar. Pengembangan wartawan, tugasan, inbox dan analytics di luar skop arahan ini.

## Nota status media

Paparan Pustaka Media kini memanggil API metadata dan cuba senaraikan prefix Storage melalui sesi editor. Ia menunjukkan status “sedang disemak”, “bucket boleh dicapai” atau “belum dikonfigurasi/tidak dapat dicapai”. Pemeriksaan itu ialah probe HTTP ketika runtime; ia tidak membuktikan keseluruhan policy/config telah diaudit. Status Supabase Storage service yang sihat tidak bermakna bucket BBK wujud.
