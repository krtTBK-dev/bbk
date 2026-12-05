import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = {
  title: 'Polisi Privasi',
  description: 'Maklumat tentang data, borang hubungan dan perkhidmatan pihak ketiga di Berita Bukit Kepayang.',
};

const sections = [
  { title: 'Skop portal', paragraphs: ['Berita Bukit Kepayang (BBK) menerbitkan maklumat komuniti dan menyediakan pautan hubungan kepada editor. Fungsi newsroom dan pangkalan data editorial sedang disediakan; jangan anggap tindakan dalam paparan pentadbir sebagai rekod kekal sehingga penyambungan Supabase disahkan.'] },
  { title: 'Borang hubungan', paragraphs: ['Borang hubungan, pembetulan, cadangan perniagaan dan aduan pada laman ini menyediakan mesej e-mel kepada krtbukitkepayang@gmail.com melalui aplikasi e-mel pada peranti anda. Laman ini tidak menyimpan atau menghantar butiran borang. Mesej hanya dihantar apabila anda menekan butang hantar dalam aplikasi e-mel. Lampiran perlu ditambah sendiri dalam aplikasi tersebut.'] },
  { title: 'Maklumat peribadi', paragraphs: ['Berikan hanya maklumat yang diperlukan untuk menjawab pertanyaan. Jangan sertakan kata laluan, nombor pengenalan, maklumat kewangan atau data sensitif yang tidak berkaitan. Jika anda menghantar e-mel, pengendalian mesej selepas penghantaran tertakluk kepada perkhidmatan e-mel dan proses penerima.'] },
  { title: 'Akaun newsroom', paragraphs: ['Akses pentadbir menggunakan Supabase Auth apabila konfigurasi dan pangkalan data editorial tersedia. Pendaftaran awam dimatikan. Akses dihadkan kepada akaun rasmi Ketua Editor sahaja.'] },
  { title: 'Kuki dan storan pelayar', paragraphs: ['Sesi log masuk pentadbir boleh menggunakan kuki yang diperlukan oleh Supabase Auth. Kod laman ini tidak membaca semula kandungan newsroom prototaip daripada localStorage. Tetapan peribadi lama dalam pelayar tidak dijadikan sumber berita atau rekod editorial.'] },
  { title: 'Analitik dan perkongsian', paragraphs: ['Analitik pembaca tidak disimpan oleh fungsi editorial semasa. Pautan WhatsApp, Facebook dan sumber luar hanya dibuka selepas anda memilihnya; penggunaan laman pihak ketiga tertakluk pada dasar privasi penyedia masing-masing.'] },
  { title: 'Pertanyaan', paragraphs: ['Untuk pertanyaan privasi, hubungi editor di krtbukitkepayang@gmail.com.'] },
];

export default function PrivacyPolicyPage() {
  return <PolicyPage eyebrow="DATA & PRIVASI" title="Polisi Privasi" intro="Penerangan tentang maklumat yang dikendalikan apabila anda membaca portal atau menghubungi editor." sections={sections} type="privacy" />;
}
