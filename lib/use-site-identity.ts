'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_IDENTITY,
  FONT_STACK,
  IDENTITY_EVENT,
  defaultIdentityStore,
  readIdentityStore,
  type IdentityConfig,
  type IdentityStore,
} from '@/lib/site-identity';

/**
 * Membaca identiti yang DITERBITKAN sahaja — draf editor tidak pernah
 * sampai kepada pembaca sebelum "Terbitkan Perubahan" ditekan.
 */
export function useSiteIdentity() {
  const [store, setStore] = useState<IdentityStore>(defaultIdentityStore);
  const [ready, setReady] = useState(false);

  const reload = useCallback(() => setStore(readIdentityStore()), []);

  useEffect(() => {
    reload();
    setReady(true);
    const onChange = () => reload();
    window.addEventListener(IDENTITY_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(IDENTITY_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, [reload]);

  const fallback = useMemo(() => DEFAULT_IDENTITY, []);
  const config: IdentityConfig = ready ? store.published.config : fallback;

  return { ready, config, publishedAt: store.published.publishedAt };
}

/**
 * Tukar konfigurasi identiti kepada gaya CSS dalaman.
 *
 * Menggunakan pembolehubah CSS (bukan mengubah kod) supaya editor boleh
 * menukar saiz/warna tanpa sentuhan kod. Nilai desktop & mudah alih
 * diselesaikan melalui `@media` di `app/globals.css`.
 */
export function identityStyle(config: IdentityConfig): React.CSSProperties {
  const { logo, banner, masthead, slogan } = config;
  return {
    /* Logo */
    ['--id-logo-h' as string]: `${logo.heightDesktop}px`,
    ['--id-logo-h-m' as string]: `${logo.heightMobile}px`,
    ['--id-logo-gap' as string]: `${logo.gap}px`,
    ['--id-logo-plate' as string]: logo.plate > 0 ? `rgba(255,255,255,${(logo.plate / 100).toFixed(2)})` : 'transparent',
    /* Banner / artwork */
    ['--id-banner-w' as string]: `${banner.widthDesktop}%`,
    ['--id-banner-w-m' as string]: `${banner.widthMobile}%`,
    ['--id-banner-minh' as string]: `${banner.heightDesktop}px`,
    ['--id-banner-minh-m' as string]: `${banner.heightMobile}px`,
    ['--id-banner-pos' as string]: `${banner.focusX}% ${banner.focusY}%`,
    ['--id-banner-opacity' as string]: `${banner.opacity / 100}`,
    /* Masthead */
    ['--id-title-size' as string]: `${masthead.sizeDesktop}rem`,
    ['--id-title-size-m' as string]: `${masthead.sizeMobile}rem`,
    ['--id-title-weight' as string]: String(masthead.weight),
    ['--id-title-spacing' as string]: `${masthead.letterSpacing}em`,
    ['--id-title-color' as string]: masthead.color,
    ['--id-title-font' as string]: FONT_STACK[masthead.fontFamily],
    ['--id-title-align' as string]: masthead.align,
    ['--id-plate' as string]: masthead.plate > 0 ? `rgba(255,255,255,${(masthead.plate / 100).toFixed(2)})` : 'transparent',
    /* Slogan */
    ['--id-slogan-size' as string]: `${slogan.sizeDesktop}rem`,
    ['--id-slogan-size-m' as string]: `${slogan.sizeMobile}rem`,
    ['--id-slogan-color' as string]: slogan.color,
    ['--id-slogan-style' as string]: slogan.italic ? 'italic' : 'normal',
  } as React.CSSProperties;
}
