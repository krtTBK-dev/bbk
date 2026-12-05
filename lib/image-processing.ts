'use client';

import { IDENTITY_KEY } from '@/lib/site-identity';

/**
 * PEMPROSES IMEJ UNTUK MUAT NAIK
 * ==============================
 * Masalah sebenar: portal menyimpan data dalam localStorage yang hanya muat
 * ~5 MB DAN semua data mesti berbentuk teks. Gambar telefon 3–8 MB akan
 * menyebabkan `QuotaExceededError` — muat naik kelihatan berjaya tetapi
 * hilang selepas refresh.
 *
 * Penyelesaian: imej dimampatkan/diskala di dalam pelayar sebelum disimpan
 * sebagai data URL WebP/JPEG. Ini menjadikan muat naik BENAR-BENAR kekal
 * selepas refresh, tanpa backend.
 *
 * Ia juga mengekalkan nisbah aspek (tiada regangan) dan tidak mengubah
 * warna asal logo.
 */

export interface ProcessedImage {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  fileName: string;
}

const MAX_BYTES = 900 * 1024; // ~900 KB data URL — selamat untuk localStorage

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Fail ini tidak dapat dibaca sebagai imej. Cuba JPG, PNG atau WebP.'));
    };
    img.src = url;
  });
}

/**
 * @param file        Fail daripada input
 * @param maxWidth    Lebar maksimum (px) — lebih besar = lebih tajam, lebih berat
 * @param keepAlpha   Kekalkan ketelusan (logo). Jika false, guna JPEG.
 */
export async function processImage(file: File, maxWidth: number, keepAlpha: boolean): Promise<ProcessedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Hanya fail imej (JPG, PNG, WebP) diterima.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Fail melebihi 20 MB. Kecilkan imej terlebih dahulu.');
  }

  const img = await loadImage(file);
  const ratio = img.naturalHeight / img.naturalWidth;
  const width = Math.min(maxWidth, img.naturalWidth);
  const height = Math.round(width * ratio);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Pelayar ini tidak menyokong pemprosesan imej.');

  /* Latar putih hanya untuk JPEG; PNG/WEBP mengekalkan ketelusan. */
  if (!keepAlpha) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const tryTypes: Array<{ type: string; quality: number }> = keepAlpha
    ? [{ type: 'image/webp', quality: 0.92 }, { type: 'image/png', quality: 1 }]
    : [{ type: 'image/webp', quality: 0.88 }, { type: 'image/jpeg', quality: 0.86 }];

  let best = '';
  for (const attempt of tryTypes) {
    const dataUrl = canvas.toDataURL(attempt.type, attempt.quality);
    /* Pelayar yang tidak menyokong format akan mengembalikan PNG asal. */
    if (!dataUrl.startsWith('data:image/')) continue;
    best = dataUrl;
    if (dataUrl.length <= MAX_BYTES) break;
  }
  if (!best) throw new Error('Imej tidak dapat diproses oleh pelayar ini.');

  /* Jika masih terlalu besar, ulang pada separuh lebar. */
  let finalUrl = best;
  let finalWidth = width;
  let finalHeight = height;
  let guard = 0;
  while (finalUrl.length > MAX_BYTES && guard < 4) {
    guard += 1;
    finalWidth = Math.round(finalWidth * 0.72);
    finalHeight = Math.round(finalHeight * 0.72);
    canvas.width = finalWidth;
    canvas.height = finalHeight;
    const ctx2 = canvas.getContext('2d');
    if (!ctx2) break;
    if (!keepAlpha) {
      ctx2.fillStyle = '#FFFFFF';
      ctx2.fillRect(0, 0, finalWidth, finalHeight);
    }
    ctx2.imageSmoothingQuality = 'high';
    ctx2.drawImage(img, 0, 0, finalWidth, finalHeight);
    finalUrl = canvas.toDataURL(keepAlpha ? 'image/webp' : 'image/jpeg', 0.8);
  }

  return {
    dataUrl: finalUrl,
    width: finalWidth,
    height: finalHeight,
    bytes: finalUrl.length,
    fileName: file.name,
  };
}

/** Anggaran saiz storan yang digunakan oleh modul identiti. */
export function identityStorageBytes(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    return raw ? raw.length : 0;
  } catch {
    return 0;
  }
}
