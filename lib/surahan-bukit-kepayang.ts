import type { ContentLabel } from './types';

/**
 * SURAHAN KANDUNGAN — KAJIAN SUMBER AWAM TENTANG BUKIT KEPAYANG
 * ============================================================
 * Artikel di bawah dibina daripada sumber awam yang boleh disemak. Ia BUKAN
 * laporan kejadian oleh wartawan BBK, dan setiap satu membawa label
 * `contentLabel` supaya pembaca dan editor tahu tarafnya.
 *
 * PERATURAN YANG DIPATUHI:
 *  - Tiada tarikh kejadian direka selain yang tercatat dalam sumber.
 *  - Tiada nama penganjur, jumlah peserta, petikan penduduk atau statistik direka.
 *  - Tiada dakwaan bahawa sesuatu aktiviti dianjurkan oleh KRT Taman Bukit
 *    Kepayang melainkan sumber menyatakannya. Penganjur KRT tidak pernah
 *    disahkan oleh mana-mana sumber awam yang disemak.
 *  - Percanggahan antara sumber dinyatakan, bukan dipilih secara senyap.
 *
 * STRUKTUR UNTUK PENGGANTIAN:
 *  Setiap artikel mempunyai `replacementNote` — nota kepada editor tentang apa
 *  yang perlu diganti apabila laporan sebenar tersedia. Artikel ini disimpan
 *  dalam newsroom seperti artikel lain: boleh disunting, diarkib atau dipadam.
 *
 * TARIKH `coverageDate` / `publishedAt` ialah tarikh BAHAN INI DISUSUN (Disember
 * 2026), bukan tarikh kejadian. Tarikh kejadian asal diletakkan dalam
 * `recordDate` dan dinyatakan dalam badan artikel.
 */

export interface SurahanEntry {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  bureauId?: string;
  reporterId: string;
  reporterName: string;
  heroImage: string;
  imageCredit: string;
  imageSourceUrl?: string;
  additionalImages: string[];
  coverageDate: string;
  publishedAt: string;
  sources: string;
  contentLabel: ContentLabel;
  recordDate?: string;
  replacementNote: string;
  lead?: boolean;
  editorPick?: boolean;
  specialReport?: boolean;
  photoStory?: boolean;
}

const TARIKH_SUSUN = '2026-12-03';

