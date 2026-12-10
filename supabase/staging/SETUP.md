# BBK editorial staging setup

Target staging khusus: projek Supabase `xoilwpfffnhzemvftwxs` (`bbk-staging`, `ap-southeast-1`). Semua operasi workflow mesti dijalankan pada branch `bbk-mvp-staging`. Jangan salin migration staging ke production atau branch Worker production.

## 1. Bootstrap staging baharu

Gunakan operasi manual `bootstrap-schema` hanya untuk database staging yang benar-benar kosong. Ia memasang migration pertama sahaja:

- `20261206130000_bbk_editorial_staging_bootstrap`

Jangan jalankan operasi bootstrap ini semula pada staging yang sudah mempunyai migration atau data editorial.

## 2. Pasang RBAC dan onboarding

Selepas bootstrap berjaya, jalankan operasi manual `apply-rbac-schema`. Operasi ini untuk staging baharu yang migration ledger-nya setakat bootstrap; ia memasang migration 2 hingga 5 dan menguji RBAC/onboarding melalui PGlite.

Migration 4 memasang predicate `public.is_bbk_editor()` dan role editor. Migration 5 membetulkan bootstrap initial Chief supaya ACL `service_role` menjadi sempadan kebenaran.

**Jangan jalankan operasi prefix ini pada staging yang sudah merekodkan migration 6–14.** Staging semasa sudah mempunyai kesemua 14 versi tersebut. Untuk staging sedia ada, gunakan operasi `apply-followup-migrations` yang memuatkan keseluruhan 14 fail supaya local source dan remote ledger diperiksa bersama.

## 3. Pasang empat polisi Storage melalui Dashboard

Selepas migration 4 berjaya, buka Supabase Dashboard → projek `bbk-staging` → Storage → Policies. `storage.objects` ialah objek yang diurus oleh Supabase; polisi berikut mesti dicipta melalui UI Dashboard, bukan melalui migration SQL, SQL Editor sebagai `postgres`, atau `SET ROLE`.

Pasang **tepat empat** polisi berikut, sepadan dengan `supabase/staging/storage_policies_editorial.sql`:

1. `bbk_newsroom_media_editor_select` — SELECT untuk `authenticated`; USING `bucket_id = 'newsroom-media' AND public.is_bbk_editor()`.
2. `bbk_newsroom_media_editor_insert` — INSERT untuk `authenticated`; WITH CHECK mengesahkan bucket `newsroom-media`, `public.is_bbk_editor()` dan `owner_id = auth.uid()::text`.
3. `bbk_newsroom_media_editor_update` — UPDATE untuk `authenticated`; USING dan WITH CHECK kedua-duanya terhad kepada bucket `newsroom-media` dan `public.is_bbk_editor()`.
4. `bbk_newsroom_media_editor_delete` — DELETE untuk `authenticated`; USING terhad kepada bucket `newsroom-media` dan `public.is_bbk_editor()`.

Pastikan tiada polisi tambahan atau polisi lama yang boleh meluaskan akses. Bucket digunakan untuk bacaan objek awam melalui URL; polisi SELECT ini memberi senarai/pengurusan objek hanya kepada editor yang disahkan. Wartawan tidak mendapat hak Storage write.

Migration `20261208051151_bbk_newsroom_media_editor_policies` ialah **pengesahan sahaja**. Ia memeriksa empat nama, role, command dan predicate yang dijangka; ia tidak mencipta, mengubah atau memadam polisi Storage. Jika semakan gagal, hentikan dan betulkan melalui Dashboard sebelum sambung.

## 4. Reconcile migration 6–14

Selepas empat polisi Dashboard dipasang, jalankan operasi manual `apply-followup-migrations`.

Operasi ini:
- menyemak semua 14 fail sumber dan pemetaan timestamp melalui `npm run test:staging:migration-chain`;
- membina direktori migration sementara dengan **kesemua 14 versi** dalam urutan asal;
- menjalankan `supabase db push --dry-run` dahulu;
- hanya jika dry-run berjaya, menjalankan `supabase db push` kepada projek staging tetap `xoilwpfffnhzemvftwxs`.

Operasi `deploy-and-e2e` juga menjalankan rekonsiliasi penuh ini sebelum deployment, kemudian meneruskan build/deploy Worker staging dan browser-to-API-to-Supabase acceptance.

### Provenance migration

Migration bagi versi `20261208051151` hingga `20261208080000` ialah **rekonstruksi sumber** yang dibina pada 11 Disember 2026 daripada katalog PostgreSQL staging, function definition/ACL yang dibaca sahaja, dan baseline SQL yang disemak. Ia bukan dakwaan salinan byte-for-byte fail sejarah asal. Setiap fail mengandungi komen `RECONSTRUCTED SOURCE` supaya asal-usulnya jelas.

