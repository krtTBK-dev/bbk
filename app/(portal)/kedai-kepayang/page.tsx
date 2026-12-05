import { redirect } from 'next/navigation';

/**
 * ALIH HALAMAN (pusingan 24)
 * --------------------------
 * Direktori "Kedai Kepayang" dinamakan semula sebagai
 * "Dunia Perniagaan & Digital (e-dagang)". Pautan lama dan penanda buku
 * pembaca dihalakan ke lokasi baharu supaya tiada pautan rosak.
 */
export default function KedaiPage() {
  redirect('/dunia-perniagaan-digital');
}
