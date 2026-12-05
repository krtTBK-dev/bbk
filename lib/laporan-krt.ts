import type { ContentLabel, RecordKind, RecordMeta } from './types';

/**
 * LAPORAN RASMI KRT — EMPAT DOKUMEN SUMBER
 * =========================================
 * Artikel di bawah dibina daripada empat dokumen rasmi KRT yang dibekalkan oleh
 * editor. Setiap fakta diambil terus daripada dokumen tersebut.
 *
 * PERATURAN YANG DIPATUHI:
 *  - Nama, tarikh, masa, jawatan dan angka dikekalkan TEPAT seperti dokumen asal.
 *  - Tiada tarikh kejadian, penganjur, jumlah peserta, petikan penduduk atau
 *    statistik direka.
 *  - Tiada dakwaan bahawa KRT menganjurkan aktiviti yang dokumen kata hanya
 *    "disertai" atau "dibantu". Dokumen tabligh sendiri menyatakan KRT
 *    "bukan sebagai penganjur tunggal".
 *  - Percanggahan dalam dokumen DITANDAKAN untuk editor (`editorFlags`), bukan
 *    dipilih secara senyap.
 *  - `contentLabel: 'rekod-terdahulu'` — ini rekod laporan yang telah berlaku,
 *    BUKAN berita terkini.
 *  - Gambar diambil daripada dokumen PDF asal. Kapsyen datang daripada dokumen.
 *    Tiada gambar internet digunakan.
 *
 * TARIKH: `publishedAt` ialah masa artikel ini disusun untuk portal, bukan tarikh
 * kejadian. Tarikh kejadian asal ada dalam `recordDate` dan dalam badan artikel.
 */

export interface LaporanKrtEntry {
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
  additionalImages: string[];
  coverageDate: string;
  publishedAt: string;
  sources: string;
  contentLabel: ContentLabel;
  recordDate?: string;
  recordKind: RecordKind;
  recordMeta: RecordMeta;
  imageCaptions: string[];
  editorFlags: string[];
  replacementNote: string;
  lead?: boolean;
  editorPick?: boolean;
  specialReport?: boolean;
  photoStory?: boolean;
}

/** Tarikh bahan ini disusun untuk portal — bukan tarikh kejadian. */
const TARIKH_SUSUN = '2026-12-04';
const IMG = '/images/krt-laporan';

