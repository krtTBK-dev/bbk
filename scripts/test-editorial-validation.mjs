import assert from 'node:assert/strict';
import test from 'node:test';
import { validateArticleWrite, validateEditorialArticle, validateSiteContentWrite } from '../lib/editorial/validation.ts';
import { toEditorialArticlePayload, toEditorialArticleRpcPayload } from '../lib/editorial/article-projection.ts';

const article = {
  id: 'article_test_01', slug: 'berita-ujian', title: 'Berita Ujian', summary: 'Ringkasan',
  body: 'Kandungan yang telah disemak.', category: 'berita-komuniti', bureauId: undefined,
  reporterId: 'chief-editor', reporterName: 'Ketua Editor', heroImage: '/images/ujian.jpg',
  imageCredit: '', additionalImages: ['https://cdn.example.test/ujian.jpg'], coverageDate: '2026-12-05',
  createdAt: '2026-12-05T09:00:00.000Z', updatedAt: '2026-12-05T09:00:00.000Z',
  status: 'draft', sources: 'Nota dalaman', editorPick: false, lead: false,
  specialReport: false, photoStory: false, sponsored: false,
};
const review = {
  id: 'review_test_01', articleId: article.id, editorName: 'Ketua Editor', action: 'edited',
  note: 'Draf ujian disimpan.', createdAt: '2026-12-05T09:00:00.000Z',
};
const siteContent = {
  settings: {
    editorName: '', organizationVerified: false, facebookUrl: 'https://example.test/fb',
    instagramUrl: '', whatsappUrl: '', contactEmail: 'editor@example.test',
  },
  announcements: [{ id: 'notice_test_1', text: 'Notis ujian', active: true, priority: 'important', createdAt: '2026-12-05T09:00:00.000Z' }],
};

test('accepts the editorial article shape submitted by the real admin workflow', () => {
  assert.equal(validateEditorialArticle(article), true);
  assert.equal(validateArticleWrite(article, review), null);
  assert.equal(validateEditorialArticle({ ...article, reporterId: '' }), true);
});

test('normalizes SQL NULL published_at before strict article validation', () => {
  const projectedDraft = toEditorialArticlePayload({
    id: article.id,
    slug: article.slug,
    status: 'draft',
    published_at: null,
    payload: { ...article, publishedAt: '2026-12-05T09:00:00.000Z' },
  });
  const projectedPublished = toEditorialArticlePayload({
    id: article.id,
    slug: article.slug,
    status: 'published',
    published_at: '2026-12-05T10:00:00.000Z',
    payload: { ...article, publishedAt: null },
  });
  const submittedReview = {
    ...review,
    action: 'submitted',
    note: 'Artikel dihantar untuk semakan editorial.',
  };
  assert.equal(Object.hasOwn(projectedDraft, 'publishedAt'), false);
  assert.equal(projectedPublished.publishedAt, '2026-12-05T10:00:00.000Z');
  assert.equal(validateEditorialArticle(projectedDraft), true);
  assert.equal(validateArticleWrite({ ...projectedDraft, status: 'pending_review' }, submittedReview), null);
});

test('normalizes the SQL RPC write response before returning a draft to the editor', () => {
  const rpcDraft = toEditorialArticleRpcPayload({ ...article, publishedAt: null });
  const rpcPublished = toEditorialArticleRpcPayload({ ...article, status: 'published', publishedAt: '2026-12-05T10:00:00.000Z' });
  const submittedReview = {
    ...review,
    action: 'submitted',
    note: 'Artikel dihantar untuk semakan editorial.',
  };
  assert.equal(Object.hasOwn(rpcDraft, 'publishedAt'), false);
  assert.equal(rpcPublished.publishedAt, '2026-12-05T10:00:00.000Z');
  assert.equal(validateArticleWrite({ ...rpcDraft, status: 'pending_review' }, submittedReview), null);
  assert.throws(() => toEditorialArticleRpcPayload(null), /non-object payload/);
});

test('rejects malformed values that would crash public rendering', () => {
  assert.notEqual(validateArticleWrite({ ...article, body: { text: 'not a string' } }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, summary: ['not', 'text'] }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, additionalImages: 'not-an-array' }, review), null);
});

test('accepts up to ten additional gallery images and rejects an eleventh', () => {
  const gallery = Array.from({ length: 10 }, (_, index) => `https://cdn.example.test/gallery-${index + 1}.jpg`);
  assert.equal(validateEditorialArticle({ ...article, additionalImages: gallery }), true);
  assert.notEqual(validateArticleWrite({ ...article, additionalImages: [...gallery, 'https://cdn.example.test/gallery-11.jpg'] }, review), null);
});

test('rejects unsafe image schemes and malformed workflow state', () => {
  assert.notEqual(validateArticleWrite({ ...article, heroImage: 'javascript:alert(1)' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, additionalImages: ['data:image/png;base64,abc'] }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, status: 'unknown' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, coverageDate: '2026/12/05' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, coverageDate: '2026-02-30' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, videoUrl: 'javascript:alert(1)' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, recordDate: '2026-02-30' }, review), null);
  assert.notEqual(validateArticleWrite({ ...article, recordMeta: { jenis: ['not', 'text'] } }, review), null);
  assert.notEqual(validateArticleWrite(article, { ...review, createdAt: 'not-a-date' }), null);
});

test('requires a valid review linked to the article in the same atomic write', () => {
  assert.notEqual(validateArticleWrite(article, { ...review, articleId: 'some-other-article' }), null);
  assert.notEqual(validateArticleWrite(article, { ...review, note: '  ' }), null);
  assert.notEqual(validateArticleWrite(article, { ...review, action: 'role_changed' }), null);
});

test('validates the full site-content RPC payload before any database write', () => {
  assert.equal(validateSiteContentWrite(siteContent), null);
  assert.notEqual(validateSiteContentWrite({ ...siteContent, settings: { ...siteContent.settings, facebookUrl: 'javascript:alert(1)' } }), null);
  assert.notEqual(validateSiteContentWrite({ ...siteContent, settings: { ...siteContent.settings, unexpected: true } }), null);
  assert.notEqual(validateSiteContentWrite({ ...siteContent, announcements: [{ ...siteContent.announcements[0], priority: 'critical' }] }), null);
  assert.notEqual(validateSiteContentWrite({ ...siteContent, announcements: [siteContent.announcements[0], siteContent.announcements[0]] }), null);
});
