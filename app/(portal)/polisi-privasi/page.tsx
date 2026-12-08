import type { Metadata } from 'next';
import { PolicyPage } from '@/components/policy-page';

export const metadata: Metadata = {
  title: 'Polisi Privasi',
  description: 'Maklumat tentang data, borang hubungan dan perkhidmatan pihak ketiga di Berita Bukit Kepayang.',
};

const sections = [
  { title: 'Skop portal awam', paragraphs: ['Portal ini menerbitkan snapshot artikel komuniti baca sahaja yang disertakan dalam release semasa. Ia tidak menyediakan akaun, newsroom, pangkalan data editorial atau penyimpanan hantaran borang.'] },
  { title: 'Borang hubungan', paragraphs: ['Borang hubungan, pembetulan, cadangan perniagaan dan aduan pada laman ini menyediakan mesej e-mel kepada krtbukitkepayang@gmail.com melalui aplikasi e-mel pada peranti anda. Laman ini tidak menyimpan atau menghantar butiran borang. Mesej hanya dihantar apabila anda menekan butang hantar dalam aplikasi e-mel. Lampiran perlu ditambah sendiri dalam aplikasi tersebut.'] },
  { title: 'Maklumat peribadi', paragraphs: ['Berikan hanya maklumat yang diperlukan untuk menjawab pertanyaan. Jangan sertakan kata laluan, nombor pengenalan, maklumat kewangan atau data sensitif yang tidak berkaitan. Jika anda menghantar e-mel, pengendalian mesej selepas penghantaran tertakluk kepada perkhidmatan e-mel dan proses penerima.'] },
  { title: 'Akaun newsroom', paragraphs: ['Fungsi akaun dan log masuk tidak tersedia dalam portal awam ini. Tiada akaun atau sesi newsroom dicipta atau diproses oleh release semasa.'] },
  { title: 'Kuki dan storan pelayar', paragraphs: ['Portal tidak menyimpan sesi akaun atau kandungan editorial dalam storan pelayar. Penyedia hosting mungkin memproses log teknikal asas untuk operasi dan keselamatan perkhidmatannya; rujuk dasar penyedia hosting untuk butiran lanjut.'] },
  { title: 'Analitik dan perkongsian', paragraphs: ['Analitik pembaca tidak disimpan oleh fungsi editorial semasa. Pautan WhatsApp, Facebook dan sumber luar hanya dibuka selepas anda memilihnya; penggunaan laman pihak ketiga tertakluk pada dasar privasi penyedia masing-masing.'] },
  { title: 'Pertanyaan', paragraphs: ['Untuk pertanyaan privasi, hubungi editor di krtbukitkepayang@gmail.com.'] },
];

export default function PrivacyPolicyPage() {
  return <PolicyPage eyebrow="DATA & PRIVASI" title="Polisi Privasi" intro="Penerangan tentang maklumat yang dikendalikan apabila anda membaca portal atau menghubungi editor." sections={sections} type="privacy" />;
}