export const laporanKrtArticles: LaporanKrtEntry[] = [
  /* ====================================================================== */
  /* 1. KELAS MENGAJI — MESYUARAT DENGAN USTAZ ALEYUSOF                      */
  /* ====================================================================== */
  {
    id: 'krt-mengaji-2026',
    slug: 'kelas-mengaji-al-quran-diambil-alih-biro-agama-krt-2027',
    title: 'Kelas mengaji al-Quran diambil alih Biro Agama KRT mulai 2027',
    summary:
      'Kelas yang beroperasi sejak 2020 mempunyai 10 murid dalam empat bulan terakhir, turun daripada lebih 20 orang pada peringkat awal. Pengurusan berpindah daripada pengurus terdahulu kepada KRT melalui Biro Agama mulai Januari 2027.',
    body: `Pengurusan dan pentadbiran Kelas Mengaji Al-Quran Taman Bukit Kepayang akan diambil alih secara rasmi oleh KRT Taman Bukit Kepayang melalui Biro Agama KRT mulai Januari 2027.

Keputusan ini dicatat dalam laporan mesyuarat bersama Ustaz Aleyusof B. Mashid yang berlangsung pada **Isnin, 30 November 2026, jam 2.00 petang** di Balairaya Taman Bukit Kepayang, Seremban.

Mesyuarat dipengerusikan oleh En. Azlan Mohamad selaku AJK KRT. Turut hadir En. Muhamad Syazwan bin Wahab (Timbalan Pengerusi KRT), En. Muhamad Yusry (AJK KRT) dan Ustaz Aleyusof selaku pengajar utama kelas mengaji.

**Enam tahun beroperasi, penyertaan menurun**

Kelas mengaji Al-Quran bermula pada tahun 2020 dan telah beroperasi selama enam tahun. Pada peringkat awal, penyertaan melebihi 20 orang murid.

Dalam tempoh dua tahun kebelakangan ini, jumlah murid menurun secara peringkat. Kurangnya promosi dan hebahan berkala dikenal pasti sebagai faktor. Dalam empat bulan terakhir, jumlah murid ialah 10 orang.

**Struktur yuran dan status pengelolaan**

Pada aturan asal, yuran ialah RM50.00 sebulan bagi seorang murid: RM40.00 disalurkan kepada Ustaz dan RM10.00 diambil oleh pengurus terdahulu, En. Harizan, untuk kos pentadbiran dan pengurusan.

Selepas bilangan murid berkurangan, En. Harizan tidak lagi mengenakan caj pengurusan RM10.00; keseluruhan RM50.00 bagi setiap murid disalurkan kepada Ustaz. Dalam beberapa bulan kebelakangan ini, Ustaz Aleyusof menerima bayaran sebanyak RM500 sebulan.

Menurut penerangan Ustaz Aleyusof, kelas ini tidak wajar dinyatakan sebagai dikelolakan oleh KRT Taman Bukit Kepayang bagi tempoh terdahulu. Urusan kutipan dan penerimaan yuran dibuat oleh En. Harizan dan bukan melalui akaun KRT. Tiada dokumen atau laporan lengkap dikemukakan berhubung resit bayaran yang diterima daripada ibu bapa murid atau resit bayaran kepada pengajar.

Menurut Ustaz, En. Harizan menguruskan semua aktiviti kelas seorang diri tanpa bantuan pihak lain, manakala Ustaz Aleyusof hadir untuk mengajar. Ustaz Aleyusof juga pernah mencadangkan penganjuran majlis khatam al-Quran, namun menurut beliau tiada maklum balas diterima daripada En. Harizan selaku pengurus kelas.

**Tunggakan bil elektrik balairaya**

Pengurusan KRT baharu bagi sesi 2026–2029 mendapati tunggakan bil elektrik Balairaya Taman Bukit Kepayang telah melebihi RM1,000.00. Perkara ini memerlukan penyelarasan dan pengurusan kewangan yang lebih tersusun.

Laporan itu tidak menetapkan punca atau pihak yang bertanggungjawab kerana maklumat tersebut tidak diberikan.

**Sesi 2026 ditutup, perancangan 2027 disusun**

Isnin, 30 November 2026 merupakan sesi pengajian terakhir bagi tahun 2026 sebelum cuti akhir tahun. Kelas berehat sementara dan dijadualkan dibuka semula pada Januari 2027.

Ustaz Aleyusof menyatakan persetujuan dan komitmen untuk terus bekerjasama dengan kepimpinan KRT baharu dan Biro Agama bagi merancang sesi 2027. Empat perkara dirancang:

1. Merangka silibus dan modul pembelajaran yang lebih tersusun, berkesan dan menarik.
2. Merancang program sampingan kerohanian untuk murid-murid.
3. Melaksanakan kempen promosi dan hebahan bagi menarik semula penyertaan anak-anak penduduk Taman Bukit Kepayang.
4. KRT akan menyelaras semula pengurusan yuran dan penggunaan utiliti supaya bil elektrik serta prasarana balairaya dapat ditampung secara sistematik dan telus.

Ustaz Aleyusof merupakan Guru KAFA di Sekolah Kebangsaan Labu Batu 8 dan pernah berkhidmat sebagai tenaga pengajar agama bagi Tabika Perpaduan di seluruh daerah Seremban.

Laporan perbincangan berlangsung dalam suasana mesra, positif dan penuh persefahaman.`,
    category: 'agama',
    bureauId: 'religion',
    reporterId: 'reporter-3',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/mengaji-03.jpg`,
    imageCredit:
      'Foto asal daripada dokumen Laporan Mesyuarat Kelas Mengaji KRT Taman Bukit Kepayang, 30 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [`${IMG}/mengaji-01.jpg`, `${IMG}/mengaji-02.jpg`, `${IMG}/mengaji-04.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T10:20:00+08:00',
    sources:
      'Laporan Rasmi Mesyuarat dan Perbincangan Perkembangan Kelas Mengaji Al-Quran dan Muqaddam, KRT Taman Bukit Kepayang, 30 November 2026 (dokumen 5 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-30',
    recordKind: 'mesyuarat',
    recordMeta: {
      jenis: 'Mesyuarat dan perbincangan bersama pengajar kelas mengaji',
      tarikh: 'Isnin, 30 November 2026',
      masa: '2.00 petang (14:00)',
      tempat: 'Balairaya Taman Bukit Kepayang, Seremban, Negeri Sembilan',
      pengerusi: 'En. Azlan Mohamad (AJK KRT)',
      hadir: '4 orang — En. Azlan Mohamad, En. Muhamad Syazwan bin Wahab, En. Muhamad Yusry, Ustaz Aleyusof B. Mashid',
      dokumen: 'Laporan rasmi 5 halaman',
    },
    imageCaptions: [
      'Ustaz Aleyusof bersama En. Azlan Mohamad dan En. Muhamad Yusry semasa sesi perbincangan di balairaya.',
      'Sesi perbincangan di balairaya Taman Bukit Kepayang.',
      'En. Muhamad Yusry menghidangkan kuih apam balik semasa sesi perbincangan.',
      'Suasana perbincangan bersama Ustaz Aleyusof.',
    ],
    editorFlags: [
      'Bayaran RM500 sebulan kepada Ustaz Aleyusof ialah angka lisan daripada perbincangan — tiada resit atau penyata dikemukakan. Sahkan sebelum penerbitan muktamad.',
      'Tunggakan bil elektrik "melebihi RM1,000.00" dinyatakan tanpa jumlah tepat dan tanpa punca. Minta penyata TNB daripada Bendahari.',
      'Laporan menyatakan tiada dokumen lengkap berhubung resit yuran. Dapatkan pengesahan daripada En. Harizan sebelum menyatakan sebarang angka kutipan.',
      'Dokumen tidak menyatakan jumlah murid semasa selepas November 2026. Angka "10 orang" merujuk empat bulan terakhir dalam laporan.',
    ],
    replacementNote:
      'Tambah jumlah murid sesi 2027 selepas kelas dibuka semula pada Januari 2027, dan jumlah kutipan yuran sebenar daripada akaun KRT.',
    editorPick: true,
  },

  /* ====================================================================== */
  /* 2. TABLIGH — SURAU AT-TAQWA                                            */
  /* ====================================================================== */
  {
    id: 'krt-tabligh-2026',
    slug: 'krt-bantu-pengimarahan-surau-at-taqwa-jemaah-tabligh',
    title: 'KRT bantu pengimarahan Surau At-Taqwa bersama jemaah Tabligh',
    summary:
      'Dua sesi dalam tempoh 3 hingga 8 November 2026: sambutan 12 jemaah Tabligh dari Johor Bahru, kemudian kuliah Maghrib bersama 20 pelajar Kolej Master Skill dan jemaah Markas Tabligh Rasah Kemayan.',
    body: `Kawasan Rukun Tetangga Taman Bukit Kepayang terlibat dalam dua sesi aktiviti bersama jemaah Tabligh dari Johor Bahru serta jemaah Tabligh Markas Rasah Kemayan, melibatkan Surau At-Taqwa Taman Bukit Kepayang.

Aktiviti berlangsung dari **Selasa, 3 November 2026 hingga Ahad, 8 November 2026**.

Laporan rasmi menyatakan penglibatan KRT "bukan sekadar sebagai penyambut tetamu, tetapi sebagai penghubung komuniti yang membantu mewujudkan suasana mesra, harmoni dan saling menghormati". Laporan itu juga menegaskan KRT berperanan sebagai penghubung dan penyokong, **"bukan sebagai penganjur tunggal atau pihak yang menguruskan keseluruhan aktiviti dakwah"**.

**Sesi 1 — Selasa, 3 November 2026**

Sesi pertama bermula sekitar jam 4.00 petang sehingga kira-kira jam 10.00 malam, di Surau At-Taqwa dan kawasan perumahan Taman Bukit Kepayang.

Seramai 12 orang jemaah Tabligh dari Johor Bahru yang diketuai oleh Tuan Zainurin (Amir Sab) terlibat bersama penduduk dan jemaah Surau At-Taqwa. Wakil KRT ialah En. Azlan Mohamad (AJK KRT) dan En. Azlan Ahmad (Setiausaha KRT).

KRT terlibat dalam menyambut dan menyantuni jemaah, mengikuti Majlis Ta'lim dan minum petang, membantu aktiviti gasht/ziarah sebagai penunjuk arah dan menjaga keselamatan pergerakan, serta duduk bersama jemaah selepas solat Isyak untuk berkenalan dan bertukar pandangan.

Berdasarkan maklumat yang diberikan, kumpulan jemaah tersebut berada di kawasan ini selama kira-kira 12 hari. Jemaah menyampaikan penghargaan kepada penduduk atas layanan mesra, kebenaran untuk bermalam di Surau At-Taqwa serta bantuan yang diberikan sepanjang aktiviti berlangsung.

**Sesi 2 — Ahad, 8 November 2026**

Sesi kedua ialah kuliah Maghrib selepas solat Maghrib sehingga sebelum solat Isyak di Surau At-Taqwa.

Jemaah Tabligh dari Johor Bahru yang sebelum ini berada di Taman Bukit Kepayang dan kemudian berpindah ke Masjid Al Qudwah, Seremban 2, kembali berkunjung untuk mengadakan kuliah Maghrib.

Turut terlibat seramai 20 orang pelajar Kolej Master Skill Seremban 2 bersama seorang guru pengiring, dan jemaah Tabligh Markas Tabligh Rasah Kemayan yang diketuai oleh Tuan Haji Hasbullah bersama tiga orang ahli.

Wakil KRT pada sesi ini ialah En. Azlan Mohamad, En. Azlan Ahmad dan En. Fauzi Nazri. Ketiga-tiga mereka membantu sebagai penganjur bersama — kesinambungan hubungan kerjasama yang telah bermula sejak kunjungan pertama.

Selepas selesai solat Isyak, semua tetamu dan peserta dijemput menikmati jamuan. Antara hidangan yang disediakan ialah nasi beriani dan minuman koktel yang dimasak sendiri oleh Amir Sab.`,
    category: 'agama',
    bureauId: 'religion',
    reporterId: 'reporter-3',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/tabligh-08.jpg`,
    imageCredit:
      'Foto asal daripada dokumen Laporan Aktiviti KRT Taman Bukit Kepayang, 3–8 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [
      `${IMG}/tabligh-09.jpg`,
      `${IMG}/tabligh-13.jpg`,
      `${IMG}/tabligh-14.jpg`,
      `${IMG}/tabligh-19.jpg`,
      `${IMG}/tabligh-23.jpg`,
    ],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T10:15:00+08:00',
    sources:
      'Laporan Rasmi Aktiviti Kunjungan, Kerjasama Komuniti dan Pengimarahan Surau At-Taqwa bersama Jemaah Tabligh Johor Bahru dan Markas Tabligh Rasah Kemayan, 3–8 November 2026 (dokumen 10 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-03',
    recordKind: 'aktiviti',
    recordMeta: {
      jenis: 'Kunjungan, kerjasama komuniti dan pengimarahan surau',
      tarikh: 'Selasa, 3 November 2026 hingga Ahad, 8 November 2026',
      masa: 'Sesi 1: 4.00 petang – 10.00 malam · Sesi 2: selepas Maghrib hingga sebelum Isyak',
      tempat: 'Surau At-Taqwa, Taman Bukit Kepayang, Seremban, Negeri Sembilan',
      pengerusi: '—',
      hadir: '12 jemaah Tabligh Johor Bahru (Sesi 1); 20 pelajar Kolej Master Skill + 1 guru pengiring + jemaah Markas Rasah Kemayan (Sesi 2)',
      dokumen: 'Laporan rasmi 10 halaman',
    },
    imageCaptions: [
      'Suasana majlis bersama jemaah di Surau At-Taqwa Taman Bukit Kepayang.',
      'Jemaah bersama penduduk semasa sesi perbincangan.',
      'Majlis Ta\'lim di dalam surau.',
      'Peserta bersama jemaah selepas solat Isyak.',
      'Suasana kuliah Maghrib pada sesi kedua.',
      'Jemaah Markas Tabligh Rasah Kemayan bersama peserta.',
    ],
    editorFlags: [
      'Dokumen menyebut "kira-kira 12 hari" bagi tempoh jemaah berada di kawasan ini, tetapi laporan hanya merekod dua sesi bertarikh 3 dan 8 November 2026. Tempoh 12 hari tidak disahkan oleh mana-mana jadual dalam dokumen.',
      'Nama "Tuan Zainurin (Amir Sab)" dan "Tuan Haji Hasbullah" diambil terus daripada dokumen. Ejaan perlu disemak dengan pihak jemaah.',
      'Nama penuh wakil KRT dalam dokumen tidak konsisten dengan dokumen lain: "Fauzi Nazri" (laporan ini) berbanding "Muhamad Syazwan bin Wahab" (minit bowling). Sahkan sama ada dua orang berbeza atau ejaan berbeza.',
      'Dokumen tidak menyatakan jumlah penduduk Taman Bukit Kepayang yang hadir.',
    ],
    replacementNote:
      'Tambah jumlah sebenar penduduk yang hadir dan sahkan tempoh 12 hari dengan pihak jemaah sebelum penerbitan muktamad.',
  },

  /* ====================================================================== */
  /* 3. TABIKA PERPADUAN                                                    */
  /* ====================================================================== */
  {
    id: 'krt-tabika-2026',
    slug: 'pengerusi-baharu-krt-kunjungan-rasmi-tabika-perpaduan',
    title: 'Pengerusi baharu KRT adakan kunjungan rasmi ke Tabika Perpaduan',
    summary:
      'En. Mohd Ghazali Daud mengadakan kunjungan rasmi ke Tabika Perpaduan Taman Bukit Kepayang pada 3 November 2026 untuk sesi perkenalan dan perbincangan bersama Cikgu Laily, termasuk permohonan dana bagi aktiviti November.',
    body: `Pengerusi KRT Taman Bukit Kepayang yang baharu, En. Mohd Ghazali Daud, mengadakan kunjungan rasmi ke Tabika Perpaduan Taman Bukit Kepayang pada **Selasa, 3 November 2026**.

Kunjungan itu bertujuan mengadakan sesi perkenalan dan perbincangan bersama Cikgu Laily selaku guru tabika. Ia sebahagian daripada usaha memperkukuhkan hubungan kerjasama antara kepimpinan KRT yang baharu dengan pihak Tabika Perpaduan, di samping mendapatkan gambaran mengenai urusan pentadbiran, kerjasama sedia ada serta keperluan semasa tabika.

Wakil KRT yang hadir ialah En. Mohd Ghazali Daud (Pengerusi KRT, baharu), En. Syazwan Wahab (Timbalan Pengerusi KRT) dan En. Azlan Mohamad (Biro Pemuda KRT). Wakil Tabika Perpaduan ialah Cikgu Laily selaku guru tabika.

**Empat perkara dibincangkan**

**A. Kerjasama KRT dan Tabika Perpaduan.** Memperkukuhkan hubungan kerjasama, mengenal pasti ruang kerjasama dalam aktiviti kemasyarakatan, pendidikan dan perpaduan penduduk setempat, serta membina hubungan komunikasi yang lebih baik antara kedua-dua pihak.

**B. Tatakelola urusan KRT terdahulu bersama tabika.** Mendapatkan penerangan berhubung urusan dan pengendalian kerjasama antara kepimpinan KRT terdahulu dengan pihak tabika, memahami tatakelola serta urusan pentadbiran yang berkaitan, dan memastikan sebarang urusan terdahulu dapat difahami dan diselaraskan dengan baik oleh kepimpinan baharu.

**C. Permohonan dana aktiviti.** Perbincangan mengenai permohonan dana bagi menyokong pelaksanaan aktiviti yang dirancang pada 11 November 2026 dan 19 November 2026, serta mengenal pasti bentuk sokongan dan kerjasama yang boleh diberikan.

Laporan itu menegaskan perkara ini merupakan perbincangan sahaja. Laporan tidak mencatatkan sebarang persetujuan, kelulusan dana atau keputusan muktamad.

**D. Lawatan fasiliti tabika.** Sesi lawatan dan tinjauan ke fasiliti Tabika Perpaduan Taman Bukit Kepayang, memberikan peluang kepada kepimpinan KRT untuk melihat sendiri keadaan serta kemudahan yang terdapat di tabika, dan memahami persekitaran serta keperluan fasiliti sebagai asas kepada perancangan kerjasama pada masa akan datang.

Dalam rumusan laporan, kunjungan ini disebut sebagai langkah awal yang penting dalam memperkukuhkan hubungan antara kepimpinan KRT dengan pihak Tabika Perpaduan.`,
    category: 'pendidikan',
    bureauId: 'education',
    reporterId: 'reporter-2',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/tabika-04.jpg`,
    imageCredit:
      'Foto asal daripada dokumen Laporan Kunjungan Rasmi KRT ke Tabika Perpaduan Taman Bukit Kepayang, 3 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [
      `${IMG}/tabika-06.jpg`,
      `${IMG}/tabika-08.jpg`,
      `${IMG}/tabika-12.jpg`,
      `${IMG}/tabika-15.jpg`,
      `${IMG}/tabika-18.jpg`,
    ],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T10:10:00+08:00',
    sources:
      'Laporan Rasmi Kunjungan Rasmi dan Sesi Perbincangan KRT Taman Bukit Kepayang bersama Tabika Perpaduan Taman Bukit Kepayang, 3 November 2026 (dokumen 9 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-03',
    recordKind: 'aktiviti',
    recordMeta: {
      jenis: 'Kunjungan rasmi dan sesi perbincangan',
      tarikh: 'Selasa, 3 November 2026',
      tempat: 'Tabika Perpaduan Taman Bukit Kepayang, Seremban, Negeri Sembilan',
      penganjur: 'Kawasan Rukun Tetangga (KRT) Taman Bukit Kepayang',
      hadir: '3 wakil KRT, 1 wakil Tabika Perpaduan',
      dokumen: 'Laporan rasmi 9 halaman',
    },
    imageCaptions: [
      'Wakil KRT bersama Cikgu Laily di hadapan Tabika Perpaduan Taman Bukit Kepayang.',
      'Papan tanda Tabika Perpaduan Taman Bukit Kepayang.',
      'Sesi perbincangan antara kepimpinan KRT dan pihak tabika.',
      'Lawatan fasiliti: ruang dalam tabika.',
      'Lawatan fasiliti: kawasan pembelajaran murid.',
      'Tinjauan ke ruang rehat dan bilik tambahan tabika.',
    ],
    editorFlags: [
      'Nama timbalan pengerusi ditulis "En. Syazwan Wahab" dalam laporan ini, "En. Muhamad Syazwan bin Wahab" dalam minit bowling, dan "En. Mohamad Syazwan bin Wahab" dalam rujukan kehadiran tabligh. Sahkan ejaan rasmi.',
      'Jawatan En. Azlan Mohamad berbeza antara dokumen: "Biro Pemuda KRT" (tabika), "AJK KRT" (tabligh dan mengaji). Sahkan jawatan sebenar.',
      'Aktiviti yang dirancang pada 11 dan 19 November 2026 tidak dinyatakan jenisnya dalam dokumen. Dapatkan butiran sebelum menyebutnya.',
      'Laporan tiada tandatangan penyedia. Medan "Disediakan oleh" dibiarkan kosong dalam dokumen asal.',
    ],
    replacementNote:
      'Sahkan sama ada permohonan dana aktiviti 11 dan 19 November 2026 diluluskan, dan tambah butiran aktiviti tersebut.',
  },

  /* ====================================================================== */
  /* 4. BOWLING — MINIT MESYUARAT BIRO SUKAN                                */
  /* ====================================================================== */
  {
    id: 'krt-bowling-2026',
    slug: 'biro-sukan-rancang-pertandingan-bowling-disember-2026',
    title: 'Biro Sukan rancang pertandingan bowling 23 Disember 2026',
    summary:
      'Biro Sukan menetapkan sasaran 45 peserta dengan yuran RM35 seorang. Poster rasmi menyebut 7.45 malam di Ole-Ole SuperBowl Mydin Seremban 2, manakala minit mesyuarat mencatat 8.00 malam di pusat boling Mydin S2.',
    body: `Biro Sukan KRT Taman Bukit Kepayang merancang pertandingan bowling pada **Rabu, 23 Disember 2026**. Tempoh permainan dijangka antara 1.5 hingga 2 jam.

Masa dan lokasi yang tepat berbeza antara dua dokumen: minit mesyuarat mencatat **8.00 malam di pusat boling Mydin S2**, manakala poster rasmi yang diedarkan menyatakan **7.45 malam di Ole-Ole SuperBowl Mydin Seremban 2**. Perbezaan ini dinyatakan di bahagian bawah artikel dan belum diselesaikan.

Perancangan itu ditetapkan dalam mesyuarat yang berlangsung pada **Rabu, 2 Disember 2026, jam 11.00 malam hingga 12.00 tengah malam** di Kedai Deen Motorsports, Taman Bukit Kepayang. Mesyuarat dipengerusikan oleh En. Razali Ameer Hamsah (Biro Sukan KRT) dan dicatat oleh En. Azlan Ahmad (Setiausaha KRT). Kehadiran seramai 9 orang.

**Format dan sasaran penyertaan**

Acara dicadangkan dalam format individu terbuka. Setiap peserta bermain dua permainan dan mengira skor sendiri. Yuran penyertaan ialah RM35 seorang. Kos asas boling ialah RM21 seorang, terdiri daripada RM9 bagi setiap permainan (dua permainan) dan RM3 untuk kasut.

Pusat boling Mydin S2 menetapkan minimum 40 peserta. Sasaran En. Razali ialah 45 peserta.

Empat kategori dicadangkan: Terbuka Lelaki (sehingga umur 44 tahun), Terbuka Veteran Lelaki (45 tahun ke atas), Terbuka Wanita, dan Terbuka Veteran Wanita. Acara berpasukan atau berkumpulan ditangguhkan buat masa ini bagi mengelakkan pertambahan beban kepada bajet hadiah.

**Bahan hebahan dan tarikh tutup**

En. Muhamad Syazwan bin Wahab dilantik sebagai PIC bagi pihak Biro Sukan untuk menyediakan bahan hebahan berupa bendera KRT berukuran 5 kaki tinggi × 6 kaki panjang serta borang pendaftaran peserta. Bendera dipilih kerana lebih tahan lama dan mudah disimpan.

Tarikh tutup pendaftaran ditetapkan pada **12 Disember 2026, jam 12.00 tengah hari** untuk menilai jumlah penyertaan. Jika penyertaan masih kurang, pendaftaran boleh dibuka kepada rakan-rakan di luar Bukit Kepayang memandangkan pertandingan berlangsung pada hari bekerja, jam 8.00 malam.

Deposit kaunter sebanyak RM150 perlu dijelaskan sebelum **13 Disember 2026**. Nama pegawai pembayaran tidak dinyatakan dalam maklumat mesyuarat.

**Pecahan bajet**

Anggaran berdasarkan sasaran 45 peserta × RM35 seorang:

- Kutipan yuran penyertaan: 45 peserta × RM35 = **RM1,575.00**
- Kos boling dan kasut: 45 peserta × RM21 = **(RM945.00)**
- Kos hadiah: peruntukan hadiah = **RM300.00**
- Kos pentadbiran / sampingan: peruntukan = **RM100.00**
- Jumlah kos hadiah dan admin: RM300 + RM100 = **(RM400.00)**
- Baki / untung bersih KRT: RM1,575 − RM945 − RM400 = **RM230.00**
- Deposit kaunter: bayaran sebelum 13 Disember 2026 = **RM150.00**

Nota bajet dalam dokumen menyatakan deposit RM150 direkodkan sebagai keperluan bayaran awal dan tidak ditambah sebagai kos berasingan dalam pengiraan lebihan bersih RM230.

**Nota mesyuarat**

Mesyuarat dimulakan pada jam 11.00 malam. En. Razali Ameer Hamsah memohon maaf atas kelewatan hadir; beliau tiba pada jam 10.55 malam setelah perancangan awal menetapkan pertemuan selepas Isyak. Mesyuarat disudahi pada jam 12.00 tengah malam.

Senarai kehadiran: En. Razali Ameer Hamsah (Biro Sukan KRT), En. Azlan Ahmad (Setiausaha KRT), En. Muhamad Syazwan bin Wahab (Timbalan Pengerusi KRT), En. Nasrul Hakim (Timbalan Setiausaha KRT), En. Syukor / Wak (Ketua Biro Kesihatan / Alam Sekitar), En. Mohd Haniff Atan (Penolong Biro Ekonomi), En. Naveen Nesan (Ketua Biro Pendidikan), En. Din Turbo (AJK KRT), En. Norazlan Mohamad / Azlan Rom (Ketua Biro Ekonomi).

**Poster rasmi dan butiran yang berbeza**

Poster rasmi pertandingan telah diedarkan dengan tajuk "Pertandingan Bowling 1.0" dan tajuk kecil "Anjuran Biro Rekreasi & Sukan, KRT Taman Bukit Kepayang".

Poster menyatakan beberapa butiran yang **berbeza daripada minit mesyuarat 2 Disember 2026**:

| Perkara | Minit mesyuarat | Poster |
|---|---|---|
| Masa | 8.00 malam | **7.45 malam** |
| Lokasi | Pusat boling Mydin S2 | **Ole-Ole SuperBowl Mydin Seremban 2** |
| Hadiah | Peruntukan hadiah RM300, tiada bilangan pemenang | **3 pemenang setiap kategori** |
| Sasaran peserta | Sasaran 45, minimum operasi 40 | **Tempat dihadkan kepada 45 peserta sahaja** |

Butiran yang **sama** dalam kedua-dua dokumen: tarikh 23 Disember 2026 (Rabu), yuran RM35 seorang termasuk 2 permainan dan sewaan kasut, format acara terbuka individu dua permainan, empat kategori (Terbuka Lelaki ≤44 Tahun, Veteran Lelaki 45 Tahun ke Atas, Terbuka Wanita, Veteran Wanita), dan tarikh tutup pendaftaran 12 Disember 2026 (Sabtu) jam 12.00 tengah hari.

Poster juga menyebut pendaftaran dibuat melalui pautan Google Form yang disediakan bersama poster.

Percanggahan ini **belum diselesaikan** dan memerlukan pengesahan Biro Sukan sebelum diedarkan lebih lanjut. Portal memaparkan kedua-dua versi, bukan memilih satu secara senyap.`,
    category: 'sukan-rekreasi',
    bureauId: 'sports',
    reporterId: 'reporter-1',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/bowling-poster-hero.jpg`,
    imageCredit:
      'Poster rasmi Pertandingan Bowling 1.0, Biro Rekreasi & Sukan KRT Taman Bukit Kepayang. Diterima daripada editor. Foto mesyuarat daripada Minit Mesyuarat Biro Sukan 2 Disember 2026.',
    additionalImages: [
      `${IMG}/bowling-poster.jpg`,
      `${IMG}/bowling-02.jpg`,
      `${IMG}/bowling-04.jpg`,
      `${IMG}/bowling-05.jpg`,
      `${IMG}/bowling-07.jpg`,
    ],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T10:05:00+08:00',
    sources:
      'Minit Mesyuarat Biro Sukan KRT Taman Bukit Kepayang — Perancangan Pertandingan Bowling 1.0 (2026), 2 Disember 2026 (dokumen 8 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-12-02',
    recordKind: 'mesyuarat',
    recordMeta: {
      jenis: 'Minit mesyuarat Biro Sukan — perancangan pertandingan',
      tarikh: 'Rabu, 2 Disember 2026',
      masa: '11.00 malam – 12.00 tengah malam',
      tempat: 'Kedai Deen Motorsports, Taman Bukit Kepayang, Seremban, Negeri Sembilan',
      pengerusi: 'En. Razali Ameer Hamsah / J@liEy (Biro Sukan KRT)',
      pencatat: 'En. Azlan Ahmad (Setiausaha KRT)',
      hadir: '9 orang',
      dokumen: 'Minit rasmi 8 halaman',
    },
    imageCaptions: [
      'Poster rasmi Pertandingan Bowling 1.0 — Anjuran Biro Rekreasi & Sukan, KRT Taman Bukit Kepayang.',
      'Poster penuh: butiran pertandingan, kategori dipertandingkan dan tarikh tutup pendaftaran.',
      'Suasana mesyuarat Biro Sukan di Kedai Deen Motorsports.',
      'AJK berbincang di meja perbincangan.',
      'Perbincangan diteruskan dalam suasana santai.',
      'AJK Biro Sukan semasa mesyuarat.',
    ],
    editorFlags: [
      'Minit merekodkan mesyuarat bermula 11.00 malam — sangat lewat. Sahkan sama ada ini masa sebenar atau kesilapan taip.',
      'Baki bersih RM230 dikira atas andaian 45 peserta. Jika hanya minimum 40 peserta hadir, baki berubah: 40 × RM35 = RM1,400; kos 40 × RM21 = RM840; tolak RM400 = RM160. Angka RM160 bukan daripada dokumen — perlu pengesahan editor jika ingin disebut.',
      'Nama pegawai yang membayar deposit RM150 tidak dinyatakan dalam minit. Tentukan sebelum 13 Disember 2026.',
      '"En. Din Turbo" dan "En. Norazlan Mohamad / Azlan Rom" ialah nama panggilan dalam minit. Sahkan nama penuh untuk rekod rasmi.',
      'Pertandingan 23 Disember 2026 belum berlaku pada tarikh artikel ini disusun. Artikel ini ialah rekod perancangan, bukan laporan keputusan pertandingan.',
      'PERCANGGAHAN POSTER vs MINIT (perlu keputusan editor): masa 7.45 malam (poster) berbanding 8.00 malam (minit).',
      'PERCANGGAHAN POSTER vs MINIT: lokasi "Ole-Ole SuperBowl Mydin Seremban 2" (poster) berbanding "pusat boling Mydin S2" (minit). Sahkan sama ada pusat boling yang sama.',
      'PERCANGGAHAN POSTER vs MINIT: poster menjanjikan "3 pemenang setiap kategori", tetapi minit memperuntukkan hadiah RM300 tanpa bilangan pemenang. Jika 3 pemenang × 4 kategori = 12 hadiah dengan RM300, setiap hadiah hanya RM25. Sahkan sama ada bajet mencukupi.',
      'PERCANGGAHAN POSTER vs MINIT: poster menyatakan "tempat dihadkan kepada 45 peserta sahaja" manakala minit menyebut 45 sebagai sasaran dan 40 sebagai minimum operasi pusat boling.',
      'Poster menyebut pendaftaran melalui Google Form, tetapi minit hanya menyebut "borang pendaftaran" tanpa menyatakan bentuknya. Sahkan borang rasmi yang digunakan.',
    ],
    replacementNote:
      'Kemas kini artikel selepas 23 Disember 2026 dengan jumlah peserta sebenar, keputusan kategori dan jumlah kutipan sebenar.',
    lead: false,
    editorPick: true,
    specialReport: true,
  },
];

/* ======================================================================== */
/* BATCH 2 — TUJUH DOKUMEN (4 Disember 2026)                                */
/* Disisipkan melalui `laporanKrtBatch2` di bawah; digabungkan dengan      */
/* `laporanKrtArticles` dalam lib/data.ts.                                  */
/* ======================================================================== */

export const laporanKrtBatch2: LaporanKrtEntry[] = [
  /* ---------------------------------------------------------------- */
  /* 5. PELANTIKAN JAWATANKUASA SESI 2026–2029                        */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-pelantikan-2026',
    slug: 'kepimpinan-baharu-krt-taman-bukit-kepayang-sesi-2026-2029',
    title: 'Kepimpinan baharu KRT Taman Bukit Kepayang untuk sesi 2026–2029',
    summary:
      'Mesyuarat pelantikan pada Ahad, 1 November 2026 memilih 25 ahli jawatankuasa. En. Mohd Ghazali Daud dilantik Pengerusi; majlis turut menyaksikan penyerahan buku cek kepada kepimpinan baharu.',
    body: `KRT Taman Bukit Kepayang telah membentuk kepimpinan baharu bagi sesi 2026–2029 melalui mesyuarat pelantikan yang diadakan pada **Ahad, 1 November 2026** di Balairaya Taman Bukit Kepayang.

Minit merekodkan bahawa mesyuarat diadakan selepas notis 10 hari diberikan, dan penduduk yang hadir diberikan peluang memilih 25 orang ahli jawatankuasa bagi sesi tersebut. Selanjutnya, pelantikan wakil empat biro turut dilaksanakan, iaitu Biro Jiran Wanita, Biro Jiran Muda, dan biro-biro lain yang direkodkan dalam minit.

**Jawatan utama**

| Jawatan | Nama |
|---|---|
| Pengerusi | En. Mohd Ghazali Daud |
| Timbalan Pengerusi | En. Muhamad Syazwan Wahab |
| Setiausaha | En. Azlan Ahmad |
| Penolong Setiausaha | En. Nasrul Hakim Abd Jalal |
| Bendahari | En. Hafiz Wahab |

Bagi jawatan Pengerusi, Timbalan Pengerusi, Setiausaha dan Bendahari, minit mencatat "tiada calon lain dikemukakan — menang tanpa bertanding". Jawatan Penolong Setiausaha dicatat sebagai dicabar oleh En. Navin dan kalah dengan 5 undi, disaksikan En. Ashraff.

Minit menyatakan dengan jelas bahawa **bilangan undi, penyokong pencalonan dan kaedah pengiraan undi tidak dinyatakan dalam maklumat asal dan tidak direkodkan**.

**Ucapan sulung pengerusi**

En. Mohd Ghazali Daud dijemput ke hadapan untuk menyampaikan ucapan sulung sebagai Pengerusi KRT yang baharu. Beliau memulakan ucapan dengan lafaz Bismillahirrahmanirrahim dan selawat ringkas ke atas Nabi Muhammad SAW, serta merakamkan penghargaan kepada penduduk dan semua pihak yang memberikan sokongan dan kepercayaan.

**Penyerahan buku cek**

Selepas pengumuman pelantikan, majlis diteruskan dengan penyerahan buku cek kepada kepimpinan baharu KRT sebagai sebahagian daripada urusan peralihan pentadbiran organisasi. Minit mencatat bahawa **nama penyerah, akaun dan butiran kewangan tidak dinyatakan dalam maklumat asal dan tidak direkodkan**.

Majlis ditutup dan para hadirin bersurai pada jam 12.00 tengah hari selepas jamuan ringan.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-3',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/mesy29-05.jpg`,
    imageCredit:
      'Foto daripada dokumen Minit Mesyuarat KRT Taman Bukit Kepayang Bil. 1/2026, 29 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [`${IMG}/mesy29-06.jpg`, `${IMG}/mesy29-04.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T09:30:00+08:00',
    sources:
      'Minit Mesyuarat Pelantikan Jawatankuasa KRT Taman Bukit Kepayang, Sesi 2026–2029, 1 November 2026 (dokumen 17 halaman, bertandatangan).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-01',
    recordKind: 'mesyuarat',
    recordMeta: {
      jenis: 'Mesyuarat pelantikan jawatankuasa KRT',
      tarikh: 'Ahad, 1 November 2026',
      tempat: 'Balairaya Taman Bukit Kepayang',
      pencatat: 'Setiausaha KRT',
      dokumen: 'Minit rasmi 17 halaman (bertandatangan)',
    },
    imageCaptions: [
      'Suasana mesyuarat pelantikan Jawatankuasa KRT Taman Bukit Kepayang.',
      'Penduduk yang hadir semasa proses pelantikan.',
      'Ahli jawatankuasa semasa mesyuarat berlangsung.',
    ],
    editorFlags: [
      'Minit TIDAK merekodkan jumlah kehadiran, nama pengerusi majlis, nama setiausaha sementara, bilangan undi dan kaedah pengiraan undi. Jangan tambah angka ini tanpa dokumen sokongan.',
      'Nama Bendahari berbeza antara dokumen: "En. Hafiz Wahab" (minit pelantikan) berbanding "En. Muhammad Hafiz" (minit 29 November). Sahkan ejaan rasmi.',
      'Minit menyebut "empat biro" tetapi hanya menamakan Biro Jiran Wanita dan Biro Jiran Muda dalam teks yang dapat dibaca. Dua biro lagi tidak jelas — semak dokumen asal.',
      'Minit mencatat terdapat tiga nama "Razali" dalam senarai kehadiran. Pastikan identiti yang betul jika memetik mana-mana daripada mereka.',
      'Gambar dokumen pelantikan ialah jadual nama yang ditutup (redaksi privasi). Hanya gambar suasana mesyuarat digunakan dalam artikel ini.',
    ],
    replacementNote:
      'Lengkapkan jumlah kehadiran, nama pengerusi majlis dan setiausaha sementara daripada borang kehadiran asal.',
  },

  /* ---------------------------------------------------------------- */
  /* 6. MINIT MESYUARAT AJK BIL. 1/2026                               */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-mesyuarat-1-2026',
    slug: 'mesyuarat-ajk-krt-bil-1-2026-lulus-perbelanjaan-november',
    title: 'Mesyuarat AJK KRT Bil. 1/2026 lulus perbelanjaan November RM2,492.65',
    summary:
      '17 daripada 25 AJK hadir. Antara keputusan: tunggakan bil TNB RM1,132.65 dijelaskan, gelanggang futsal ditutup untuk penggunaan malam serta-merta, dan surat rasmi dihantar kepada mantan pengerusi untuk tuntutan dokumen.',
    body: `Mesyuarat Jawatankuasa KRT Taman Bukit Kepayang **Bil. 1/2026** bagi sesi 2026–2029 berlangsung pada **Ahad, 29 November 2026, jam 5.00 petang hingga 6.45 malam** di Balairaya Taman Bukit Kepayang.

Mesyuarat dipengerusikan oleh En. Mohd Ghazali bin Daud dan dicatat oleh En. Azlan Ahmad. Kehadiran seramai **17 daripada 25 orang AJK**; lapan AJK lain tidak dapat hadir atas urusan rasmi atau peribadi.

**Penyerahan aset dan perkara berbangkit**

Mantan Pengerusi/AJK lama, En. Harizan, tidak hadir walaupun telah dijemput. Mesyuarat mengambil maklum bahawa tiada minit atau dokumen serah tugas bagi tempoh 2024–2025 dibekalkan.

Baki akaun sebanyak **RM9,765.27 setakat 31 Ogos 2026** dimaklumkan untuk rekod. Minit menegaskan jumlah ini **belum diaudit dan tidak dianggap sebagai baki yang telah disahkan**.

Keputusan: menghantar surat rasmi tuntutan dokumen dan aset kepada En. Harizan. Tindakan: Setiausaha.

**Kelas mengaji dan fasiliti KRT**

Mesyuarat mengambil maklum bahawa kelas mengaji terdahulu tidak mempunyai rekod kewangan atau yuran yang dimasukkan ke akaun KRT. Mesyuarat bersetuju sebulat suara bahawa kelas mengaji terdahulu **bukan kelas di bawah KRT**, sebaliknya dikendalikan secara peribadi oleh En. Harizan. Kelas mengaji rasmi KRT hanya akan bermula pada Januari 2027.

Bil TNB diserahkan kepada Bendahari, En. Hafiz. Aset fizikal yang direkodkan ialah Balairaya, Gelanggang Futsal dan sebidang tanah berukuran **100 kaki × 100 kaki**.

**Gelanggang futsal**

Mesyuarat memutuskan gelanggang futsal **ditutup untuk penggunaan waktu malam berkuat kuasa serta-merta**. Kotak agihan elektrik (DB box) hendaklah dikunci. Tindakan: Biro Sukan dan Biro Keselamatan.

**Kelulusan kewangan November 2026**

| Butiran | Jumlah | Catatan |
|---|---|---|
| Jamuan mesyuarat pemilihan | RM300.00 | Dibayar kepada Che Ros |
| Banner mesyuarat | RM60.00 | Tuntutan semula En. Ghazali |
| Supa Dupa Tadika | RM500.00 | Tuntutan semula En. Ghazali |
| Graduasi Tadika | RM500.00 | Tuntutan semula En. Ghazali |
| Tunggakan bil TNB | RM1,132.65 | Tindakan: Bendahari |
| **Jumlah kos November 2026** | **RM2,492.65** | |
| Peti Tunai Runcit | RM500.00 | Peruntukan peti tunai |
| **Jumlah keseluruhan direkodkan** | **RM2,992.65** | Kos + peti tunai |

Minit memberi nota rekod bahawa jumlah RM2,992.65 ialah perbelanjaan diluluskan RM2,492.65 **ditambah** nilai Peti Tunai Runcit RM500.00 — bukan semata-mata jumlah perbelanjaan.

**Hal-hal lain**

*Projek Kalendar KRT.* Kos projek ditanggung sepenuhnya oleh Setiausaha, En. Azlan Ahmad, tanpa tuntutan. Harga minimum ditetapkan RM5 seunit dan sumbangan lebih tinggi dialu-alukan. Hasil jualan akan diinfaqkan kepada Surau. Aliran kewangan yang dimaklumkan ialah Akaun Setiausaha → Akaun KRT → Akaun Surau.

*Bantuan Majlis Berkhatan.* Bagi program di Masjid Al-Ikhlas pada **6 Disember 2026**, KRT bersedia menghantar wakil AJK untuk membantu menyiram peserta menggunakan pam air KRT. Ujian kebolehlaksanaan hendaklah dibuat terlebih dahulu. Butiran wakil belum dinyatakan.

**Jawatankuasa utama dan lapan biro**

Pengerusi En. Mohd Ghazali bin Daud, Timbalan Pengerusi En. Muhammad Syazwan, Setiausaha En. Azlan Ahmad, Timbalan Setiausaha En. Nasrul Hakim, Bendahari En. Muhammad Hafiz, Juruaudit En. Luzman. Lapan biro dengan ketua masing-masing direkodkan dalam Seksyen 5 minit.

Mesyuarat ditangguhkan pada jam 6.45 malam.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-1',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/mesy29-05.jpg`,
    imageCredit:
      'Foto daripada dokumen Minit Mesyuarat Jawatankuasa KRT Taman Bukit Kepayang Bil. 1/2026, 29 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [`${IMG}/mesy29-04.jpg`, `${IMG}/mesy29-06.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T09:35:00+08:00',
    sources:
      'Minit Mesyuarat Jawatankuasa KRT Taman Bukit Kepayang Bil. 1/2026, Sesi 2026–2029, 29 November 2026 (dokumen 11 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-29',
    recordKind: 'mesyuarat',
    recordMeta: {
      jenis: 'Mesyuarat Jawatankuasa KRT Bil. 1/2026',
      tarikh: 'Ahad, 29 November 2026',
      masa: '5.00 petang – 6.45 malam',
      tempat: 'Balairaya Taman Bukit Kepayang',
      pengerusi: 'En. Mohd Ghazali bin Daud',
      pencatat: 'En. Azlan Ahmad',
      hadir: '17 daripada 25 orang AJK',
      dokumen: 'Minit rasmi 11 halaman',
    },
    imageCaptions: [
      'Mesyuarat Jawatankuasa KRT Taman Bukit Kepayang Bil. 1/2026.',
      'AJK semasa perbincangan di balairaya.',
      'Suasana mesyuarat pada 29 November 2026.',
    ],
    editorFlags: [
      'Baki akaun RM9,765.27 setakat 31 Ogos 2026 BELUM DIAUDIT. Jangan sebut sebagai baki sah tanpa audit.',
      'Status kelas mengaji terdahulu berbeza antara dua dokumen: minit 29 Nov kata "bukan kelas di bawah KRT, dikendalikan peribadi oleh En. Harizan"; laporan mesyuarat 30 Nov kata "tidak wajar dinyatakan sebagai dikelolakan oleh KRT". Kedua-duanya selari, tetapi artikel kelas mengaji perlu disemak supaya tidak bercanggah.',
      'Nama Bendahari: "En. Muhammad Hafiz" (minit ini) vs "En. Hafiz Wahab" (minit pelantikan). Sahkan.',
      'Minit menyebut program Masjid Al-Ikhlas pada 6 Disember 2026. Tarikh ini belum berlalu — jangan tulis sebagai telah berlaku.',
      'Jumlah RM2,992.65 mudah disalah baca sebagai jumlah perbelanjaan. Minit sendiri memberi nota; artikel mengekalkan nota itu.',
    ],
    replacementNote:
      'Kemas kini selepas audit baki akaun dan selepas program Masjid Al-Ikhlas 6 Disember 2026.',
    editorPick: true,
  },

  /* ---------------------------------------------------------------- */
  /* 7. HARI KANAK-KANAK TABIKA PERPADUAN                             */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-hari-kanak-2026',
    slug: 'krt-tabika-perpaduan-sambut-hari-kanak-kanak-2026',
    title: 'KRT dan Tabika Perpaduan sambut Hari Kanak-Kanak 2026',
    summary:
      '18 kanak-kanak dan 22 ibu bapa hadir pada 19 November 2026. KRT menyumbang RM500 daripada jumlah peruntukan RM750 untuk program bertema pembelajaran di luar bilik darjah.',
    body: `KRT Taman Bukit Kepayang dan Tabika Perpaduan Taman Bukit Kepayang menganjurkan sambutan Hari Kanak-Kanak bertema "Pembelajaran di Luar Bilik Darjah" pada **Khamis, 19 November 2026** di Tabika Perpaduan Taman Bukit Kepayang.

Program ini dinyatakan sebagai penganjuran bersama Tabika Perpaduan Taman Bukit Kepayang dan KRT Taman Bukit Kepayang.

**Kehadiran dan guru terlibat**

Seramai **18 orang kanak-kanak** dan **22 orang ibu bapa** hadir. Guru terlibat ialah Cikgu Hazlilaili binti Hanapi (Laili) dan Cikgu Norsazila Ariffin (Ila).

**Latar belakang**

Kerjasama antara KRT dan Tabika Perpaduan memberi ruang kepada kanak-kanak menikmati pengalaman pembelajaran yang lebih pelbagai. Laporan menyatakan pendidikan awal tidak terhad kepada aktiviti di dalam bilik darjah; bermain, berinteraksi, meneroka persekitaran dan melakukan sesuatu bersama rakan juga menyokong perkembangan kanak-kanak.

Sambutan ini membawa suasana pembelajaran keluar daripada rutin tabika, di samping menggalakkan ibu bapa dan komuniti setempat turut serta.

**Sumbangan kewangan KRT**

KRT menyokong program melalui sumbangan **RM500.00** daripada jumlah peruntukan keseluruhan **RM750.00**, selain bekerjasama dengan Tabika Perpaduan dalam menjayakan sambutan.

Laporan menyifatkan peranan KRT sebagai rakan strategik institusi pendidikan komuniti yang boleh menghubungkan keperluan setempat dengan sokongan kejiranan — bukan sekadar penyumbang dana.

**Cadangan program akan datang**

Cadangan utama ialah **Program Hari Keluarga KRT Bersama Tabika Perpaduan**, yang berpotensi menghimpunkan kanak-kanak, ibu bapa, guru dan penduduk melalui aktiviti kekeluargaan, permainan santai serta aktiviti yang menggalakkan interaksi antara generasi.

Kerjasama seterusnya juga boleh meneroka aktiviti pendidikan dan kreativiti kanak-kanak, program kesedaran serta keselamatan kanak-kanak, aktiviti kemasyarakatan dan kebajikan keluarga, sambutan perayaan dan program perpaduan, serta sukaneka dan rekreasi komuniti.

Laporan menegaskan semua itu ialah **cadangan untuk pertimbangan bersama, bukan aktiviti yang telah dilaksanakan**.

Laporan disediakan oleh En. Azlan Ahmad (Setiausaha) dan disemak/disahkan oleh En. Mohd Ghazali Daud (Pengerusi).`,
    category: 'pendidikan',
    bureauId: 'education',
    reporterId: 'reporter-2',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/kanak-04.jpg`,
    imageCredit:
      'Foto daripada dokumen Laporan Aktiviti Kerjasama KRT dan Tabika Perpaduan — Sambutan Hari Kanak-Kanak 2026, 19 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [`${IMG}/kanak-02.jpg`, `${IMG}/kanak-03.jpg`, `${IMG}/kanak-05.jpg`, `${IMG}/kanak-06.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T09:40:00+08:00',
    sources:
      'Laporan Aktiviti Komuniti Kerjasama KRT dan Tabika Perpaduan — Sambutan Hari Kanak-Kanak 2026: Pembelajaran di Luar Bilik Darjah, 19 November 2026 (dokumen 7 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-19',
    recordKind: 'aktiviti',
    recordMeta: {
      jenis: 'Sambutan Hari Kanak-Kanak — pembelajaran di luar bilik darjah',
      tarikh: 'Khamis, 19 November 2026',
      tempat: 'Tabika Perpaduan Taman Bukit Kepayang',
      penganjur: 'Tabika Perpaduan Taman Bukit Kepayang dan KRT Taman Bukit Kepayang',
      hadir: '18 kanak-kanak, 22 ibu bapa',
      dokumen: 'Laporan rasmi 7 halaman',
    },
    imageCaptions: [
      'Kanak-kanak Tabika Perpaduan semasa sambutan Hari Kanak-Kanak 2026.',
      'Cikgu dan kanak-kanak di luar bilik darjah.',
      'Ibu bapa dan penduduk yang hadir.',
      'Aktiviti bersama ibu bapa di kawasan tabika.',
      'Suasana sambutan di perkarangan Tabika Perpaduan.',
    ],
    editorFlags: [
      'Nama guru: "Cikgu Norsazila Ariffin (Ila)" dan "Cikgu Hazlilaili binti Hanapi (Laili)". Ejaan perlu disemak dengan pihak tabika.',
      'Laporan menyebut KRT menyumbang RM500 daripada jumlah peruntukan RM750. Sumber RM250 selebihnya tidak dinyatakan — sahkan sebelum menyatakan sumbangan keseluruhan.',
      'Semua program dalam bahagian "Cadangan Program Akan Datang" BELUM dilaksanakan. Jangan tulis sebagai telah berlaku.',
      'Laporan bertarikh penggal 2026–2029 tetapi aktiviti pada 19 November 2026, iaitu selepas pelantikan 1 November 2026. Pastikan rujukan sesi konsisten.',
    ],
    replacementNote:
      'Tambah butiran aktiviti sebenar yang dijalankan pada 19 November 2026 — laporan tidak menyenaraikan slot program secara terperinci.',
    editorPick: true,
  },

  /* ---------------------------------------------------------------- */
  /* 8. PROGRAM MADANI KITA 2026 — SIKAMAT                            */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-madani-sikamat-2026',
    slug: 'krt-sertai-program-madani-kita-2026-komuniti-sikamat',
    title: 'KRT sertai Program MADANI Kita 2026 bersama komuniti Sikamat',
    summary:
      'Pengerusi dan Timbalan Setiausaha mewakili KRT di Dewan Komuniti Taman Coral Heights pada Ahad, 15 November 2026. Program dianjurkan Kementerian Perpaduan Negara di 14 lokasi seluruh negara.',
    body: `KRT Taman Bukit Kepayang menyertai **Program MADANI Kita 2026 Bersama Komuniti Sikamat** yang berlangsung pada **Ahad, 15 November 2026** di Dewan Komuniti Taman Coral Heights (Coral Height), Sikamat, Seremban.

Wakil KRT yang terlibat ialah **En. Mohd Ghazali Daud (Pengerusi KRT)** dan **En. Nasrul Hakim (Timbalan Setiausaha KRT)**.

Program ini membawa tema "Memaknai Harapan Rakyat — Mendekatkan Kerajaan dengan Rakyat serta Memperkukuh Perpaduan di Peringkat Akar Umbi".

**Pihak terlibat**

Program berkaitan Kementerian Perpaduan Negara (KPN) dan agensi-agensi kerajaan yang terlibat. Laporan menyatakan KPN melalui Jabatan Perpaduan Negara dan Integrasi Nasional (JPNIN) diberi tanggungjawab sebagai tuan rumah dan penyelaras pelaksanaan Program Kenduri Rakyat MADANI dan Program MADANI Kita di **14 lokasi di seluruh negara**.

**Tujuan program**

Menurut laporan, Kerajaan memperkenalkan dua inisiatif pada 2026 iaitu Program Kenduri Rakyat MADANI dan Program MADANI Kita sebagai pendekatan mendekatkan kerajaan dengan rakyat serta memperkukuh perpaduan di peringkat akar umbi.

Program MADANI Kita memberi tumpuan kepada usaha memperluas jangkauan perkhidmatan kerajaan kepada komuniti agar lebih dekat dan mudah diakses. Kedua-dua program membawa matlamat yang sama iaitu menyuburkan semangat kebersamaan, menggalakkan interaksi antara masyarakat, serta menghidupkan budaya masyarakat.

**Perkhidmatan dan reruai**

Laporan menyatakan program ini berperanan sebagai platform yang membawa pelbagai agensi kerajaan ke satu lokasi komuniti bagi menyediakan perkhidmatan, perkongsian maklumat dan aktiviti kemasyarakatan secara langsung. Di Sikamat, pendekatan ini dapat dilihat melalui pelbagai reruai perkhidmatan dan aktiviti yang disediakan kepada pengunjung seperti yang direkodkan dalam dokumentasi bergambar laporan.

Laporan juga memetik ucapan YB Menteri Perpaduan Negara yang berharap setiap pelaksanaan program dapat dimanfaatkan sepenuhnya untuk memperkukuh jaringan kerjasama antara agensi kerajaan, pemimpin komuniti dan rakyat. KPN turut menekankan pemerkasaan Kawasan Rukun Tetangga (KRT) sebagai wadah menyatukan masyarakat.

**Manfaat kepada KRT**

Laporan menyenaraikan manfaat penyertaan: pemahaman lebih jelas mengenai pendekatan kerajaan dalam mendekati masyarakat, pengetahuan tentang jenis perkhidmatan dan inisiatif yang tersedia untuk komuniti, serta gambaran mengenai kaedah pengurusan program berskala lebih besar yang melibatkan pelbagai agensi.

Laporan membawa rujukan arkib **KRT.TBK.SBN/100-5/1/2026 (03)**.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-3',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/madani-01.jpg`,
    imageCredit:
      'Foto daripada dokumen Laporan Aktiviti KRT Taman Bukit Kepayang — Program MADANI Kita 2026, 15 November 2026. Digunakan dengan kebenaran editor.',
    additionalImages: [`${IMG}/madani-03.jpg`, `${IMG}/madani-04.jpg`, `${IMG}/madani-02.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T09:45:00+08:00',
    sources:
      'Laporan Aktiviti Penyertaan KRT Taman Bukit Kepayang dalam Program MADANI Kita 2026 Bersama Komuniti Sikamat, 15 November 2026 (dokumen 11 halaman, rujukan KRT.TBK.SBN/100-5/1/2026 (03)).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-15',
    recordKind: 'aktiviti',
    recordMeta: {
      jenis: 'Penyertaan program kerajaan peringkat komuniti',
      tarikh: 'Ahad, 15 November 2026',
      tempat: 'Dewan Komuniti Taman Coral Heights, Sikamat, Seremban, Negeri Sembilan',
      hadir: '2 wakil KRT — En. Mohd Ghazali Daud, En. Nasrul Hakim',
      dokumen: 'Laporan rasmi 11 halaman',
    },
    imageCaptions: [
      'Gerbang masuk Program MADANI Kita Bersama Komuniti Sikamat, 15 November 2026.',
      'Wakil KRT Taman Bukit Kepayang di lokasi program.',
      'Suasana ketibaan peserta di Dewan Komuniti Taman Coral Heights.',
      'Poster promosi Program MADANI Kita 2026.',
    ],
    editorFlags: [
      'Laporan memetik "YB Menteri Perpaduan Negara" tanpa nama. Jangan tambah nama tanpa pengesahan.',
      'Laporan menyebut program di 14 lokasi seluruh negara — ini merujuk keseluruhan Program MADANI Kita, bukan 14 lokasi di Seremban. Pastikan tidak disalah tafsir.',
      'Laporan tidak menyenaraikan agensi mana yang membuka reruai di Sikamat, dan tidak menyatakan jumlah pengunjung. Jangan reka.',
      'Nama "En. Nasrul Hakim" dalam laporan ini; minit pelantikan menulis "En. Nasrul Hakim Abd Jalal". Sahkan ejaan.',
    ],
    replacementNote:
      'Tambah senarai agensi yang terlibat dan jumlah pengunjung daripada pihak penganjur JPNIN.',
    editorPick: true,
  },

  /* ---------------------------------------------------------------- */
  /* 9. MARKAH SISTEM KRT ZON 3                                       */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-markah-zon3-2026',
    slug: 'krt-taman-bukit-kepayang-23-markah-sistem-krt-zon-3',
    title: 'KRT Taman Bukit Kepayang catat 23 markah dalam Sistem KRT Zon 3',
    summary:
      'Bagi tempoh 1 Januari hingga 20 November 2026, KRT Taman Bukit Kepayang memperoleh 23 daripada 100 — markah Profile 13 dan AJK 10, tanpa markah Aktiviti, Mesyuarat atau Kewangan. Laporan analisa menyifatkannya "struktur di atas kertas tanpa gerak kerja".',
    body: `Berdasarkan data Sistem KRT Zon 3 bagi tempoh **1 Januari hingga 20 November 2026**, KRT Taman Bukit Kepayang memperoleh **23 markah daripada 100**.

Pecahan markah ialah:

| Kolum | Markah | Maksimum |
|---|---|---|
| Profile | 13 | 14 |
| AJK | 10 | 10 |
| Aktiviti | 0 | 32 |
| Mesyuarat | 0 | 24 |
| Kewangan | 0 | 20 |
| **Jumlah** | **23** | **100** |

**Kedudukan dalam Zon 3**

Daripada 39 KRT yang mempunyai data lengkap dalam senarai tersusun, KRT Taman Bukit Kepayang berada di kedudukan **ke-24**. Markah tertinggi dalam zon ialah 100 (Taman Mutiara Galla dan Taman Rasah Kemayan), manakala median ialah 26 dan purata 36.3.

**Apa kata laporan analisa**

Laporan "Analisa Kekuatan dan Kelemahan KRT Zon 3" yang merangkumi 42 KRT menyenaraikan KRT Taman Bukit Kepayang dalam kategori yang mempunyai **AJK dan Profile sahaja**, dan menyifatkannya sebagai "struktur di atas kertas tanpa gerak kerja".

Laporan itu juga mengelaskan Bukit Kepayang bersama Embun Timur dan Kuarters KLIA dalam kelompok "AJK atas kertas", dengan cadangan: *"Aktifkan AJK dengan sasaran mesyuarat dan satu program."*

**Gambaran keseluruhan Zon 3**

Laporan analisa menyatakan purata markah 42 KRT ialah **37 daripada 100** (median 27.5). Hanya 7 KRT mencapai 80 ke atas, manakala 22 KRT berada di bawah 30.

Kelemahan paling ketara terletak pada pentadbiran: 32 KRT tiada markah Kewangan, 27 tiada markah Mesyuarat, dan 21 tiada markah AJK. Seramai 15 KRT hanya mendapat markah Profile.

Laporan itu menyimpulkan bahawa **AJK ialah penentu terkuat**: KRT yang mempunyai markah AJK purata 58, berbanding 16 bagi KRT tanpa markah AJK.

**Nota penting mengenai data**

Data ini merujuk tempoh **1 Januari hingga 20 November 2026**. Ia tidak mengambil kira aktiviti yang direkodkan dalam laporan lain selepas tarikh tersebut, termasuk Mesyuarat AJK Bil. 1/2026 pada 29 November 2026 dan sambutan Hari Kanak-Kanak pada 19 November 2026.

Portal memaparkan angka ini sebagai **rekod data**, bukan penilaian terhadap prestasi semasa KRT.`,
    category: 'berita-komuniti',
    reporterId: 'reporter-1',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/mesy29-06.jpg`,
    imageCredit:
      'Foto daripada dokumen Minit Mesyuarat KRT Taman Bukit Kepayang, 29 November 2026. Digunakan dengan kebenaran editor. Artikel ini tidak mempunyai gambar dokumentasi rasmi bagi data markah.',
    additionalImages: [`${IMG}/mesy29-04.jpg`],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T09:50:00+08:00',
    sources:
      'Markah Sistem KRT Zon 3, 1.1.2026 hingga 20.11.2026 (2 halaman). Laporan Analisa Kekuatan dan Kelemahan KRT Zon 3, data 1.1.2026 – 20.11.2026 (5 halaman). MARKAH-SISTEM-KRT-ZON-3-SORTED (2 halaman).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-11-20',
    recordKind: 'arkib',
    recordMeta: {
      jenis: 'Rekod data Sistem KRT Zon 3',
      tarikh: 'Data 1 Januari – 20 November 2026',
      dokumen: 'Tiga dokumen — markah mentah, markah tersusun, laporan analisa',
    },
    imageCaptions: [
      'Suasana mesyuarat KRT Taman Bukit Kepayang — gambar sokongan, bukan dokumentasi data markah.',
      'AJK KRT semasa perbincangan.',
    ],
    editorFlags: [
      'DUA FAIL MARKAH: "MARKAH SISTEM KRT ZON 3" dan "MARKAH-SISTEM-KRT-ZON-3-SORTED" mempunyai data identik, tetapi fail pertama tersusun mengikut abjad dan yang kedua mengikut jumlah markah menurun. Hanya satu digunakan untuk kedudukan.',
      'Jumlah KRT berbeza antara dokumen: laporan analisa menyebut skop 42 KRT, tetapi jadual markah mengandungi 39 baris dengan data lengkap. Empat KRT tiada dalam jadual — sahkan sama ada ia dikecualikan atau data tidak lengkap.',
      'Angka 42 vs 39 dan kedudukan ke-24 perlu disemak dengan JPNIN sebelum penerbitan muktamad, kerana kedudukan bergantung pada bilangan KRT yang dimasukkan.',
      'Data hanya sehingga 20 November 2026. Aktiviti 29 November 2026 dan kemudiannya belum dimasukkan. Jangan gunakan angka ini untuk menilai prestasi semasa KRT.',
      'Artikel ini tidak mempunyai foto dokumentasi rasmi bagi data markah. Gambar yang digunakan ialah gambar mesyuarat sebagai sokongan visual — jangan tulis kapsyen yang mengaitkannya dengan data.',
    ],
    replacementNote:
      'Dapatkan pengesahan JPNIN tentang bilangan sebenar KRT dalam Zon 3 dan kedudukan rasmi Bukit Kepayang. Kemas kini selepas data Disember 2026 dikeluarkan.',
    specialReport: true,
  },
];

