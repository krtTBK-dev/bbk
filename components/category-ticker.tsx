'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/utils';

export interface TickerItem {
  href: string;
  label: string;
  /** Utama & Galeri kekalkan gaya tebal huruf besar seperti asal. */
  strong?: boolean;
}

/** Kelajuan sasaran dalam piksel sesaat — perlahan, tidak mengganggu bacaan. */
const SPEED_PX_PER_SECOND = 42;
const MIN_DURATION = 28;
const MAX_DURATION = 95;
/** Bar bergerak pada skrin lebar apabila pengguna tidak meminta reduced motion. */
const MARQUEE_QUERY = '(min-width: 701px) and (prefers-reduced-motion: no-preference)';
/**
 * Skrin sempit: label kategori jauh lebih lebar daripada bekas (contoh sebenar
 * 390px: 1597px kandungan dalam 288px bekas). Tanpa gerakan, pengguna tidak
 * nampak bahawa bar itu boleh dilurut — ia kelihatan seperti label yang
 * terpotong dan "tidak bergerak".
 *
 * Gerakan mudah alih menggunakan animasi BERASINGAN (nav-ticker-slide-mobile)
 * supaya peraturan desktop — nav-ticker-slide 79.7s — tidak terjejas langsung.
 * Reduced motion tetap dihormati.
 */
const MOBILE_MOTION_QUERY = '(max-width: 700px) and (prefers-reduced-motion: no-preference)';

export function CategoryTicker({ items }: { items: TickerItem[] }) {
  const pathname = usePathname();
  const viewportRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLUListElement>(null);
  const [marquee, setMarquee] = useState(false);
  const [mobileMotion, setMobileMotion] = useState(false);
  /**
   * Skrin sentuh tiada `:hover`, jadi gerakan tidak akan berhenti apabila
   * pengguna menekan bar untuk membaca. Keadaan ini dikawal dalam JS.
   */
  const [touching, setTouching] = useState(false);
  const [pairs, setPairs] = useState(2);
  const [duration, setDuration] = useState(48);

  // Aktifkan/hidupkan semula mengikut saiz skrin dan tetapan reduced motion.
  useEffect(() => {
    const wide = window.matchMedia(MARQUEE_QUERY);
    const narrow = window.matchMedia(MOBILE_MOTION_QUERY);
    const sync = () => {
      setMarquee(wide.matches);
      setMobileMotion(narrow.matches);
    };
    sync();
    wide.addEventListener('change', sync);
    narrow.addEventListener('change', sync);
    return () => {
      wide.removeEventListener('change', sync);
      narrow.removeEventListener('change', sync);
    };
  }, []);

  /** Bergerak dalam mana-mana mod? Kedua-dua mod berkongsi pengukuran yang sama. */
  const animate = marquee || mobileMotion;

  /**
   * Skrin sentuh: `onTouchEnd` tidak selalu tercetus (jari bergeser keluar,
   * pelayar mudah alih membatalkan sentuhan, skrol halaman mengambil alih).
   * Jika itu berlaku, bar akan tersekat berhenti selama-lamanya.
   *
   * Penyelesaian: selepas pengguna mula menyentuh, sambung semula secara
   * automatik apabila sentuhan tamat — dibaca daripada `touches.length`
   * dan juga sebagai jaring keselamatan berkala.
   */
  useEffect(() => {
    if (!touching) return;
    const release = () => setTouching(false);
    // Jaring keselamatan: jangan biarkan bar berhenti lebih 12 saat.
    const safety = window.setTimeout(() => setTouching(false), 12_000);
    window.addEventListener('touchend', release, { passive: true });
    window.addEventListener('touchcancel', release, { passive: true });
    window.addEventListener('pointerup', release, { passive: true });
    return () => {
      window.clearTimeout(safety);
      window.removeEventListener('touchend', release);
      window.removeEventListener('touchcancel', release);
      window.removeEventListener('pointerup', release);
    };
  }, [touching]);

  // Ukur lebar satu kumpulan pautan, kemudian tentukan bilangan salinan
  // supaya separuh trek sentiasa lebih lebar daripada bekas — ini yang
  // menjadikan ulangan tanpa ruang kosong atau lompatan.
  useEffect(() => {
    if (!animate) return;
    const viewport = viewportRef.current;
    const group = groupRef.current;
    if (!viewport || !group) return;

    const measure = () => {
      const groupWidth = group.getBoundingClientRect().width;
      const viewportWidth = viewport.getBoundingClientRect().width;
      if (!groupWidth || !viewportWidth) return;
      const needed = Math.max(2, Math.ceil(viewportWidth / groupWidth) + 1);
      setPairs(needed);
      const halfDistance = groupWidth * needed;
      const seconds = Math.min(MAX_DURATION, Math.max(MIN_DURATION, halfDistance / SPEED_PX_PER_SECOND));
      setDuration(Math.round(seconds * 10) / 10);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(group);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [animate, items.length]);

  const copies = animate ? pairs * 2 : 1;

  const groups = useMemo(() => Array.from({ length: copies }, (_, index) => index), [copies]);
  const pattern = animate ? `nav-motion-${pairs}` : undefined;

  return (
    <div
      className={cx('nav-ticker', marquee && 'is-marquee', mobileMotion && 'nav-ticker-mobile', touching && 'is-paused')}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setTouching(false); }}
      onPointerDown={(event) => { if (event.pointerType !== 'mouse') setTouching(true); }}
      onPointerUp={() => setTouching(false)}
      onPointerCancel={() => setTouching(false)}
      ref={viewportRef}
      style={animate ? { ['--ticker-duration' as string]: `${duration}s` } : undefined}
      data-pattern={pattern}
    >
      <div className="nav-ticker-track">
        {groups.map((index) => {
          const isClone = index > 0;
          return (
            <ul
              key={index}
              ref={index === 0 ? groupRef : undefined}
              className="nav-ticker-group"
              aria-hidden={isClone || undefined}
            >
              {items.map((item) => {
                const active = item.href === '/' ? pathname === '/' : pathname === item.href;
                return (
                  <li key={`${index}-${item.href}`}>
                    <Link
                      href={item.href}
                      className={cx(active && 'active', item.strong && 'nav-ticker-strong')}
                      tabIndex={isClone ? -1 : undefined}
                      aria-current={active && !isClone ? 'page' : undefined}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          );
        })}
      </div>
    </div>
  );
}