Versi `20261209212120`, `20261209213418`, `20261210004416`, `20261210044143` dan `20261210115159` dipulihkan daripada fail sumber di branch sejarah integration/ops. Jangan ubah timestamp atau menamakan semula migration yang sudah direkodkan dalam remote ledger.

Jika dry-run melaporkan version drift, hentikan. Jangan gunakan `supabase migration repair`, jangan padam rekod remote dan jangan reset database semata-mata untuk menjadikan senarai hijau.

## 5. Akaun ujian editorial staging

Jangan gunakan identiti production Chief Editor. Workflow memerlukan tiga identiti staging berasingan, confirmed dan disimpan hanya dalam GitHub Environment `editorial-staging`:

- `BBK_STAGING_CHIEF_TEST_EMAIL` / `BBK_STAGING_CHIEF_TEST_PASSWORD`
- `BBK_STAGING_ASSISTANT_TEST_EMAIL` / `BBK_STAGING_ASSISTANT_TEST_PASSWORD`
- `BBK_STAGING_JOURNALIST_TEST_EMAIL` / `BBK_STAGING_JOURNALIST_TEST_PASSWORD`

E-mel yang digunakan tidak boleh sama dengan `krtbukitkepayang@gmail.com`. Jangan masukkan kata laluan atau token dalam source code, commit atau chat. Provisioner staging menggunakan approval khusus `BBK_STAGING_MUTATION_APPROVAL` dengan nilai `I_APPROVE_TEST_DATA_ON_THIS_NONPRODUCTION_TARGET`.

Provisioner mengesahkan tiga akaun dan peranan melalui Auth/RPC. Jangan memasukkan role terus ke `editorial_roles`, menyalin Auth pengguna production, atau memadam invitation/account secara manual jika proses provisioning berhenti separuh jalan.

## 6. Deployment dan acceptance

Jalankan `deploy-and-e2e` hanya selepas:
1. migration RBAC prefix telah dipasang jika staging baru;
2. empat polisi Storage telah disahkan melalui Dashboard;
3. rekonsiliasi 14 migration lulus dry-run;
4. tiga identiti staging disahkan;
5. URL/host staging dan semua rahsia deployment telah ditetapkan pada GitHub Environment.

Workflow membina dan deploy Worker berasingan `bbk-editorial-staging`. Ia tidak deploy Worker production `bbk`. Kunci service-role pemulihan hanya dihantar kepada runner yang perlu membuat recovery; ia tidak dimasukkan ke Worker vars atau browser context.

Konfigurasi GitHub Environment `editorial-staging`:

**Variables**
- `BBK_STAGING_APP_URL` — URL HTTPS Worker staging.
- `BBK_STAGING_APP_HOST` — hostname tepat yang sepadan dengan URL.
- `BBK_PRODUCTION_APP_HOSTS` — senarai semua production hostname termasuk custom domain.

**Secrets**
- `BBK_STAGING_SUPABASE_ACCESS_TOKEN` dan `BBK_STAGING_DB_PASSWORD` — akses staging khusus.
- `BBK_STAGING_CLOUDFLARE_API_TOKEN` dan `BBK_STAGING_CLOUDFLARE_ACCOUNT_ID` — deployment staging sahaja.
- `BBK_STAGING_SUPABASE_ANON_KEY` dan `BBK_STAGING_SUPABASE_SERVICE_ROLE_KEY`.
- `BBK_STAGING_RECOVERY_SERVICE_ROLE_KEY` — recovery runner sahaja; bukan Worker secret.
- `BBK_STAGING_EDITORIAL_OUTBOX_SECRET`, `BBK_STAGING_INITIAL_CHIEF_BOOTSTRAP_SECRET`, `BBK_STAGING_EDITORIAL_OPERATOR_SECRET`.
- Tiga set credential Chief/Assistant/Journalist di atas.
- `BBK_STAGING_MUTATION_APPROVAL`.

Build hijau atau bootstrap schema sahaja bukan bukti E2E. Acceptance dianggap lulus hanya apabila workflow melengkapkan browser → API → Supabase dan recovery checks dengan keputusan berjaya.

## 7. Batas operasi

Semua migration di sini khusus untuk `xoilwpfffnhzemvftwxs`. Jangan jalankan candidate SQL, migration staging, atau ujian data staging terhadap `mplzoqudbzrevhehghbc` (production). Pengaktifan production kekal NO-GO sehingga backup dan pemulihan database serta bytes Storage disahkan secara berasingan, SQL disemak bebas, dan CTO meluluskan release.
