import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = {
  title: 'Polisi Privasi',
  description: 'Maklumat tentang data, borang hubungan dan perkhidmatan pihak ketiga di Berita Bukit Kepayang.',
};

const sections = [
  { title: 'Skop portal', paragraphs: ['Berita Bukit Kepayang (BBK) menerbitkan maklumat komuniti dan menyediakan pautan hubungan kepada editor. Fungsi newsroom dan pangkalan data editorial sedang disediakan; jangan anggap tindakan dalam paparan pentadbir sebagai rekod kekal sehingga penyambungan Supabase disahkan.'] },
  { title: 'Borang hubungan dan aduan', paragraphs: ['Borang aduan dihantar ke backend dan disimpan dalam pangkalan data Supabase yang aksesnya dihadkan kepada editor BBK. Sistem menghantar notifikasi kepada krtbukitkepayang@gmail.com menggunakan Gmail rasmi melalui Google Apps Script. Jika penghantaran e-mel gagal, rekod aduan tetap disimpan dan penghantaran dicuba semula. Borang hubungan, pembetulan dan cadangan perniagaan yang lain masih menyediakan e-mel dalam aplikasi e-mel pengguna dan tidak disimpan oleh laman ini. Lampiran perlu ditambah sendiri dalam aplikasi tersebut.'] },
  { title: 'Maklumat peribadi', paragraphs: ['Berikan hanya maklumat yang diperlukan untuk menjawab pertanyaan. Jangan sertakan kata laluan, nombor pengenalan, maklumat kewangan atau data sensitif yang tidak berkaitan. Jika anda menghantar e-mel, pengendalian mesej selepas penghantaran tertakluk kepada perkhidmatan e-mel dan proses penerima.'] },
  { title: 'Akaun newsroom', paragraphs: ['Akses pentadbir menggunakan Supabase Auth apabila konfigurasi dan pangkalan data editorial tersedia. Pendaftaran awam dimatikan. Akses dihadkan kepada akaun rasmi Ketua Editor sahaja.'] },
  { title: 'Kuki dan storan pelayar', paragraphs: ['Sesi log masuk pentadbir boleh menggunakan kuki yang diperlukan oleh Supabase Auth. Kod laman ini tidak membaca semula kandungan newsroom prototaip daripada localStorage. Tetapan peribadi lama dalam pelayar tidak dijadikan sumber berita atau rekod editorial.'] },
  { title: 'Analitik dan perkongsian', paragraphs: ['Analitik pembaca tidak disimpan oleh fungsi editorial semasa. Pautan WhatsApp, Facebook dan sumber luar hanya dibuka selepas anda memilihnya; penggunaan laman pihak ketiga tertakluk pada dasar privasi penyedia masing-masing.'] },
  { title: 'Pertanyaan', paragraphs: ['Untuk pertanyaan privasi, hubungi editor di krtbukitkepayang@gmail.com.'] },
];

export default function PrivacyPolicyPage() {
  return <PolicyPage eyebrow="DATA & PRIVASI" title="Polisi Privasi" intro="Penerangan tentang maklumat yang dikendalikan apabila anda membaca portal atau menghubungi editor." sections={sections} type="privacy" />;
}
