// Writes src/ParawNews.Admin.Api/Development/sample-data.json: the panel's demo newsroom as database records, so the
// panel shows the same sample stories with the real API as with its mock. Development only. Run again after changing the seed:
//   node backend/tools/export-sample-data.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildSeed } from '../../admin/src/js/api/seed.js';

const content = Object.fromEntries(['stories', 'sections', 'places', 'authors', 'breaking']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../../parawnews/src/content/${name}.json`, import.meta.url), 'utf8'))]));
// The API moves every date by the time between this moment and its own start, so deadlines are always near.
const exportedAt = '2026-12-12T12:00:00.000Z';
const seed = buildSeed(content, new Date(exportedAt));

/** The same sample id always becomes the same uuid. */
const id = (text) => (text ? createHash('sha256').update(`parawnews-sample:${text}`).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-8$3-8$4-$5') : undefined);
const words = (text) => ({ fa: text?.fa ?? '', en: text?.en ?? '', de: text?.de ?? '' });
const comment = (c) => (c ? { byId: id(c.by), at: c.at, text: c.text } : {});

const users = seed.users.map((u) => ({
  id: id(u.id), displayName: words(u.displayName), email: u.email, roleId: u.roleId, status: u.status, reviewLanguages: u.reviewLanguages,
  createdAt: u.createdAt, firstSignInAt: u.firstSignInAt, lastSeenAt: u.lastSeenAt,
}));
const grants = seed.grants.map((g) => ({
  id: id(g.id), userId: id(g.userId), permissionCode: g.permissionCode, reason: g.reason, grantedById: id(g.grantedBy), grantedAt: g.grantedAt, expiresAt: g.expiresAt,
}));
const sections = seed.sections.filter((s) => s.parentId).map((s) => ({ id: s.id, slug: s.slug, parentId: s.parentId, name: words(s.name), order: s.order }));
const media = seed.media.map((m) => ({
  id: id(m.id), url: m.url, fileName: m.fileName, mimeType: m.mimeType, width: m.width, height: m.height,
  alt: words(m.alt), caption: words(m.caption), credit: m.credit, uploadedById: id(m.uploadedBy), createdAt: m.createdAt,
}));
const articles = seed.articles.map((a) => ({
  id: id(a.id), slug: a.slug, status: a.status, typeId: a.typeId, placeId: a.placeId, authorId: id(a.authorId), isBylineHidden: a.bylineHidden,
  sections: a.sectionIds.map((sectionId, position) => ({ sectionId, position })),
  translations: a.translations.map((t) => ({
    language: t.language, status: t.status, headline: t.headline, standfirst: t.standfirst, keyPoints: t.keyPoints, bodyHtml: t.bodyHtml, origin: t.origin,
    reviewerId: id(t.reviewerId), reviewedAt: t.reviewedAt, updatedAt: t.updatedAt, updatedById: id(t.updatedBy),
  })),
  sources: a.sources.map((s, position) => ({ id: id(s.id), position, label: words(s.label), url: s.url, isConfidential: s.confidential, note: s.note })),
  images: a.images.map((i, position) => ({ position, mediaId: id(i.mediaId), role: i.role })),
  corrections: a.corrections.map((c, n) => ({ id: id(`${a.id}-correction${n}`), at: c.at, byId: id(c.by), approvedById: id(c.approvedBy), notes: words(c.notes) })),
  isBreaking: a.isBreaking,
  breaking: a.breaking ? {
    flaggedById: id(a.breaking.flaggedBy), flaggedAt: a.breaking.flaggedAt, confirmedById: id(a.breaking.confirmedBy), confirmedAt: a.breaking.confirmedAt,
    tickerLabel: words(a.breaking.tickerLabel),
  } : {},
  lastReview: comment(a.lastReview), deadline: a.deadline, scheduledAt: a.scheduledAt, publishedAt: a.publishedAt, lastPublishedAt: a.correctedAt ?? a.publishedAt,
  publishedLanguages: a.status === 'published' ? ['fa', 'en', 'de'] : [], correctedAt: a.correctedAt,
  unpublishedAt: a.unpublishedAt, unpublishReason: a.unpublishReason, createdAt: a.createdAt, createdById: id(a.createdBy), updatedAt: a.updatedAt, revision: a.revision,
}));
// Accounts and stories have uuids; categories and the rest keep their readable ids.
const audit = seed.audit.map((e) => ({
  id: id(e.id), at: e.at, actorId: id(e.actorId), actorRoleId: e.actorRole, action: e.action, entityType: e.entityType,
  entityId: e.entityType === 'article' ? id(e.entityId) : e.entityId, summary: e.summary, reason: e.reason,
}));

writeFileSync(new URL('../src/ParawNews.Admin.Api/Development/sample-data.json', import.meta.url),
  `${JSON.stringify({ exportedAt, users, grants, sections, media, articles, audit }, null, 1)}\n`);
console.log(`${users.length} accounts, ${articles.length} stories, ${media.length} images, ${audit.length} log entries`);