export const surahanArticles: SurahanEntry[] = [
  /* ====================================================================== */
  /* A. KHAZANAH HIJAU                                                       */
  /* ====================================================================== */
  {
    id: 'kajian-a1',
    slug: 'bukit-kepayang-khazanah-hijau-di-tengah-pembangunan',
    title: 'Bukit Kepayang: khazanah hijau di tengah pembangunan',
    summary:
      'Sebuah bukit granit setinggi 218 meter yang tersepit antara dua kawasan perumahan, tetapi masih menyimpan bekas penorehan getah, hutan sekunder dan kolam teratai yang dijaga penduduk sendiri.',
    body: `Bukit Kepayang terletak di Seremban, Negeri Sembilan, tersepit antara kawasan perumahan Seremban 2 di sebelah barat dan Taman Bukit Kepayang di sebelah timur. Puncaknya berada pada ketinggian 218 meter dari aras laut.

Menurut catatan seorang penduduk yang diterbitkan The Star pada 9 Ogos 2021, bukit ini ialah bukit granit yang telah mengalami luluhawa sederhana. Cerunnya yang landai menjadikan tanahnya sesuai untuk penanaman getah pada dekad 1960-an. Apabila kawasan itu kemudiannya dibangunkan sebagai kawasan perumahan, hanya sebahagian kecil pokok getah yang ditinggalkan, hidup bersama tumbuh-tumbuhan lain yang tumbuh meliar.

**Bekas penorehan yang masih kelihatan**

Pokok getah tinggalan itu masih boleh dilihat hari ini. Pada batangnya terdapat kesan torehan berbentuk tulang ikan — teknik yang diperkenalkan oleh HN Ridley, bekas pengarah Singapore Botanic Garden, menurut catatan yang sama. Kesan itu menjadi penanda fizikal sejarah pertanian kawasan ini sebelum ia menjadi kawasan kediaman.

**Hutan sekunder, bukan hutan asli**

Bukan semua yang hijau di sini adalah hutan asli. Sebahagian besar tumbuhannya ialah hutan sekunder — tumbuh semula selepas tanahnya pernah dibersihkan untuk getah dan pembangunan. Sumber yang sama menyenaraikan paku pakis, buluh, palma, bunga tropika liar dan lalang sebagai tumbuhan yang biasa ditemui.

Kawasan hijau ini juga menjadi habitat burung dan kera ekor panjang. Catatan 2021 itu menyebut bahawa populasi kera semakin bertambah, dan kera dewasa tidak lagi malu dengan kehadiran manusia kerana kerap diberi makan oleh pendaki.

**Kolam teratai yang dijaga penduduk**

Di kaki bukit, bersebelahan jalan kecil menuju ke takungan air, terdapat sebuah taman kecil yang tidak diketahui ramai pendaki. Kawasan itu pada asalnya ditumbuhi semak. Beberapa penduduk yang lebih berusia mengambil inisiatif membersihkannya dan menanam bunga seperti bunga raya, bunga matahari, marigold, melur, heliconia dan bunga kertas.

Mereka juga menanam teratai di dalam sebuah lubang takungan air dan menjadikannya kolam. Kolam itu kini mengandungi ikan seperti koi dan tilapia. Versi terawal keterangan ini menyebut bunga teratai; ada juga penduduk yang merujuknya sebagai kolam lotus kerana teratai dan lotus sering dikelirukan. Taraf sebenar spesies tumbuhan di kolam itu belum disahkan oleh BBK.

**Pemandangan dari puncak**

Dari puncak, pendaki boleh melihat pemandangan 360 darjah ke arah Seremban 2, Taman Bukit Kepayang, Lebuhraya Utara-Selatan dan bandar lama Seremban. Pada hari yang cerah, kapal tangki di Selat Melaka dan stesen jana kuasa Port Dickson dikatakan boleh dilihat.

Kedudukan bukit ini juga membolehkan pendaki melihat matahari terbit di sebelah timur dan matahari terbenam di sebelah barat dari titik yang sama — keistimewaan yang jarang ada pada bukit rendah.

**Kuil di puncak**

Di puncak bukit terdapat sebuah kuil Hindu, Arulmighu Maha Sapthakanniga Devi Temple, yang lebih dikenali sebagai Kanni Kovil. Sebelum pandemik COVID-19, penganut mengadakan perarakan tahunan berjalan kaki tanpa kasut menuju ke kuil. Kuil ini dibincangkan secara berasingan dalam artikel lain di portal ini.

**Apa yang belum disahkan**

BBK belum memperoleh data rasmi tentang keluasan kawasan hutan, jumlah pokok getah tinggalan, atau status pemilikan tanah bukit ini. Portal Pelancongan Negeri Sembilan dan Majlis Bandaraya Seremban menyenaraikan Bukit Kepayang sebagai tarikan eko-pelancongan dengan waktu operasi 8.00 pagi hingga 5.00 petang, tetapi kedua-dua portal itu tidak menyatakan status tanah atau pihak yang menguruskan kawasan tersebut.

Penduduk yang ingin mendaki dinasihatkan menyemak keadaan semasa terlebih dahulu. Bahan ini disusun daripada sumber bertarikh 2021 dan keadaan fizikal laluan boleh berubah.`,
    category: 'kesihatan-alam-sekitar',
    reporterId: 'reporter-1',
    reporterName: 'Meja Kajian BBK',
    heroImage: '/images/bukit-kepayang/puncak-bukit-kepayang.jpg',
    imageCredit: 'PENGGUNAAN SEMENTARA — Foto: Portal Pelancongan Negeri Sembilan (n9tourism.ns.gov.my). Kebenaran penggunaan belum disahkan; menunggu penggantian dengan foto sendiri.',
    imageSourceUrl: 'https://n9tourism.ns.gov.my/tarikan/bukit-kepayang/',
    additionalImages: [
      '/images/bukit-kepayang/papan-tanda-kepayang-hill.jpg',
      '/images/bukit-kepayang/mbs-bukit-kepayang.jpg',
    ],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-03T18:30:00+08:00',
    sources:
      'The Star, "Seremban\'s Bukit Kepayang lets hikers catch both sunrise and sunset", 9 Ogos 2021 (Dr Oh Seong Por). Portal Pelancongan Negeri Sembilan, halaman Bukit Kepayang. Portal Rasmi Majlis Bandaraya Seremban, halaman Pelancongan Eko.',
    contentLabel: 'kajian-sumber-awam',
    replacementNote:
      'Ganti bahagian "Apa yang belum disahkan" dengan data rasmi daripada Pejabat Tanah Seremban atau MBS tentang status pemilikan dan keluasan kawasan hijau. Tambah temu bual dengan pendaki atau penduduk yang menanam taman kolam, dengan kebenaran.',
    lead: true,
    editorPick: true,
    specialReport: true,
  },

  /* ====================================================================== */
  /* B. LALUAN PENDAKIAN                                                     */
  /* ====================================================================== */
  {
    id: 'kajian-a2',
    slug: 'menelusuri-laluan-pendakian-bukit-kepayang',
    title: 'Menelusuri laluan pendakian Bukit Kepayang',
    summary:
      'Tiga puluh satu laluan dengan nama seperti Stone Wall, Eagle dan Old Ladder. Ada cerun landai untuk keluarga, ada juga cerun curam yang memerlukan tali.',
    body: `Bukit Kepayang mempunyai satu ciri yang membezakannya daripada kebanyakan bukit rekreasi lain di Negeri Sembilan: jaringan laluannya dibina sedikit demi sedikit oleh pendaki sendiri, bukan oleh pihak berkuasa.

**Tiga puluh satu laluan**

Menurut catatan yang diterbitkan The Star pada 9 Ogos 2021, sebanyak 31 laluan telah dibuka di Bukit Kepayang. Setiap laluan diberi nama mengikut keadaan persekitaran atau bentuk muka bumi — antaranya Stone Wall, Sky Wall, Rubber Tapper, Bird Cage, Big Tree, Eagle, Rope Climbing, Old Ladder dan Super Way.

Penulis catatan itu menyebut bahawa menurut seorang rakannya, untuk menamatkan kesemua laluan mengambil masa lebih empat jam, dengan jumlah jarak melebihi tujuh kilometer.

**Tahap kesukaran yang berbeza**

Sebahagian besar bukit ini mempunyai cerun landai. Ini menjadikannya sesuai untuk pendaki biasa, keluarga dan juga pesakit yang mahu bersenam ringan. Ada pendaki yang membawa anjing, dan ada juga penunggang basikal yang mendaki sehingga ke puncak.

Namun terdapat juga cerun curam yang mencabar. Pendaki yang lebih berpengalaman mendakinya menggunakan tali atau memanjat dengan tangan. Gabungan terrain inilah yang menjadikan bukit ini sesuai untuk pelbagai peringkat keupayaan.

**Peta laluan di kaki bukit**

Di kawasan pendakian terdapat papan tanda "Kepayang Forest Hill" yang memaparkan peta laluan berwarna-warni beserta senarai nama laluan. Papan tanda ini membantu pendaki baharu memilih laluan mengikut kesukaran dan masa yang diperuntukkan.

**Komuniti pendaki**

Bukit Kepayang telah menjadi tempat pendakian yang popular sejak sekurang-kurangnya akhir dekad 1990-an. Pendaki datang dari kawasan kejiranan berhampiran dan juga dari daerah lain, terdiri daripada pelbagai kaum dan peringkat umur. Ada yang datang bersama keluarga, ada yang bersendirian.

Portal Pelancongan Negeri Sembilan menyifatkan bukit ini sebagai lokasi mendaki yang popular "di kalangan pendaki tegar" di negeri ini, terletak hanya lima minit dari Bandar Seremban dan mudah diakses melalui Lebuhraya Utara-Selatan.

**Kera ekor panjang: tarikan dan risiko**

Kera ekor panjang biasa ditemui di laluan. Kerana kerap diberi makan oleh pendaki, kera dewasa tidak lagi takut dengan manusia — malah ada yang mendekati pendaki dan seolah-olah "berposing" untuk bergambar.

Tabiat memberi makan ini menimbulkan dua kebimbangan yang belum diselesaikan secara rasmi: pertama, ia mengubah tabiat semula jadi haiwan; kedua, ia boleh menyebabkan kera menjadi agresif apabila makanan tidak diberikan. BBK tidak menemui sebarang garis panduan rasmi tentang perkara ini dan belum memperoleh kenyataan daripada pihak berkuasa hidupan liar.

**Sebelum mendaki**

Kedua-dua portal rasmi kerajaan menyenaraikan waktu operasi 8.00 pagi hingga 5.00 petang. Perlu diingatkan bahawa ini adalah maklumat daripada portal pelancongan; ia bukan peraturan keselamatan bertulis dan tidak menjelaskan siapa yang bertanggungjawab ke atas kawasan itu.

Bahan ini disusun pada Disember 2026 daripada sumber bertarikh 2021. Keadaan laluan, papan tanda dan bilangan laluan boleh berubah sejak itu. Pendaki dinasihatkan menyemak keadaan semasa dan tidak mendaki bersendirian di laluan yang belum dikenali.`,
    category: 'sukan-rekreasi',
    bureauId: 'sports',
    reporterId: 'reporter-2',
    reporterName: 'Meja Kajian BBK',
    heroImage: '/images/bukit-kepayang/peta-laluan-kepayang-forest-hill.jpg',
    imageCredit: 'PENGGUNAAN SEMENTARA — Foto: Portal Pelancongan Negeri Sembilan (n9tourism.ns.gov.my). Kebenaran penggunaan belum disahkan; menunggu penggantian dengan foto sendiri.',
    imageSourceUrl: 'https://n9tourism.ns.gov.my/tarikan/bukit-kepayang/',
    additionalImages: ['/images/bukit-kepayang/papan-tanda-kepayang-hill.jpg'],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-03T17:10:00+08:00',
    sources:
      'The Star, 9 Ogos 2021 (Dr Oh Seong Por) — bilangan laluan, nama laluan, jarak dan masa. Portal Pelancongan Negeri Sembilan — lokasi dan waktu operasi. Portal Rasmi MBS, Pelancongan Eko — lokasi dan waktu operasi.',
    contentLabel: 'rencana-latar',
    replacementNote:
      'Sahkan bilangan laluan semasa dan keadaan papan tanda dengan tinjauan lapangan. Dapatkan kenyataan rasmi daripada Jabatan Perhutanan Negeri Sembilan atau MBS tentang pengurusan kawasan dan garis panduan memberi makan haiwan.',
    editorPick: true,
  },

  /* ====================================================================== */
  /* C. MASJID AL-IKHLAS                                                     */
  /* ====================================================================== */

  /* ====================================================================== */
  /* D. GOTONG-ROYONG                                                        */
  /* ====================================================================== */
  {
    id: 'kajian-a4',
    slug: 'semangat-gotong-royong-membina-komuniti',
    title: 'Semangat gotong-royong membina komuniti',
    summary:
      'Peringkat DUN Bukit Kepayang, gotong-royong tahunan berkembang daripada kerja membersihkan kawasan kepada kaunter perkhidmatan bergerak, ceramah keselamatan dan pemeriksaan kesihatan.',
    body: `Gotong-royong ialah projek komuniti tahunan yang digalakkan oleh Majlis Perbandaran Seremban. Tetapi di peringkat DUN Bukit Kepayang, aktiviti ini telah berkembang daripada sekadar kerja membersihkan kawasan kepada satu saluran penyampaian perkhidmatan kerajaan.

Maklumat dalam artikel ini diambil daripada laporan SWM Environment bertarikh 18 April 2025, yang memetik kenyataan Exco Negeri Sembilan merangkap Ahli Dewan Undangan Negeri Bukit Kepayang, Tan Lee Koon, kepada China Press.

**Kaedah bergerak yang berperingkat**

Menurut laporan itu, penganjuran bermula dengan menjemput Majlis Bandaraya Seremban (MBS) membuka kaunter perkhidmatan bergerak supaya penduduk boleh membayar cukai pintu dan saman parkir di lokasi gotong-royong.

Setiap tahun, maklum balas penduduk diterima dan agensi lain ditambah. Selepas MBS, Pejabat Tanah menyertai bagi memudahkan pembayaran cukai tanah, diikuti SWM Environment Sdn Bhd dan Indah Water Konsortium Sdn Bhd.

**Keselamatan sebagai tema 2025**

Pada tahun 2025, buat pertama kalinya gotong-royong dijalankan dengan kerjasama pihak polis. Menurut laporan itu, kerjasama ini bertujuan menjadi jambatan antara polis dan masyarakat, dengan pihak polis berkongsi langkah pencegahan jenayah seperti menghalang rompakan dan penipuan.

Latar belakangnya ialah peningkatan kes pecah rumah dan kecurian dalam komuniti. Laporan yang sama menyebut bahawa menurut Penolong Ahli Majlis, kes pecah rumah merupakan jenayah paling kerap dilaporkan di kawasan DUN Bukit Kepayang, berdasarkan data laporan polis yang diperoleh pihak berkuasa.

Antara kawasan yang dilaporkan mencatatkan kes pecah rumah dari 1 Januari hingga 15 April 2025 ialah Pangsapuri Cemara Prima, Taman Gaya Jaya, Taman Pearl Jaya, Taman Batu Intan dan Taman Bukit Indah. Di Pangsapuri Cemara Prima, dua kes kehilangan motosikal dilaporkan.

Laporan itu juga menyebut bahawa kawasan komuniti berpagar seperti Seremban 2 Green Street, Seremban 2 Rimbun Alam, Seremban 2 Rimbun Ara, Seremban 2 Heights dan Ainsdale tidak mencatatkan kes pecah rumah dalam tempoh yang sama.

**Jadual yang dilaporkan**

Laporan SWM menyenaraikan program gotong-royong tahun 2025 bagi kawasan DUN Bukit Kepayang bermula di Taman Bukit Labu, diikuti:

- Flat Cempaka
- Taman Kemayan Fasa 3, Rasah Jaya
- Taman Megah Oakland
- Taman Bukit Kaya
- Green Street Homes (24 April 2025, Khamis)
- Rimbun Alam (26 April 2025, Sabtu)
- Rimbun Ara (27 April 2025, Ahad)

**PERINGATAN PENTING MENGENAI ARTIKEL INI**

Taman Bukit Kepayang **tidak tersenarai** dalam jadual di atas. Artikel ini menggunakan gotong-royong peringkat DUN Bukit Kepayang sebagai **contoh amalan komuniti** di kawasan yang lebih luas.

BBK **tidak mempunyai bukti** bahawa mana-mana aktiviti gotong-royong ini dianjurkan oleh KRT Taman Bukit Kepayang, atau bahawa KRT Taman Bukit Kepayang terlibat di dalamnya. Tiada sumber awam yang menyatakan perkara itu.

DUN (Dewan Undangan Negeri) ialah kawasan pilihan raya yang jauh lebih luas daripada satu taman perumahan. Taman Bukit Kepayang hanyalah salah satu kawasan kediaman di dalamnya. Membaca artikel ini sebagai laporan aktiviti KRT Taman Bukit Kepayang adalah tidak tepat.

**Apa yang belum disahkan**

- Sama ada gotong-royong telah diadakan di Taman Bukit Kepayang sendiri, dan bila.
- Sama ada KRT Taman Bukit Kepayang pernah terlibat dalam program seumpama ini.
- Bilangan penduduk yang menyertai mana-mana sesi yang disenaraikan.

Untuk pertanyaan mengenai program gotong-royong, laporan asal menyenaraikan talian Pusat Khidmat ADUN Bukit Kepayang. BBK tidak mengesahkan sama ada nombor tersebut masih aktif.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-1',
    reporterName: 'Meja Kajian BBK',
    heroImage: '/images/bukit-kepayang/taman-bukit-kepayang-jalan-1.jpg',
    imageCredit:
      'Foto: Jalan Taman Bukit Kepayang, Seremban. Pengarang: hermitaurous. Sumber: Wikimedia Commons (asal Panoramio). Lesen: CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/). Imej tidak diubah selain penyusutan saiz. NOTA: Gambar jalan, BUKAN gambar aktiviti gotong-royong.',
    imageSourceUrl:
      'https://commons.wikimedia.org/wiki/File:Jalan_Taman_Bukit_Kepayang,_Seremban._Negeri_Sembilan._-_panoramio.jpg',
    additionalImages: ['/images/bukit-kepayang/taman-bukit-kepayang-jalan-2.jpg'],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-03T16:40:00+08:00',
    sources:
      'SWM Environment, "Gotong-Royong Bermanfaat untuk Mengeratkan Hubungan Penduduk", 18 April 2025 — memetik kenyataan ADUN Bukit Kepayang Tan Lee Koon kepada China Press dan data Penolong Ahli Majlis.',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2025-04-18',
    replacementNote:
      'Sahkan sama ada KRT Taman Bukit Kepayang terlibat dalam mana-mana program gotong-royong DUN. Jika ada, gantikan artikel ini dengan laporan sebenar termasuk tarikh, penganjur dan bilangan peserta yang disahkan. Gantikan imej jalan dengan foto aktiviti sebenar.',
  },

  /* ====================================================================== */
  /* E. PROFIL KAWASAN                                                       */
  /* ====================================================================== */
  {
    id: 'kajian-a5',
    slug: 'mengenali-taman-bukit-kepayang',
    title: 'Mengenali Taman Bukit Kepayang',
    summary:
      'Taman perumahan di timur Bukit Kepayang, dalam DUN Bukit Kepayang, Parlimen Rasah. Profil ini membezakan taman perumahan daripada keseluruhan kawasan DUN yang jauh lebih luas.',
    body: `Nama "Bukit Kepayang" digunakan untuk sekurang-kurangnya tiga perkara berbeza, dan kekeliruan ini sering berlaku dalam perbualan harian:

1. **Bukit Kepayang** — bukit itu sendiri, setinggi 218 meter.
2. **Taman Bukit Kepayang** — taman perumahan di sebelah timur bukit.
3. **DUN Bukit Kepayang** — kawasan pilihan raya Dewan Undangan Negeri yang merangkumi banyak taman perumahan.

Artikel ini memberi tumpuan kepada **Taman Bukit Kepayang**, taman perumahan. Ia bukan profil keseluruhan DUN.

**Kedudukan**

Menurut catatan The Star (9 Ogos 2021), Bukit Kepayang tersepit antara Seremban 2 di sebelah barat dan Taman Bukit Kepayang di sebelah timur. Portal Pelancongan Negeri Sembilan menyatakan bukit ini terletak di Seremban 2 dan bersebelahan Lebuhraya Utara-Selatan, kira-kira lima minit dari Bandar Seremban.

Portal Rasmi Majlis Bandaraya Seremban menyenaraikan alamat lokasi sebagai "Taman Bukit Kepayang, 70200 Seremban, Negeri Sembilan".

**Pentadbiran**

Menurut profil institusi JHEAINS bagi Masjid Al-Ikhlas yang terletak di taman ini, Taman Bukit Kepayang berada dalam:

- **Parlimen:** Rasah
- **DUN:** Bukit Kepayang
- **Mukim:** Pekan Bukit Kepayang
- **Poskod:** 70200

Ini adalah maklumat pentadbiran yang boleh disemak melalui dokumen rasmi.

**Perumahan dan jalan**

Gambar-gambar jalan di dalam portal ini menunjukkan Taman Bukit Kepayang sebagai kawasan perumahan dengan jalan bertar (Jalan Taman Bukit Kepayang dan Jalan Taman Bukit Kepayang Besar 1), pokok mature di tepi jalan, dan bangunan kediaman bertingkat di beberapa bahagian.

Di kawasan berhampiran juga terdapat pembangunan perumahan yang lebih baharu seperti Bukit Kepayang Heights.

**Kemudahan**

Masjid Al-Ikhlas telah diserahkan kepada JHEAINS pada 10 Februari 2025 dengan kapasiti kira-kira 360 jemaah. Butiran penuh ada dalam artikel berasingan di portal ini.

Sebuah kuil Hindu, Arulmighu Maha Sapthakanniga Devi Temple (Kanni Kovil), terletak di puncak bukit. Ia mempunyai sejarah lebih 100 tahun dan dibincangkan secara berasingan.

**Apa yang belum disahkan**

BBK **belum memperoleh** data berikut dan tidak akan menganggarkannya:

- Bilangan unit rumah atau bilangan penduduk Taman Bukit Kepayang.
- Tahun taman perumahan ini dibuka.
- Senarai lengkap kemudahan awam: sekolah, klinik, dewan, padang, surau lain.
- Sempadan rasmi taman perumahan ini.
- Data kemudahan awam peringkat DUN daripada laporan DOSM 2022 — laporan itu merujuk kawasan DUN, bukan taman ini, dan tidak boleh digunakan sebagai angka bagi taman perumahan.

Portal ini juga tidak menyediakan direktori perniagaan yang lengkap kerana tiada data yang disahkan.

**Mengapa perbezaan ini penting**

Apabila seseorang berkata "Bukit Kepayang", angka yang digunakan mungkin merujuk kepada keseluruhan DUN — yang merangkumi banyak taman seperti Taman Bukit Labu, Taman Bukit Kaya, Taman Megah Oakland dan Taman Bukit Indah. Angka peringkat DUN tidak boleh dipakai untuk menggambarkan Taman Bukit Kepayang sahaja.

Pembetulan daripada penduduk yang mempunyai data rasmi amat dialu-alukan melalui halaman Hubungi Editor.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-2',
    reporterName: 'Meja Kajian BBK',
    heroImage: '/images/bukit-kepayang/taman-bukit-kepayang-jalan-3.jpg',
    imageCredit:
      'Foto: Jalan Taman Bukit Kepayang Besar 1, Seremban. Pengarang: hermitaurous. Sumber: Wikimedia Commons (asal Panoramio). Lesen: CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/). Imej tidak diubah selain penyusutan saiz.',
    imageSourceUrl:
      'https://commons.wikimedia.org/wiki/File:Jalan_Taman_Bukit_Kepayang_Besar_1_on_the_way_to_Tesco_Seremban_-_panoramio.jpg',
    additionalImages: [
      '/images/bukit-kepayang/bukit-kepayang-heights-rumah.jpg',
      '/images/bukit-kepayang/taman-bukit-kepayang-jalan-2.jpg'
],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-03T16:20:00+08:00',
    sources:
      'JHEAINS eMIHRAB, profil institusi Masjid Al-Ikhlas Taman Bukit Kepayang (Parlimen Rasah, DUN Bukit Kepayang, Mukim Pekan Bukit Kepayang, poskod 70200). The Star, 9 Ogos 2021. Portal Pelancongan Negeri Sembilan. Portal Rasmi MBS, Pelancongan Eko. Wikimedia Commons, gambar jalan bertar CC BY-SA 3.0.',
    contentLabel: 'rencana-latar',
    replacementNote:
      'Dapatkan data rasmi daripada MBS atau Pejabat Daerah Seremban: tahun pembukaan taman, bilangan unit, sempadan rasmi, dan senarai kemudahan. Gantikan angka "belum disahkan" dengan data sebenar apabila diperoleh.',
  },
];
