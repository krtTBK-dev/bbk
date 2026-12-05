'use client';

import { useState } from 'react';
import { AlertTriangle, Building2, ChevronDown, ChevronUp, FileEdit, Inbox, Mail, MessageSquareText, ShieldAlert } from 'lucide-react';
import { useNewsroom } from '@/context/newsroom';
import { cx, formatDate } from '@/lib/utils';

const typeLabels = { contact: 'Hubungi editor', correction: 'Pembetulan', business: 'Direktori', complaint: 'Aduan' };
const typeIcons = { contact: Mail, correction: FileEdit, business: Building2, complaint: ShieldAlert };

export function NewsroomInbox() {
  const { messages, markMessageRead } = useNewsroom();
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState<string>();
  const filtered = messages.filter((message) => filter === 'all' || message.type === filter);

  return (
    <div className="inbox-page">
      <div className="inbox-privacy-warning"><AlertTriangle size={19} /><div><strong>Bukan peti masuk produksi</strong><p>Mesej ini berasal daripada borang demo pada pelayar yang sama. Tiada e-mel atau pelayan menerimanya. Jangan gunakan untuk aduan atau maklumat peribadi sebenar.</p></div></div>
      <div className="inbox-filters">{['all', 'contact', 'correction', 'business', 'complaint'].map((type) => <button key={type} className={cx(filter === type && 'active')} onClick={() => setFilter(type)}>{type === 'all' ? 'Semua mesej' : typeLabels[type as keyof typeof typeLabels]}<span>{type === 'all' ? messages.length : messages.filter((message) => message.type === type).length}</span></button>)}</div>
      <section className="admin-panel inbox-list"><div className="admin-panel-head"><div><h3>Rekod mesej tempatan</h3><p>{filtered.filter((message) => !message.read).length} belum dibaca</p></div></div>{filtered.map((message) => { const Icon = typeIcons[message.type]; return <article className={cx('inbox-message', !message.read && 'unread')} key={message.id}><button className="inbox-message-summary" onClick={() => { setExpanded(expanded === message.id ? undefined : message.id); if (!message.read) markMessageRead(message.id); }}><span className={`inbox-type-icon ${message.type}`}><Icon size={19} /></span><div><span>{typeLabels[message.type]}</span><h3>{message.subject}</h3><p>{message.name} · {message.contact}</p></div><time>{formatDate(message.createdAt, true)}</time>{expanded === message.id ? <ChevronUp size={17} /> : <ChevronDown size={17} />}</button>{expanded === message.id && <div className="inbox-message-detail"><span className="eyebrow">BUTIRAN MESJ DEMO</span><p>{message.message}</p>{message.attachments && message.attachments.length > 0 && <ul className="inbox-attachments">{message.attachments.map((f) => <li key={f.name}>{f.name} <small>{(f.size / 1024).toFixed(0)} KB · metadata sahaja, fail tidak dimuat naik</small></li>)}</ul>}{message.articleSlug && <small>Artikel: {message.articleSlug}</small>}<div><span>ID rekod: {message.id}</span><span>Status: {message.read ? 'Dibaca' : 'Belum dibaca'}</span></div></div>}</article>; })}{!filtered.length && <div className="admin-empty-state"><MessageSquareText size={39} /><h3>Peti mesej kosong.</h3><p>Borang demo pada halaman Hubungi Editor, Pembetulan, Aduan atau Dunia Perniagaan & Digital akan muncul di sini selepas disimpan.</p></div>}</section>
      <div className="inbox-production-requirements"><Inbox size={22} /><div><h3>Sebelum menerima mesej sebenar</h3><p>Sambungkan borang kepada endpoint yang dilindungi, sahkan input, tetapkan kadar had, akses editor melalui Auth/RLS, polisi penyimpanan dan proses pemadaman. Data aduan tidak boleh dibaca secara awam.</p></div></div>
    </div>
  );
}
