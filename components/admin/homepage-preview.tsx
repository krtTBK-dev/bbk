'use client';

import { Eye, EyeOff, LayoutTemplate, MoveVertical, Trash2 } from 'lucide-react';
import { cx } from '@/lib/utils';
import { META_BY_ID, type HomepageSectionConfig } from '@/lib/homepage-layout';

/**
 * HomepagePreview
 * ---------------
 * Pratonton ringkas struktur muka hadapan daripada DRAF.
 *
 * Ia sengaja bukan render penuh homepage (supaya editor tidak keliru antara
 * pratonton dan laman sebenar). Ia menunjukkan blok yang akan muncul, dalam
 * susunan sebenar, bersama status setiap satu. Ini cukup untuk mengesahkan
 * susunan dan seksyen yang tersembunyi/dibuang sebelum menerbitkan.
 */
export function HomepagePreview({ sections }: { sections: HomepageSectionConfig[] }) {
  const grid = sections.filter((section) => META_BY_ID[section.id]?.zone === 'grid');
  const flow = sections.filter((section) => META_BY_ID[section.id]?.zone === 'utama');
  const biro = sections.filter((section) => META_BY_ID[section.id]?.zone === 'biro');
  const side = sections.filter((section) => META_BY_ID[section.id]?.zone === 'sisi');

  const shown = (section: HomepageSectionConfig) => !section.removed && section.visible;

  function Block({ section, compact = false }: { section: HomepageSectionConfig; compact?: boolean }) {
    const meta = META_BY_ID[section.id];
    const hidden = !shown(section);
    return (
      <div className={cx('hpm-preview-block', compact && 'compact', hidden && 'off', section.removed && 'gone')}>
        <span className="hpm-preview-name">{section.title || meta?.label}</span>
        <span className="hpm-preview-flag">
          {section.removed ? <><Trash2 size={11} /> Dibuang</> : hidden ? <><EyeOff size={11} /> Disembunyi</> : <><Eye size={11} /> Dipaparkan</>}
        </span>
      </div>
    );
  }

  return (
    <div className="hpm-preview">
      <div className="hpm-preview-bar"><LayoutTemplate size={14} /><span>Muka hadapan · /</span><em>draf</em></div>

      <div className="hpm-preview-grid">
        <div className="hpm-preview-col">
          {grid.filter((section) => section.id === 'utama').map((section) => <Block key={section.id} section={section} />)}
          {grid.filter((section) => section.id === 'lagi-berita').map((section) => <Block key={section.id} section={section} compact />)}
        </div>
        <div className="hpm-preview-col side">
          {grid.filter((section) => section.id === 'tumpuan-editor').map((section) => <Block key={section.id} section={section} compact />)}
          {grid.filter((section) => section.id === 'ringkasan').map((section) => <Block key={section.id} section={section} compact />)}
        </div>
      </div>

      {flow.map((section) => (
        <div key={section.id} className="hpm-preview-flow">
          <Block section={section} />
          {section.id === 'biro-group' && biro.length > 0 && (
            <div className="hpm-preview-sub">
              <span className="hpm-preview-subhead"><MoveVertical size={11} /> susunan biro (draf)</span>
              <div className="hpm-preview-biro">
                {biro.map((item) => <Block key={item.id} section={item} compact />)}
              </div>
            </div>
          )}
          {section.id === 'berita-terkini' && side.length > 0 && (
            <div className="hpm-preview-sub">
              <span className="hpm-preview-subhead"><MoveVertical size={11} /> bar sisi (draf)</span>
              <div className="hpm-preview-biro">
                {side.map((item) => <Block key={item.id} section={item} compact />)}
              </div>
            </div>
          )}
        </div>
      ))}

      <p className="hpm-preview-note">
        Ini pratonton struktur sahaja. Perubahan belum sampai kepada pengunjung.
      </p>
    </div>
  );
}
