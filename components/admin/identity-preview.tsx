'use client';

import { identityStyle } from '@/lib/use-site-identity';
import type { IdentityConfig } from '@/lib/site-identity';

/**
 * IdentityPreview
 * ---------------
 * Memaparkan komposisi masthead SEBENAR (logo + tulisan + slogan + banner)
 * menggunakan konfigurasi draf. Struktur, kelas dan pembolehubah CSS sama
 * dengan header pembaca — jadi apa yang dilihat editor di sini ialah apa
 * yang akan dilihat pembaca selepas diterbitkan.
 *
 * Top bar hijau dan navigasi bergerak SENGAJA tidak dimasukkan: modul ini
 * tidak dibenarkan mengubahnya, jadi memaparkannya di sini hanya mengelirukan.
 */
export function IdentityPreview({ config }: { config: IdentityConfig }) {
  const style = identityStyle(config);
  return (
    <div className="idm-preview-frame">
      <div className="idm-preview-label"><span>Masthead</span><em>pratonton draf</em></div>
      <div className="idm-preview-stage">
        <header className="masthead idm-masthead-live" style={style}>
          {config.banner.visible && (
            <div
              className="masthead-art"
              aria-hidden="true"
              style={{
                backgroundImage: `url('${config.banner.src}')`,
                backgroundPosition: `${config.banner.focusX}% ${config.banner.focusY}%`,
                width: `${config.banner.widthDesktop}%`,
                opacity: config.banner.opacity / 100,
              }}
            />
          )}
          <div className="container masthead-inner">
            <div className="masthead-side masthead-side-left" />
            <div className="masthead-brand">
              {config.logo.visible && (
                <img
                  className="masthead-logo"
                  src={config.logo.src}
                  alt="Pratonton logo BBK"
                  style={{ height: `${config.logo.heightDesktop}px` }}
                  decoding="async"
                />
              )}
              {config.logo.visible && <span className="masthead-divider" aria-hidden="true" />}
              <span className="wordmark" style={{ alignItems: config.masthead.align === 'center' ? 'center' : 'flex-start' }}>
                <span className="wordmark-title idm-wordmark-live">BERITA BUKIT KEPAYANG</span>
                {config.slogan.visible && (
                  <span className="wordmark-slogan">
                    <i aria-hidden="true" />
                    <em className="idm-slogan-live">Berita Kita. Cerita Kita. Komuniti Kita.</em>
                    <i aria-hidden="true" />
                  </span>
                )}
              </span>
            </div>
            <div className="masthead-side masthead-side-right" />
          </div>
        </header>
      </div>
      <div className="idm-preview-note">
        Top bar hijau dan navigasi kategori bergerak tidak dimasukkan dalam pratonton kerana modul ini tidak
        dibenarkan mengubahnya.
      </div>
    </div>
  );
}
