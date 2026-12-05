import type { NextConfig } from 'next';

/**
 * ID BINAAN — dibakar ke dalam bundle klien DAN ke dalam HTML pelayan.
 *
 * Tujuan: mengesan bundle basi. Jika dokumen HTML yang dimuatkan oleh pelayar
 * datang daripada binaan yang berbeza daripada JavaScript yang dijalankannya,
 * React akan melaporkan ralat hidrasi walaupun kod sumber betul.
 * `components/version-guard.tsx` membandingkan kedua-dua nilai ini dan memuat
 * semula sekali sahaja apabila ia tidak sepadan.
 *
 * Nilai dibina daripada cap masa semasa pelayan bermula, jadi setiap sesi
 * pembangunan menghasilkan ID baharu.
 */
const BUILD_ID = process.env.BBK_BUILD_ID || `v52-${Date.now().toString(36)}`;

// Next.js 16 menyekat sumber pembangunan (/_next/*) yang diminta daripada hos
// yang tidak disenaraikan. Tanpa senarai ini, React tidak dapat hydrate dan
// halaman akan tersekat pada skrin pemuatan.
//
// - localhost / 127.0.0.1 / [::1] : ujian tempatan
// - *.e2b.app                     : hos proksi pratonton Arena
// - *.arena.ai                    : hos pratonton alternatif
const devOrigins = ['localhost', '127.0.0.1', '[::1]', '*.e2b.app', '*.arena.ai'];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: devOrigins,
  distDir: process.env.BBK_DIST_DIR || '.next',
  devIndicators: false,

  // ID binaan boleh dibaca oleh komponen klien.
  env: {
    NEXT_PUBLIC_BUILD_ID: BUILD_ID,
  },

  /**
   * HALANG CACHE PADA LAPISAN PROKSI
   * --------------------------------
   * Pratonton Arena dihidangkan melalui proksi. Tanpa arahan ini, proksi
   * (atau cache CDN di hadapannya) boleh menyimpan dokumen HTML lama dan
   * terus memaparkan versi sebelum perubahan dibuat — walaupun pelayan dev
   * sudah menghantar HTML baharu.
   */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
          { key: 'Surrogate-Control', value: 'no-store' },
          { key: 'CDN-Cache-Control', value: 'no-store' },
          { key: 'X-BBK-Build', value: BUILD_ID },
        ],
      },
    ];
  },
};

export default nextConfig;