/* ======================================================================== */
/* BATCH 3 — LAPORAN AKTIVITI BOLA SEPAK (4 Disember 2026)                  */
/* Dokumen: Laporan Aktiviti Perlawanan Persahabatan Bola Sepak             */
/* Kepayang FC vs TMG FC, 6 halaman.                                        */
/* ======================================================================== */

export const laporanKrtBatch3: LaporanKrtEntry[] = [
  /* ---------------------------------------------------------------- */
  /* 10. BOLA SEPAK — PERLAWANAN PERSAHABATAN KEPAYANG FC vs TMG FC    */
  /* ---------------------------------------------------------------- */
  {
    id: 'krt-bola-sepak-2026',
    slug: 'kepayang-fc-tewaskan-tmg-fc-4-3-perlawanan-persahabatan-disember-2026',
    title: 'Kepayang FC tewaskan TMG FC 4–3 dalam perlawanan persahabatan bulanan',
    summary:
      'Perlawanan persahabatan bulanan anjuran Biro Sukan dan Rekreasi KRT menyaksikan Kepayang FC menewaskan TMG FC 4–3 di Padang Kota Serimas pada 3 Disember 2026, melibatkan 21 pemain.',
    body: `Kepayang FC menewaskan TMG FC dengan keputusan **4–3** dalam perlawanan persahabatan bola sepak bulanan yang berlangsung pada **Khamis, 3 Disember 2026, jam 10.00 malam hingga 12.00 tengah malam** di Padang Kota Serimas.

Perlawanan itu dianjurkan dan dikelolakan oleh **Biro Sukan dan Rekreasi KRT Taman Bukit Kepayang**, dengan En. Mohd Sufi selaku Ketua Biro Sukan dan Rekreasi sebagai pengelola program.

**21 pemain terlibat**

Seramai **21 orang pemain** terlibat dalam perlawanan ini. Menurut laporan aktiviti itu, sebahagian besar pemain merupakan belia dan penduduk Taman Bukit Kepayang.

Laporan tersebut menyatakan perlawanan berlangsung dalam suasana penuh semangat kesukanan dan persaingan yang sihat. Sepanjang dua jam perlawanan, kedua-dua pasukan mempamerkan permainan yang kompetitif.

**Tiga objektif program**

Laporan aktiviti menyenaraikan tiga objektif: memupuk semangat kesukanan, gaya hidup sihat dan mengeratkan silaturahim dalam kalangan belia Taman Bukit Kepayang; mengadakan aktiviti riadah bulanan bagi menggalakkan penyertaan aktif belia dalam aktiviti KRT; serta memantapkan keserasian pasukan dan menyediakan medan persiapan teknikal sebelum menyertai pertandingan atau liga bola sepak akan datang.

**Kos sewa padang RM550, sumber sumbangan pemain**

Kos sewa padang bagi satu pasukan ialah **RM550.00**. Sumber kewangan program ialah sumbangan sendiri para pemain terlibat, dengan sumbangan anggaran kira-kira **RM30.00 seorang**.

Laporan itu menyatakan dengan jelas bahawa jumlah kutipan sebenar, jumlah penyumbang dan baki selepas pembayaran **tidak dinyatakan**, oleh itu jumlah kutipan keseluruhan dan baki kewangan tidak dianggarkan dalam laporan tersebut.

**Impak kualitatif, bukan kuantitatif**

Laporan menyebut penglibatan pemain belia dan penduduk membantu memperkukuh hubungan serta menggalakkan komuniti belia yang aktif di Taman Bukit Kepayang. Kepayang FC juga memperoleh pendedahan melalui perlawanan sebenar sebagai persediaan awal menghadapi saingan liga akan datang.

Kedua-dua kenyataan impak itu merupakan hasil **kualitatif** berdasarkan maklumat program; tiada ukuran kuantitatif impak dibekalkan dalam dokumen.

**Pengesahan dokumen**

Laporan aktiviti itu disediakan oleh En. Mohd Sufi (Ketua Biro Sukan dan Rekreasi) dan disahkan oleh En. Azlan bin Ahmad (Setiausaha KRT Taman Bukit Kepayang), kedua-duanya bertarikh 4 Disember 2026.

Enam keping foto dokumentasi dalam dokumen asal menunjukkan En. Mohd Sufi memberikan arahan kepada pasukan, aksi pemain di atas padang sintetik dalam perlawanan malam, serta pemain Kepayang FC bergambar bersama selepas perlawanan.`,
    category: 'sukan-rekreasi',
    bureauId: 'sports',
    reporterId: 'reporter-1',
    reporterName: 'Meja Komuniti BBK',
    heroImage: `${IMG}/bola-kepayang-fc-01.jpg`,
    imageCredit:
      'Foto dokumentasi Laporan Aktiviti Perlawanan Persahabatan Bola Sepak Kepayang FC vs TMG FC, Biro Sukan dan Rekreasi KRT Taman Bukit Kepayang. Diterima daripada editor.',
    additionalImages: [
      `${IMG}/bola-kepayang-fc-02.jpg`,
      `${IMG}/bola-kepayang-fc-03.jpg`,
      `${IMG}/bola-kepayang-fc-04.jpg`,
      `${IMG}/bola-kepayang-fc-05.jpg`,
      `${IMG}/bola-kepayang-fc-06.jpg`,
    ],
    coverageDate: TARIKH_SUSUN,
    publishedAt: '2026-12-04T10:30:00+08:00',
    sources:
      'Laporan Aktiviti Perlawanan Persahabatan Bola Sepak Kepayang FC vs TMG FC 2026, Biro Sukan dan Rekreasi KRT Taman Bukit Kepayang (dokumen 6 halaman, disahkan 4 Disember 2026).',
    contentLabel: 'rekod-terdahulu',
    recordDate: '2026-12-03',
    recordKind: 'aktiviti',
    recordMeta: {
      jenis: 'Laporan aktiviti — perlawanan persahabatan bola sepak bulanan',
      tarikh: 'Khamis, 3 Disember 2026',
      masa: '10.00 malam – 12.00 tengah malam',
      tempat: 'Padang Kota Serimas',
      penganjur: 'Biro Sukan dan Rekreasi, KRT Taman Bukit Kepayang',
      pengerusi: 'En. Mohd Sufi (Ketua Biro Sukan dan Rekreasi)',
      hadir: '21 orang pemain',
      dokumen: 'Laporan aktiviti 6 halaman',
    },
    imageCaptions: [
      'Pemain Kepayang FC bergambar bersama selepas perlawanan persahabatan menentang TMG FC di Padang Kota Serimas.',
      'En. Mohd Sufi, Ketua Biro Sukan dan Rekreasi KRT, memberikan arahan kepada pasukan sebelum dan semasa aktiviti.',
      'Aksi pemain di atas padang sintetik dalam suasana perlawanan malam.',
      'Aksi perebutan bola antara pemain kedua-dua pasukan.',
      'Pemain Kepayang FC bersedia dan bergerak di atas padang.',
      'Pemain berjalan di padang selepas aksi perlawanan.',
    ],
    editorFlags: [
      'Masa perlawanan 10.00 malam – 12.00 tengah malam dicatat tepat seperti dokumen. Sahkan sama ada ini masa sebenar sepak mula atau masa tempahan padang.',
      'Kos sewa padang RM550.00 dinyatakan "bagi satu pasukan". Sahkan sama ada pasukan lawan menanggung kos yang sama — dokumen tidak menyatakannya.',
      'Sumbangan anggaran RM30.00 seorang × 21 pemain = RM630, iaitu lebih tinggi daripada RM550. Angka RM630 ini DIKIRA oleh portal, BUKAN daripada dokumen. Dokumen menegaskan jumlah kutipan sebenar tidak dinyatakan — jangan sebut RM630 sebagai fakta.',
      'Dokumen tidak menyatakan jumlah penyumbang sebenar, baki kewangan, pengadil, jumlah penonton atau siapa penjaring gol. Jangan tambah maklumat ini tanpa sumber.',
      'Nama fail foto dalam dokumen menunjukkan tarikh muat naik 4 Disember 2026; masa pengambilan asal tidak dinyatakan secara berasingan (catatan ini terdapat dalam dokumen asal).',
      'Lokasi "Padang Kota Serimas" dicatat tepat seperti dokumen. Dokumen tidak menyatakan daerah atau negeri — sahkan jika hendak dinyatakan dalam berita lain.',
    ],
    replacementNote:
      'Kemas kini artikel ini jika Biro Sukan membekalkan jumlah kutipan sebenar, baki kewangan, senarai penjaring gol atau butiran liga yang akan disertai.',
    lead: true,
    editorPick: true,
    specialReport: false,
  },
];
