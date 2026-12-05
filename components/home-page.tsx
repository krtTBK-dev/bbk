'use client';

import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, Camera, ChevronRight, MapPin, MessageSquareText, Store } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { categories } from '@/lib/data';
import { useHomepageLayout } from '@/lib/use-homepage-layout';
import { META_BY_ID, type HomepageSectionId } from '@/lib/homepage-layout';
import { formatDate, getCategoryName } from '@/lib/utils';
import { ArticleByline, CategoryLabel, CompactHeadline, DemoTag, LeadStory, NewsListItem, ParentDemoLabel, RecordKindTag, SecondaryStory, StandardStory } from './news-card';
import { MonthWidget } from './calendar/month-widget';

function SectionHeading({ eyebrow, title, link, inverse = false }: { eyebrow?: string; title: string; link?: string; inverse?: boolean }) {
  return (
    <div className={`section-heading ${inverse ? 'inverse' : ''}`}>
      <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>
      {link && <Link href={link}>Lihat semua <ArrowRight size={16} /></Link>}
    </div>
  );
}

/**
 * SUSUNAN EDITORIAL MUKA HADAPAN
 * -------------------------------
 * Sebelum ini setiap slot cuma mengambil `publishedArticles.slice(...)`.
 * Akibatnya susunan ditentukan oleh tarikh penerbitan sahaja: dua artikel
 * demo generik (futsal, perniagaan) menduduki slot "Tumpuan Editor" dan
 * "Berita Terkini", manakala artikel tempatan Bukit Kepayang yang lebih kuat
 * (laluan pendakian, Masjid Al-Ikhlas) tertolak ke bawah.
 *
 * Perbaikan: setiap slot mengutamakan artikel yang benar-benar berkaitan
 * Bukit Kepayang (`contentLabel` diisi = kandungan tempatan berasaskan sumber),
 * kemudian barulah artikel demo generik. Tiada artikel ditambah atau dibuang —
 * hanya keutamaan slot diubah.
 */
