'use client';

import { useState } from 'react';
import { Check, Link as LinkIcon, MessageCircle } from 'lucide-react';
import type { Article } from '@/lib/types';
import { useNewsroom } from '@/context/newsroom';
import { PARENT_DEMO_LABEL } from './news-card';
import { cx } from '@/lib/utils';

export function ShareButtons({ article, compact = false }: { article: Article; compact?: boolean }) {
  const { trackEvent } = useNewsroom();
  const [copied, setCopied] = useState(false);

  function articleUrl() {
    return window.location.href;
  }

  /** Teks yang disalin mesti membawa label induk supaya konteks tidak hilang. */
  function shareText() {
    return article.demo ? `[${PARENT_DEMO_LABEL}]\n${article.title}\n\n${articleUrl()}` : `${article.title}\n\n${articleUrl()}`;
  }

  function share(platform: 'whatsapp' | 'facebook') {
    const url = articleUrl();
    const target = platform === 'whatsapp'
      ? `https://wa.me/?text=${encodeURIComponent(`${article.demo ? `[${PARENT_DEMO_LABEL}]\n` : ''}${article.title}\n\n${url}`)}`
      : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    trackEvent({ type: 'share', articleId: article.id, platform });
    window.open(target, '_blank', 'noopener,noreferrer');
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareText());
    } catch {
      const input = document.createElement('textarea');
      input.value = articleUrl();
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    trackEvent({ type: 'share', articleId: article.id, platform: 'copy_link' });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div className={cx('share-buttons', compact && 'compact')} aria-label="Kongsi artikel">
      {!compact && <span className="share-title">Kongsi laporan</span>}
      <button onClick={() => share('whatsapp')} className="share-button whatsapp" aria-label="Kongsi ke WhatsApp"><MessageCircle size={18} /><span>WhatsApp</span></button>
      <button onClick={() => share('facebook')} className="share-button facebook" aria-label="Kongsi ke Facebook"><span className="share-facebook-glyph" aria-hidden="true">f</span><span>Facebook</span></button>
      <button onClick={copyLink} className="share-button copy" aria-label="Salin pautan artikel">{copied ? <Check size={18} /> : <LinkIcon size={18} />}<span>{copied ? 'Disalin' : 'Salin pautan'}</span></button>
      <span className="sr-only" aria-live="polite">{copied ? 'Pautan artikel telah disalin.' : ''}</span>
    </div>
  );
}
