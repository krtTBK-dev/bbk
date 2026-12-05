'use client';

import { useEffect } from 'react';

/**
 * PENJAGA VERSI — menyembuhkan bundle basi secara automatik.
 *
 * MASALAH YANG DIA SELESAIKAN
 * ---------------------------
 * Panel pratonton Arena menyimpan dokumen HTML dan cebisan JavaScript dari
 * sesi terdahulu. Apabila kod berubah, dokumen lama itu masih memuatkan
 * JavaScript LAMA sementara pelayan menghantar HTML BAHARU. React kemudian
 * melaporkan:
 *
 *   "A tree hydrated but some attributes of the server rendered HTML
 *    didn't match the client properties."
 *
 * Ralat itu BUKAN pepijat dalam kod semasa — ia tanda HTML dan JS datang
 * daripada dua binaan berbeza. Memuat semula membetulkannya, tetapi pelayar
 * tidak tahu ia perlu berbuat demikian.
 *
 * CARA IA BERFUNGSI
 * -----------------
 * 1. HTML pelayan menulis `<meta name="bbk-build" content="...">`.
 * 2. Bundle klien membawa BUILD_ID yang sama, dibakar semasa kompil.
 * 3. Jika kedua-duanya BERBEZA, bundle ini basi → muat semula sekali.
 * 4. Kunci sesi menghalang gelung muat semula tanpa henti.
 *
 * Jika kedua-duanya sama, komponen ini tidak melakukan apa-apa.
 */

const SESSION_KEY = 'bbk-build-guard';

export function VersionGuard() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="bbk-build"]');
    const served = meta?.getAttribute('content') ?? '';
    const bundled = process.env.NEXT_PUBLIC_BUILD_ID ?? '';

    if (!served || !bundled || served === bundled) return;

    // Elak gelung: satu cubaan setiap versi dokumen.
    try {
      if (sessionStorage.getItem(SESSION_KEY) === `${served}->${bundled}`) return;
      sessionStorage.setItem(SESSION_KEY, `${served}->${bundled}`);
    } catch {
      return;
    }

    // `replace` supaya butang "kembali" tidak membawa pengguna ke dokumen basi.
    window.location.reload();
  }, []);

  return null;
}