export function HomePage() {
  const { publishedArticles, analytics, hydrated } = useNewsroom();
  /* Susun atur yang DITERBITKAN oleh Homepage Visual Manager (draff tidak dibaca di sini). */
  const layout = useHomepageLayout();
  const lead = publishedArticles.find((article) => article.lead) ?? publishedArticles[0];
  /** Artikel yang benar-benar berkaitan Bukit Kepayang. */
  const localArticles = publishedArticles.filter((article) => Boolean(article.contentLabel));
  const localIds = new Set(localArticles.map((article) => article.id));
  const others = publishedArticles.filter((article) => !localIds.has(article.id) && article.id !== lead?.id);
  const remaining = publishedArticles.filter((article) => article.id !== lead?.id);
  /**
   * Slot editorial: utamakan artikel tempatan, kemudian demo generik sebagai
   * pelengkap supaya susun atur akhbar tidak berlubang.
   *
   * Keutamaan baharu: LAPORAN RASMI KRT (label `rekod-terdahulu`) diberi
   * keutamaan tertinggi supaya berita komuniti sebenar muncul di hadapan,
   * manakala rencana kajian sumber awam menjadi bahan sokongan.
   */
  const isRecord = (article: { contentLabel?: string }) => article.contentLabel === 'rekod-terdahulu';
  /**
   * Tarikh editorial artikel = tarikh kejadian sebenar (`recordDate`) bagi
   * laporan KRT, dan tarikh terbit bagi rencana biasa. Initiatif ini penting
   * kerana semua artikel disusun pada hari yang sama (4 Disember 2026) —
   * menyusun ikut `publishedAt` sahaja akan merosakkan urutan kronologi.
   */
  const editorialDate = (article: { recordDate?: string; publishedAt?: string }) =>
    (article.recordDate ?? article.publishedAt ?? '').slice(0, 10);
  const byNewest = (a: { recordDate?: string; publishedAt?: string }, b: { recordDate?: string; publishedAt?: string }) =>
    editorialDate(b).localeCompare(editorialDate(a));

  const editorialPool = [...remaining].sort((a, b) => {
    const score = (article: { contentLabel?: string }) =>
      isRecord(article) ? 2 : article.contentLabel ? 1 : 0;
    const diff = score(b) - score(a);
    /** Dalam kumpulan yang sama, yang paling baharu didahulukan. */
    return diff !== 0 ? diff : byNewest(a, b);
  });
  /**
   * Tumpuan Editor — rekod rasmi KRT diutamakan, dan antara rekod itu yang
   * paling BAHARU didahulukan. Ini menjadikan berita terkini komuniti
   * (contoh: pertandingan bowling 23 Disember 2026) sebagai tumpuan editor,
   * manakala rekod lama dan rencana kajian menjadi sokongan.
   */
  /**
   * Urutan keutamaan editor pada muka hadapan.
   * Ditanda secara eksplisit supaya susunan Tumpuan Editor mengikut keputusan
   * editor, bukan tarikh rekod. Artikel dalam senarai ini muncul dahulu dalam
   * susunan yang diberikan.
   */
  const EDITOR_PRIORITY = [
    'krt-madani-sikamat-2026',
    'krt-hari-kanak-2026',
    'krt-mesyuarat-1-2026',
  ];
  const priorityOf = (article: { id: string }) => {
    const index = EDITOR_PRIORITY.indexOf(article.id);
    return index === -1 ? EDITOR_PRIORITY.length : index;
  };

  /**
   * TUMPUAN EDITOR = pilihan editor SAHAJA (`editorPick`), disusun mengikut
   * tarikh kejadian terkini. Artikel yang sudah menjadi Laporan Utama tidak
   * diulang di sini.
   */
  const picksDipilih = [...localArticles, ...others]
    .filter((article) => article.editorPick && article.id !== lead?.id)
    .sort((a, b) => {
      const pa = priorityOf(a);
      const pb = priorityOf(b);
      if (pa !== pb) return pa - pb;
      return byNewest(a, b);
    })
    .slice(0, 3);
  /**
   * Ahli Tumpuan Editor ditentukan oleh pilihan editor (senarai keutamaan di
   * atas), tetapi URUTAN paparannya mengikut tarikh kejadian terkini — berita
   * paling baharu di atas. Ini memenuhi arahan editor: kolum ini mesti berisi
   * pilihan editor DAN disusun ikut tarikh terkini.
   */
  const picks = [...picksDipilih].sort(byNewest);

  /**
   * "Lagi Berita Hari Ini" mesti TIDAK mengulang artikel yang sudah menduduki
   * Tumpuan Editor atau Laporan Utama. Tanpa penapis ini, satu artikel boleh
   * muncul dua kali pada skrin yang sama.
   */
  const usedIds = new Set<string>([
    ...(lead ? [lead.id] : []),
    ...picks.map((article) => article.id),
  ]);
  /**
   * Takungan tunggal untuk SEMUA kolum lain. Setiap artikel hanya boleh
   * diambil sekali — sama ada untuk Laporan Khas, Lagi Berita Hari Ini,
   * Ringkasan atau Berita Terkini. Ini menghalang satu berita muncul dua kali
   * pada muka hadapan.
   */
  const freshPool = editorialPool.filter((article) => !usedIds.has(article.id));
  const takeFresh = (count: number) => {
    const taken = freshPool.filter((article) => !usedIds.has(article.id)).slice(0, count);
    taken.forEach((article) => usedIds.add(article.id));
    return taken;
  };

  /**
   * Kolum TUMPUAN EDITOR = pilihan editor sebenar sahaja (`editorPick`),
   * disusun ikut tarikh kejadian terkini (dengan keutamaan editor yang
   * ditanda eksplisit di atas). Kolum ini TIDAK diisi artikel lain semata-mata
   * untuk memenuhi ruang — jika editor hanya memilih dua berita, dua sahaja
   * yang dipaparkan.
   */
  const tumpuan = picks.slice(0, 3);
  /**
   * Laporan Khas: rekod `specialReport` terbaharu yang belum dipaparkan di
   * kolum atas. Jika tiada, kolum ini tidak dipaparkan (tidak diisi paksa).
   */
  const specialCandidate = freshPool.find((article) => article.specialReport);
  const special = specialCandidate ?? null;
  if (special) usedIds.add(special.id);

  /**
   * Pengambilan slot dibuat SELEPAS Laporan Khas dipilih, supaya tiada artikel
   * yang sama diambil dua kali. Semua senarai di bawah disusun ikut tarikh
   * kejadian terkini (lihat `editorialPool`).
   */
  const headlines = takeFresh(3);   // Lagi Berita Hari Ini
  const briefs = takeFresh(3);      // Ringkasan (kolum kanan)
  const latest = takeFresh(6).sort(byNewest);   // Berita Terkini — ikut tarikh kejadian

  /**
   * "Berita Pilihan Editor" di tengah muka hadapan TIDAK boleh mengulang
   * artikel yang sudah dipaparkan di Laporan Utama, Tumpuan Editor atau
   * Laporan Khas. Ia memaparkan pilihan editor lain yang masih belum
   * diberi ruang di kolum atas.
   */
  const editorHighlights = [...localArticles, ...others]
    .filter((article) => article.editorPick && !usedIds.has(article.id))
    .sort(byNewest)
    .slice(0, 3);
  editorHighlights.forEach((article) => usedIds.add(article.id));

  const photoStories = [...publishedArticles]
    .sort((a, b) => (b.contentLabel ? 1 : 0) - (a.contentLabel ? 1 : 0))
    .filter((article) => article.photoStory || article.additionalImages.length > 0)
    .slice(0, 5);

  const viewCounts = analytics.filter((event) => event.type === 'view' && event.articleId).reduce<Record<string, number>>((counts, event) => {
    counts[event.articleId!] = (counts[event.articleId!] ?? 0) + 1;
    return counts;
  }, {});
  const popular = Object.entries(viewCounts).sort((a, b) => b[1] - a[1]).map(([id]) => publishedArticles.find((article) => article.id === id)).filter(Boolean).slice(0, 5);

  if (!hydrated) return <div className="page-loading"><span /><p>Menyediakan muka akhbar…</p></div>;
  if (!lead) return <main className="container empty-publication"><span className="eyebrow">MUKA AKHBAR</span><h1>Edisi pertama sedang disediakan.</h1><p>Belum ada artikel yang diterbitkan. Editor boleh mengurus laporan melalui newsroom.</p><Link className="button button-primary" href="/admin">Buka newsroom</Link></main>;

  /* ---- Susun atur yang diterbitkan (Homepage Visual Manager) ---- */
  const S = layout.shows;

  /**
   * Pilihan editor: jika editor menetapkan senarai artikel sendiri melalui
   * Homepage Visual Manager, senarai itulah yang digunakan (mengikut susunan
   * pilihannya). Jika kosong, portal kembali memilih artikel bertanda
   * `editorPick` secara automatik seperti sebelum ini.
   */
  const manualPicks = (layout.get('pilihan-editor')?.picks ?? [])
    .map((slug) => publishedArticles.find((article) => article.slug === slug))
    .filter((article): article is NonNullable<typeof article> => Boolean(article));

  /* ---- Bilangan artikel mengikut tetapan editor ---- */
  const batas = (id: HomepageSectionId, fallback: number) => layout.limitOf(id, fallback);
  const pickCount = batas('pilihan-editor', 3);
  const highlightCount = manualPicks.length > 0 ? manualPicks.length : pickCount;
  const headlinesCount = batas('lagi-berita', 3);
  const briefsCount = batas('ringkasan', 3);
  const latestCount = batas('berita-terkini', 6);
  const galleryCount = batas('galeri', 5);
  const popularCount = batas('paling-dibaca', 5);

  const tumpuanShown = tumpuan.slice(0, batas('tumpuan-editor', 3));
  const headlinesShown = headlines.slice(0, headlinesCount);
  const briefsShown = briefs.slice(0, briefsCount);
  const latestShown = latest.slice(0, latestCount);
  const photoShown = photoStories.slice(0, galleryCount);
  const popularShown = popular.slice(0, popularCount);

  /* ---- Susunan biro mengikut susunan yang diterbitkan ---- */
  const BIRO_SLUG: Record<string, string> = {
    'biro-berita-komuniti': 'berita-komuniti',
    'biro-pendidikan': 'pendidikan',
    'biro-ekonomi': 'ekonomi',
    'biro-kesihatan': 'kesihatan-alam-sekitar',
    'biro-sukan': 'sukan-rekreasi',
    'biro-kebudayaan': 'kebudayaan-sosial',
    'biro-agama': 'agama',
    'biro-pembangunan': 'pembangunan',
  };
  const biroOrder = layout.order('biro').filter((id) => layout.shows(id));

  /* ---- Blok boleh susun dalam aliran utama ---- */
  const flowBlocks: Record<string, ReactNode> = {
    'pilihan-editor': editorHighlights.length > 0 && S('pilihan-editor') ? (
      <section className="editor-picks-section" key="pilihan-editor">
        <div className="container">
          <SectionHeading
            eyebrow={layout.subtitleOf('pilihan-editor', 'Dipilih untuk anda')}
            title={layout.titleOf('pilihan-editor', 'Berita Pilihan Editor')}
            link="/carian?pilihan=editor"
          />
          <div className="editor-picks-grid">
            {(manualPicks.length > 0 ? manualPicks : editorHighlights).slice(0, highlightCount).map((article, index) => (
              <StandardStory key={article.id} article={article} feature={index === 0} />
            ))}
          </div>
        </div>
      </section>
    ) : null,

    'laporan-khas': special && S('laporan-khas') ? (
      <section className="container special-report-section" key="laporan-khas">
        <div className="special-report-label"><span>LAPORAN</span><strong>KHAS</strong><i /></div>
        <article className="special-report">
          {layout.get('laporan-khas')?.showImage !== false && <img src={special.heroImage} alt="" />}
          <div className="special-overlay" />
          <div className="special-content">
            <div className="label-row"><CategoryLabel slug={special.category} inverse />{special.demo && <DemoTag />}</div>
            {special.demo && <div className="special-demo-row"><ParentDemoLabel compact /></div>}
            <h2><Link href={`/berita/${special.slug}`}>{special.title}</Link></h2>
            {layout.get('laporan-khas')?.showSummary !== false && <p>{special.summary}</p>}
            <ArticleByline article={special} inverse />
            <Link href={`/berita/${special.slug}`} className="button button-gold">Baca liputan mendalam <ArrowRight size={16} /></Link>
          </div>
          <div className="special-side-note"><span>PERSPEKTIF</span><p>Merakam memori, membaca perubahan dan memahami ruang yang kita kongsi.</p></div>
        </article>
      </section>
    ) : null,

    'berita-terkini': S('berita-terkini') ? (
      <section className="container latest-layout" key="berita-terkini">
        <div className="latest-main">
          <SectionHeading
            eyebrow={layout.subtitleOf('berita-terkini', 'Dikemas kini')}
            title={layout.titleOf('berita-terkini', 'Berita Terkini')}
            link="/arkib"
          />
          <div className="latest-news-list">{latestShown.map((article, index) => <NewsListItem key={article.id} article={article} index={index} />)}</div>
          <Link href="/arkib" className="archive-link">Lihat arkib semua berita <ArrowRight size={17} /></Link>
        </div>
        <aside className="front-sidebar">
          {/* Panel bar sisi disusun mengikut susunan yang diterbitkan. */}
          {layout.order('sisi').map((id) => {
            if (!S(id)) return null;
            if (id === 'paling-dibaca') {
              return (
                <section className="popular-box" key={id}>
                  <div className="sidebar-heading"><BarChart3 size={18} /><h3>{layout.titleOf('paling-dibaca', 'Paling Banyak Dibaca')}</h3></div>
                  {popularShown.length > 0 ? popularShown.map((article, index) => article && (
                    <div className="popular-item" key={article.id}>
                      <span>{index + 1}</span>
                      <div>
                        <Link href={`/berita/${article.slug}`}>{article.title}</Link>
                      </div>
                    </div>
                  )) : (
                    <div className="analytics-empty"><BarChart3 size={26} /><p>Belum ada data bacaan.</p><span>Kedudukan akan dipaparkan hanya selepas paparan artikel direkodkan pada peranti ini. Tiada angka rekaan.</span></div>
                  )}
                </section>
              );
            }
            if (id === 'suara-penduduk') {
              return (
                <section className="resident-voice-box" key={id}>
                  <MessageSquareText size={26} />
                  <span className="eyebrow">{layout.subtitleOf('suara-penduduk', 'Suara penduduk')}</span>
                  <h3>{layout.titleOf('suara-penduduk', 'Apa yang perlu kami ketahui?')}</h3>
                  <p>Kongsi isu kejiranan, cadangan liputan atau pembetulan fakta untuk semakan editor.</p>
                  <Link href="/hubungi-editor">Hantar kepada editor <ArrowRight size={16} /></Link>
                </section>
              );
            }
            return (
              <section className="kedai-teaser" key={id}>
                <div className="kedai-icon"><Store size={23} /></div>
                <span className="eyebrow">{layout.subtitleOf('dunia-perniagaan', 'Ekonomi komuniti · e-dagang')}</span>
                <h3>{layout.titleOf('dunia-perniagaan', 'Dunia Perniagaan & Digital')}</h3>
                <p>Direktori perniagaan tempatan dan saluran e-dagang yang disahkan—tanpa iklan rekaan atau penyenaraian berbayar tersembunyi.</p>
                <Link href="/dunia-perniagaan-digital">Terokai direktori <ArrowRight size={15} /></Link>
              </section>
            );
          })}
        </aside>
      </section>
    ) : null,

    'biro-group': S('biro-group') && biroOrder.length > 0 ? (
      <section className="category-coverage-section" key="biro-group">
        <div className="container">
          <SectionHeading
            eyebrow={layout.subtitleOf('biro-group', 'Lapan biro · satu komuniti')}
            title={layout.titleOf('biro-group', 'Liputan Mengikut Bidang')}
            link="/tentang-kami#biro"
          />
          <div className="category-coverage-grid">
            {biroOrder.map((id) => {
              const slug = BIRO_SLUG[id];
              if (!slug) return null;
              const articles = publishedArticles.filter((article) => article.category === slug);
              const first = articles[0];
              if (!first) return null;
              const blokLimit = layout.limitOf(id, 2);
              return (
                <section className="category-block" key={id}>
                  <div className="category-block-head"><h3>{layout.titleOf(id, getCategoryName(slug))}</h3><Link href={`/kategori/${slug}`} aria-label={`Lihat ${getCategoryName(slug)}`}><ChevronRight size={18} /></Link></div>
                  <Link href={`/berita/${first.slug}`} className="category-block-image"><img src={first.heroImage} alt="" /></Link>
                  <div className="label-row"><CategoryLabel slug={first.category} />{first.demo && <DemoTag />}</div>
                  {first.demo && <div className="demo-label-row"><ParentDemoLabel compact /></div>}
                  {!first.demo && first.recordKind && <div className="demo-label-row record-label-row"><RecordKindTag kind={first.recordKind} /></div>}
                  <h4><Link href={`/berita/${first.slug}`}>{first.title}</Link></h4>
                  <p>{first.summary}</p>
                  {articles.slice(1, 1 + blokLimit).map((article) => <CompactHeadline key={article.id} article={article} />)}
                </section>
              );
            })}
          </div>
        </div>
      </section>
    ) : null,

    galeri: S('galeri') ? (
      <section className="container photo-section" key="galeri">
        <SectionHeading
          eyebrow={layout.subtitleOf('galeri', 'Melalui lensa')}
          title={layout.titleOf('galeri', 'Galeri Kehidupan Komuniti')}
          link="/galeri"
        />
        <div className="editorial-photo-grid">
          {photoShown.map((article, index) => (
            <Link href={`/berita/${article.slug}`} key={article.id} className={`editorial-photo photo-${index + 1}`}>
              <img src={article.heroImage} alt="" />
              <div className="photo-shade" />
              <div className="photo-caption"><span><Camera size={14} /> {index === 0 ? 'CERITA FOTO' : 'GALERI'}</span><h3>{article.title}</h3><small>{article.imageCredit}</small></div>
            </Link>
          ))}
          {photoShown.length === 0 && <div className="empty-gallery"><Camera size={32} /><p>Galeri akan muncul selepas cerita foto diterbitkan.</p></div>}
        </div>
      </section>
    ) : null,

    'seruan-komuniti': S('seruan-komuniti') ? (
      <section className="community-callout" key="seruan-komuniti">
        <div className="container community-callout-inner">
          <div className="callout-location"><MapPin size={28} /><span>BUKIT KEPAYANG</span></div>
          <div>
            <span className="eyebrow">{layout.subtitleOf('seruan-komuniti', 'Berita bermula daripada anda')}</span>
            <h2>{layout.titleOf('seruan-komuniti', 'Ada cerita di sebalik setiap pintu.')}</h2>
            <p>Cadangkan liputan tentang kejayaan penduduk, isu taman, aktiviti surau, sukan komuniti atau apa sahaja yang berlaku di Bukit Kepayang.</p>
            <Link href="/hubungi-editor" className="button button-outline-light">Cadangkan liputan <ArrowRight size={17} /></Link>
          </div>
        </div>
      </section>
    ) : null,
  };

  return (
    <main>
      {S('utama') || S('lagi-berita') || S('tumpuan-editor') || S('ringkasan') ? (
        <section className="container front-page">
          <div className="edition-line"><span>MUKA HADAPAN</span><i /><span>{formatDate(new Date().toISOString())}</span><i /><span>Laporan komuniti pilihan editor</span></div>
          <div className="front-grid">
            <div className="front-lead-column">
              {S('utama') && <LeadStory article={lead} />}
              {S('lagi-berita') && (
                <div className="front-more">
                  <div className="column-label"><span>{layout.titleOf('lagi-berita', 'Lagi Berita Hari Ini').toUpperCase()}</span><i /></div>
                  <div className="front-more-grid">{headlinesShown.map((article) => <CompactHeadline key={article.id} article={article} />)}</div>
                </div>
              )}
              {/*
                Pusingan 46 — arahan editor: "letak box kalendar selepas box
                Lagi Berita Hari Ini". Widget diletakkan tepat selepas blok
                itu di dalam lajur yang sama, bukan dalam bar sisi.
              */}
              <div className="front-calendar-slot">
                <MonthWidget />
              </div>
            </div>
            <aside className="front-secondary">
              {S('tumpuan-editor') && (
                <>
                  <div className="column-label"><span>{layout.titleOf('tumpuan-editor', 'Tumpuan Editor').toUpperCase()}</span><i /></div>
                  {tumpuanShown.map((article) => <SecondaryStory key={article.id} article={article} />)}
                </>
              )}
              {S('ringkasan') && briefsShown.length > 0 && (
                <div className="front-headlines">
                  <div className="column-label"><span>{layout.titleOf('ringkasan', 'Ringkasan').toUpperCase()}</span><i /></div>
                  {briefsShown.map((article) => <CompactHeadline key={article.id} article={article} />)}
                </div>
              )}
            </aside>
          </div>
        </section>
      ) : null}

      {/* Aliran utama — susunan mengikut draf yang DITERBITKAN oleh editor. */}
      {layout.order('utama').map((id) => <Fragment key={id}>{flowBlocks[id] ?? null}</Fragment>)}
    </main>
  );
}
