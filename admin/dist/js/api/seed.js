// Builds the mock database from the PUBLIC site's sample content (parawnews/src/content/*.json),
// so the admin panel and the public site talk about the same stories, sections, places and authors.
// Pure function: build.mjs ships the content as dist/js/api/seed-content.js; tests pass it directly.

import { SEED_ROLES, orderCodes } from '../config/permissions.js';

const LANGS = ['fa', 'en', 'de'];
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAMPLE_BODY = {
  fa: 'این متن نمونه است و جای متن کامل خبر را می‌گیرد.',
  en: 'This is sample text that stands in for the full article.',
  de: 'Dies ist ein Beispieltext, der den vollständigen Artikel ersetzt.',
};
const SAMPLE_SOURCE = {
  fa: 'اطلاعیهٔ رسمی (نمونه)', en: 'Official statement (sample)', de: 'Offizielle Mitteilung (Beispiel)',
};

export const DEMO_PASSWORD_HINT = 'demo';

/** Demo accounts: the four public authors + chief editor + administrator + a demo journalist with one direct permission. */
export function demoUsers(authors, nowIso) {
  const u = (id, roleId, name, email, reviewLanguages) => ({
    id, roleId, status: 'active', active: true, displayName: name, email, reviewLanguages,
    createdAt: '2026-11-01T08:00:00Z', firstSignInAt: '2026-11-01T09:00:00Z', lastSeenAt: nowIso, revision: 1,
  });
  return [
    u('a1', 'reporter', authors.a1, 'neda@paranews.example', ['fa']),
    u('a3', 'reporter', authors.a3, 'arash@paranews.example', ['fa']),
    u('a2', 'editor', authors.a2, 'lena@paranews.example', ['fa', 'de', 'en']),
    u('a4', 'editor', authors.a4, 'jonas@paranews.example', ['de', 'en']),
    u('u-maria', 'chief', { fa: 'ماریا (سردبیر، نمونه)', en: 'Maria (Editor-in-Chief, sample)', de: 'Maria (Chefredaktion, Beispiel)' }, 'maria@paranews.example', ['fa', 'en']),
    u('u-admin', 'admin', { fa: 'تیم فنی (نمونه)', en: 'System administrator (sample)', de: 'Systemadministration (Beispiel)' }, 'admin@paranews.example', []),
    // v0.10.0 demo: a reporter with ONE extra direct permission (media.manage), so the effect is visible in the role switcher.
    u('u-kian', 'reporter', { fa: 'کیان (خبرنگار + میز عکس، نمونه)', en: 'Kian (reporter + photo desk, sample)', de: 'Kian (Reporter + Bildredaktion, Beispiel)' }, 'kian@paranews.example', ['fa']),
  ];
}

/** Seed roles as stored records (names, descriptions, permission codes; active; display order). */
export const seedRoles = () => SEED_ROLES.map((r, i) => ({ ...structuredClone(r), active: true, order: i + 1, revision: 1, createdAt: '2026-11-01T08:00:00Z' }));

/** Direct grants: Kian's current one (media.manage, 30 days) and an expired one for Arash, so the report shows both states. */
export function seedGrants(now = new Date()) {
  const day = 864e5;
  return [
    { id: 'g-1', userId: 'u-kian', permissionCode: 'media.manage', reason: 'Covers the photo desk during the holidays (sample)',
      grantedBy: 'u-admin', grantedAt: new Date(now.getTime() - 2 * day).toISOString(), expiresAt: new Date(now.getTime() + 30 * day).toISOString(),
      removedBy: null, removedAt: null, removalReason: null },
    { id: 'g-2', userId: 'a3', permissionCode: 'auditlog.view', reason: 'Fact-check of the November corrections (sample)',
      grantedBy: 'u-admin', grantedAt: new Date(now.getTime() - 40 * day).toISOString(), expiresAt: new Date(now.getTime() - 10 * day).toISOString(),
      removedBy: null, removedAt: null, removalReason: null },
  ];
}

const REVIEWER = { fa: 'u-maria', en: 'a2', de: 'a4' };

function tr(lang, data, status, extra = {}) {
  const d = data || {};
  return {
    language: lang, isSource: lang === 'fa', status,
    headline: d.headline || '', standfirst: d.standfirst || '',
    keyPoints: d.keyPoints ? [...d.keyPoints, '', '', ''].slice(0, 3) : ['', '', ''],
    // Approved / awaiting-review demo text without its own body gets the first key point + sample paragraph, so readiness checks pass.
    bodyHtml: d.body ?? (d.standfirst ? `<p>${esc(d.standfirst)}</p><p>${esc(SAMPLE_BODY[lang])}</p>`
      : ['approved', 'awaiting_review'].includes(status) && d.keyPoints?.[0] ? `<p>${esc(d.keyPoints[0])}</p><p>${esc(SAMPLE_BODY[lang])}</p>` : ''),
    origin: 'human',
    ...(status === 'approved' ? { reviewerId: REVIEWER[lang] } : {}),
    ...extra,
  };
}

function placeRef(places, id) {
  const p = places.find((x) => x.id === id);
  return p ? { placeId: p.id, name: p.name, lat: p.lat, lon: p.lon } : null;
}

const plus = (now, minutes) => new Date(now.getTime() + minutes * 60000).toISOString();

/** Extra in-progress stories (Persian-first) so every dashboard list has content. */
function demoArticles(now) {
  const kp = (...a) => [...a, '', '', ''].slice(0, 3);
  return [
    { id: 'd1', status: 'draft', sectionIds: ['local'], placeId: 'kermanshah', authorId: 'a1', deadline: plus(now, -180),
      fa: { headline: 'بازگشایی پیاده‌راه تازهٔ مرکز کرمانشاه دو هفته عقب افتاد (نمونه)',
        keyPoints: kp('افتتاح پیاده‌راه خیابان مدرس به دلیل بارندگی دو هفته به تعویق افتاد.', 'به گفتهٔ مدیر پروژه ۸۵ درصد کار انجام شده است.'),
        body: '<p>شهرداری کرمانشاه اعلام کرد افتتاح پیاده‌راه خیابان مدرس دو هفته عقب می‌افتد. طبق گزارش UN-Habitat در سال 2025، پیاده‌راه‌ها تردد خودرو را تا ۳۰٪ کم می‌کنند.</p>' } },
    { id: 'd2', status: 'in_review', sectionIds: ['economy'], placeId: 'tehran', authorId: 'a3', deadline: plus(now, 120),
      fa: { headline: 'قیمت نان در تهران ۱۵ درصد افزایش یافت (نمونه)', status: 'awaiting_review',
        keyPoints: kp('قیمت نان سنگک و بربری در تهران از این هفته ۱۵ درصد بالا رفت.', 'اتحادیهٔ نانوایان افزایش هزینهٔ آرد را دلیل اعلام کرد.', 'مصرف‌کنندگان می‌گویند سهم نان در سبد خانوار بیشتر شده است.'),
        body: '<p>اتحادیهٔ نانوایان تهران روز دوشنبه نرخ‌های تازه را اعلام کرد. یک نانوای منطقهٔ ۱۲ که نخواست نامش منتشر شود گفت فروشش کم شده است.</p>' },
      en: { headline: 'Bread prices in Tehran rise by 15 percent (sample)', status: 'draft', origin: 'pasted_from_tool',
        keyPoints: kp('Prices for sangak and barbari bread in Tehran rose 15 percent this week.'), body: '<p>The Tehran bakers’ union announced the new prices on Monday.</p>' },
      confidentialSource: true },
    { id: 'd3', status: 'scheduled', sectionIds: ['tech'], placeId: 'berlin', authorId: 'a2', deadline: plus(now, 1200), scheduledAt: plus(now, 1200),
      fa: { headline: 'برلین وای‌فای رایگان را به ۵۰ ایستگاه مترو می‌برد (نمونه)', status: 'approved',
        keyPoints: kp('شبکهٔ وای‌فای رایگان برلین به ۵۰ ایستگاه U-Bahn گسترش می‌یابد.', 'کار نصب از ماه آینده شروع می‌شود.', 'برای اتصال نیازی به ثبت‌نام نیست.') },
      en: { headline: 'Berlin extends free Wi-Fi to 50 metro stations (sample)', status: 'approved',
        keyPoints: kp('Berlin’s free Wi-Fi network will reach 50 U-Bahn stations.', 'Installation starts next month.', 'No registration is needed to connect.') },
      de: { headline: 'Berlin erweitert kostenloses WLAN auf 50 U-Bahnhöfe (Beispiel)', status: 'approved',
        keyPoints: kp('Das kostenlose WLAN Berlins wird auf 50 U-Bahnhöfe ausgeweitet.', 'Die Installation beginnt im kommenden Monat.', 'Zum Verbinden ist keine Registrierung nötig.') } },
    { id: 'd4', status: 'in_review', sectionIds: ['local'], placeId: 'kermanshah', authorId: 'a3', deadline: plus(now, 15), breaking: true,
      fa: { headline: 'برف سنگین جادهٔ کرمانشاه–سنندج را بست (نمونه)', status: 'awaiting_review',
        keyPoints: kp('جادهٔ کرمانشاه–سنندج از ساعت ۸ صبح به دلیل برف سنگین بسته است.', 'پلیس راه از رانندگان خواسته سفر غیرضروری نکنند.', 'زمان بازگشایی هنوز اعلام نشده است.'),
        tickerLabel: 'جادهٔ کرمانشاه–سنندج به دلیل برف بسته شد' },
      en: { headline: 'Heavy snow closes Kermanshah–Sanandaj road (sample)', status: 'draft',
        keyPoints: kp('The Kermanshah–Sanandaj road has been closed since 8 am because of heavy snow.') } },
    { id: 'd5', status: 'unpublished', sectionIds: ['sports'], placeId: 'shiraz', authorId: 'a1', publishedAt: plus(now, -2880), unpublishedAt: plus(now, -2700),
      unpublishReason: 'تاریخ مسابقه اشتباه بود؛ تا تأیید منبع دوم از سایت برداشته شد.',
      fa: { headline: 'تیم والیبال شیراز به لیگ برتر صعود کرد (نمونه)', status: 'approved',
        keyPoints: kp('تیم والیبال شیراز با پیروزی در دیدار پایانی به لیگ برتر رسید.', 'این نخستین صعود تیم در ده سال اخیر است.', 'دیدار بعدی تیم در ماه آینده برگزار می‌شود.') } },
    { id: 'd6', status: 'draft', sectionIds: ['culture'], placeId: 'tehran', authorId: 'a1', deadline: plus(now, 1440),
      lastReview: { by: 'a2', at: plus(now, -90), language: 'fa', text: 'لطفاً نام برگزارکننده و یک منبع دوم را اضافه کنید.' },
      fa: { headline: 'نمایشگاه خوشنویسی معاصر در تهران گشایش یافت (نمونه)',
        keyPoints: kp('نمایشگاه خوشنویسی معاصر با آثار ۴۰ هنرمند در تهران باز شد.', 'بازدید از نمایشگاه رایگان است.', 'نمایشگاه تا پایان ماه ادامه دارد.') } },
    { id: 'd7', status: 'approved', sectionIds: ['politics', 'local'], placeId: 'munich', authorId: 'a4', deadline: plus(now, 300),
      fa: { headline: 'شورای شهر مونیخ طرح مسکن ارزان‌قیمت را تصویب کرد (نمونه)', status: 'approved',
        keyPoints: kp('شورای شهر مونیخ ساخت ۲۰۰۰ واحد مسکن ارزان‌قیمت را تصویب کرد.', 'اجارهٔ این واحدها زیر نرخ بازار خواهد بود.', 'ساخت‌وساز سال آینده آغاز می‌شود.') },
      en: { headline: 'Munich city council approves affordable housing plan (sample)', status: 'approved',
        keyPoints: kp('Munich’s city council approved 2,000 affordable homes.', 'Rents will be below market rates.', 'Construction starts next year.') },
      de: { headline: 'Münchner Stadtrat beschließt Plan für bezahlbares Wohnen (Beispiel)', status: 'awaiting_review',
        keyPoints: kp('Der Münchner Stadtrat hat 2.000 bezahlbare Wohnungen beschlossen.', 'Die Mieten liegen unter dem Marktniveau.', 'Baubeginn ist im nächsten Jahr.') } },
  ];
}

// Content types (dynamic: chief editor / administrator add more later). Stories without a choice are News.
export const SEED_CONTENT_TYPES = [
  { id: 'news', slug: 'news', name: { fa: 'خبر', en: 'News', de: 'Nachricht' } },
  { id: 'article', slug: 'article', name: { fa: 'مقاله', en: 'Article', de: 'Artikel' } },
  { id: 'report', slug: 'report', name: { fa: 'گزارش', en: 'Report', de: 'Bericht' } },
].map((x, i) => ({ ...x, active: true, order: i + 1, revision: 1 }));
const TYPE_OF = { e1: 'report', c1: 'article', d2: 'report', d7: 'article' };
// Two sample subcategories so the tree is visible from the start (the public site maps them to their top section).
const SEED_SUBSECTIONS = [
  { id: 'politics-iran', slug: 'politics-iran', parentId: 'politics', name: { fa: 'ایران', en: 'Iran', de: 'Iran' } },
  { id: 'politics-germany', slug: 'politics-germany', parentId: 'politics', name: { fa: 'آلمان', en: 'Germany', de: 'Deutschland' } },
];

/** Places from public places.json -> managed locations (slug = id, active, order, revision). */
export const toManagedPlaces = (places) => places.map((p, i) => ({
  slug: p.id, region: {}, active: true, order: i + 1, revision: 1, ...p,
}));

/** Old browser data -> current schema, one step at a time, without losing demo work kept in this browser. */
export function migrateDb(db) {
  if (db?.schemaVersion === 1) migrate1to2(db);
  if (db?.schemaVersion === 2) migrate2to3(db);
  if (db?.schemaVersion === 3) migrate3to4(db);
  if (db?.schemaVersion === 4) migrate4to5(db);
  if (db?.schemaVersion === 5) migrate5to6(db);
  return db;
}

/**
 * Schema 5 -> 6: correction notes per language (v0.12.0). The old note had no language: it moves to the language it was
 * written for when only one text was corrected, otherwise to Persian (the source).
 */
export function migrate5to6(db) {
  const move = (x, from, to, lang = 'fa') => { if (x[from] !== undefined) { x[to] = { [lang]: x[from] }; delete x[from]; } };
  for (const a of db.articles) {
    for (const c of a.correctionProposals || []) move(c, 'note', 'notes', c.languages?.length === 1 ? c.languages[0] : 'fa');
    for (const c of a.corrections || []) {
      const proposal = (a.correctionProposals || []).find((p) => p.status === 'approved' && p.decidedAt === c.at);
      move(c, 'note', 'notes', proposal ? Object.keys(proposal.notes)[0] : 'fa');
    }
  }
  for (const v of db.versions || []) move(v, 'correctionNote', 'correctionNotes');
  db.schemaVersion = 6;
  return db;
}

/** Schema 4 -> 5: corrections need a second person (v0.11.0). Editors may approve them; Lena reviews Persian too. */
export function migrate4to5(db) {
  const editor = db.roles.find((r) => r.id === 'editor');
  if (editor && !editor.permissionCodes.includes('correction.approve')) editor.permissionCodes = orderCodes([...editor.permissionCodes, 'correction.approve']);
  for (const r of db.roles) r.requiresTwoFactor = r.requiresTwoFactor ?? r.id !== 'reporter';
  const lena = db.users.find((u) => u.id === 'a2');
  if (lena && !lena.reviewLanguages.includes('fa')) lena.reviewLanguages = ['fa', ...lena.reviewLanguages];
  for (const a of db.articles) a.correctionProposals = a.correctionProposals || [];
  db.schemaVersion = 5;
  return db;
}

/** Schema 3 -> 4: roles become data, users get roleId + status, direct grants (v0.10.0). Demo work is kept. */
export function migrate3to4(db, now = new Date()) {
  db.roles = db.roles || seedRoles();
  for (const u of db.users) {
    if (!u.roleId) u.roleId = u.role;
    delete u.role;
    delete u.permissions;
    if (!u.status) u.status = u.active === false ? 'deactivated' : 'active';
    u.active = u.status !== 'deactivated';
    if (!u.firstSignInAt && u.status !== 'invited') u.firstSignInAt = u.createdAt;
  }
  if (!db.users.some((u) => u.id === 'u-kian' || u.email === 'kian@paranews.example')) {
    const kian = demoUsers({ a1: {}, a2: {}, a3: {}, a4: {} }, now.toISOString()).find((u) => u.id === 'u-kian');
    db.users.push(kian);
  }
  db.grants = db.grants || seedGrants(now);
  db.counters.grant = Math.max(db.counters.grant || 0, db.grants.length);
  for (const e of db.audit || []) if (e.actorRole === undefined) e.actorRole = db.users.find((u) => u.id === e.actorId)?.roleId;
  db.schemaVersion = 4;
  return db;
}

/** Schema 2 -> 3: locations become managed data (v0.9.0). */
function migrate2to3(db) {
  db.places = toManagedPlaces(db.places || []);
  db.schemaVersion = 3;
}

/** Schema 1 -> 2 (categories tree + content types). */
function migrate1to2(db) {
  db.sections = db.sections.map((s, i) => ({ parentId: null, slug: s.id, order: i + 1, ...s }));
  for (const sub of SEED_SUBSECTIONS) {
    if (!db.sections.some((s) => s.id === sub.id)) db.sections.push({ ...sub, description: {}, active: true, order: db.sections.filter((s) => s.parentId === sub.parentId).length + 1, revision: 1 });
  }
  db.contentTypes = db.contentTypes || structuredClone(SEED_CONTENT_TYPES);
  for (const a of db.articles) a.typeId = a.typeId || TYPE_OF[a.id] || 'news';
  for (const v of db.versions) if (v.snapshot && !v.snapshot.typeId) v.snapshot.typeId = TYPE_OF[v.articleId] || 'news';
  db.schemaVersion = 2;
  return db;
}

export function buildSeed(content, now = new Date()) {
  const { stories, sections, places, authors, breaking } = content;
  const nowIso = now.toISOString();
  const users = demoUsers(authors, nowIso);
  const articles = [];
  const versions = [];
  const audit = [];
  const media = [];
  let auditN = 0;
  const log = (at, actorId, action, entityType, entityId, summary, reason) => {
    const actor = users.find((x) => x.id === actorId);
    audit.push({ id: `al-${String(++auditN).padStart(4, '0')}`, at, actorId, actorRole: actor?.roleId, action, entityType, entityId, summary, ...(reason ? { reason } : {}) });
  };

  const all = [...stories, { ...breaking, isPublicBreaking: true }];
  for (const s of all) {
    media.push({
      id: `m-${s.id}`, url: `assets/samples/${s.id}.svg`, fileName: `${s.id}.svg`, mimeType: 'image/svg+xml', width: 1200, height: 675,
      alt: Object.fromEntries(LANGS.map((l) => [l, s[l].caption || s[l].headline])),
      caption: Object.fromEntries(LANGS.map((l) => [l, s[l].caption || ''])),
      credit: 'ParawNews sample illustration', status: 'active', uploadedBy: s.author, createdAt: s.published, revision: 1,
    });
    const isB = Boolean(s.isPublicBreaking);
    const a = {
      id: s.id, slug: isB ? 'breaking-article' : `article-${s.id}`, status: 'published',
      typeId: TYPE_OF[s.id] || 'news', sectionIds: [s.section], placeId: s.place, place: placeRef(places, s.place), tags: [],
      authorId: s.author, bylineHidden: false, isBreaking: isB,
      translations: LANGS.map((l) => tr(l, s[l], 'approved', { reviewedAt: s.published, updatedAt: s.published, updatedBy: s.author })),
      sources: (s.sources || [SAMPLE_SOURCE]).map((src, i) => ({ id: `${s.id}-src${i + 1}`, label: { fa: src.fa, en: src.en, de: src.de }, confidential: false })),
      images: [{ mediaId: `m-${s.id}`, role: 'lead' }],
      publishedAt: s.published, createdAt: s.published, createdBy: s.author, updatedAt: s.corrected || s.published,
      corrections: s.corrected ? [{ at: s.corrected, by: 'a2', notes: Object.fromEntries(LANGS.map((l) => [l, s[l].correction || ''])), approvedBy: 'u-maria' }] : [],
      correctedAt: s.corrected || undefined, revision: s.corrected ? 3 : 2,
    };
    if (isB) {
      a.breaking = { flaggedBy: s.author, flaggedAt: s.published, confirmedBy: 'u-maria', confirmedAt: breaking.confirmedAt,
        tickerLabel: Object.fromEntries(LANGS.map((l) => [l, s[l].label])) };
    }
    articles.push(a);
    log(s.published, 'a2', 'article.publish', 'article', a.id, 'Published fa, en, de');
    if (isB) log(breaking.confirmedAt, 'u-maria', 'breaking.confirm', 'article', a.id, 'Breaking item confirmed for the ticker');
    if (s.corrected) log(s.corrected, 'u-maria', 'correction.approve', 'article', a.id, 'Correction approved', s.en.correction);
  }

  for (const d of demoArticles(now)) {
    const translations = LANGS.map((l) => {
      const data = d[l];
      if (!data) return tr(l, null, 'not_started');
      const { status, origin, tickerLabel, ...text } = data;
      return tr(l, text, status || 'draft', { origin: origin || 'human', updatedAt: nowIso, updatedBy: d.authorId });
    });
    const a = {
      id: d.id, slug: `article-${d.id}`, status: d.status, typeId: TYPE_OF[d.id] || 'news', sectionIds: d.sectionIds, placeId: d.placeId, place: placeRef(places, d.placeId), tags: [],
      authorId: d.authorId, bylineHidden: Boolean(d.confidentialSource), isBreaking: Boolean(d.breaking), translations,
      sources: [
        { id: `${d.id}-src1`, label: SAMPLE_SOURCE, confidential: false },
        ...(d.confidentialSource ? [{ id: `${d.id}-src2`, label: { fa: 'نانوای منطقهٔ ۱۲ (محرمانه)', en: 'Baker in district 12 (confidential)', de: 'Bäcker im 12. Bezirk (vertraulich)' }, confidential: true, note: 'Name withheld at the source’s request.' }] : []),
      ],
      images: [], deadline: d.deadline, scheduledAt: d.scheduledAt, publishedAt: d.publishedAt, unpublishedAt: d.unpublishedAt, unpublishReason: d.unpublishReason,
      lastReview: d.lastReview, corrections: [], createdAt: plus(now, -600), createdBy: d.authorId, updatedAt: plus(now, -30), revision: 2,
    };
    if (d.breaking) a.breaking = { flaggedBy: d.authorId, flaggedAt: plus(now, -20), tickerLabel: { fa: d.fa.tickerLabel } };
    articles.push(a);
    log(a.createdAt, d.authorId, 'article.create', 'article', a.id, 'Draft created');
    if (['in_review', 'approved', 'scheduled'].includes(d.status)) log(plus(now, -60), d.authorId, 'article.submit', 'article', a.id, 'Submitted for review');
    if (d.breaking) log(plus(now, -20), d.authorId, 'breaking.flag', 'article', a.id, 'Flagged as breaking; waiting for chief editor');
    if (['approved', 'scheduled'].includes(d.status)) log(plus(now, -45), 'a2', 'article.approve', 'article', a.id, 'Approved');
    if (d.status === 'scheduled') log(plus(now, -40), 'a2', 'article.schedule', 'article', a.id, `Scheduled for ${d.scheduledAt}`);
    if (d.status === 'unpublished') log(d.unpublishedAt, 'u-maria', 'article.unpublish', 'article', a.id, 'Unpublished', d.unpublishReason);
    if (d.lastReview) log(d.lastReview.at, d.lastReview.by, 'article.sendBack', 'article', a.id, 'Sent back with comment', d.lastReview.text);
  }

  for (const a of articles) {
    versions.push({ id: `${a.id}-v1`, articleId: a.id, number: 1, createdAt: a.createdAt, createdBy: a.createdBy, kind: 'created', summary: 'Created', snapshot: structuredClone(a) });
  }
  audit.sort((x, y) => y.at.localeCompare(x.at));

  return {
    schemaVersion: 6,
    seededAt: nowIso,
    users,
    roles: seedRoles(),
    grants: seedGrants(now),
    sections: [
      ...sections.map((s, i) => ({ id: s.id, slug: s.id, parentId: null, order: i + 1, name: s.name, description: s.desc, active: true, revision: 1 })),
      ...SEED_SUBSECTIONS.map((s, i) => ({ ...s, description: {}, active: true, order: i + 1, revision: 1 })),
    ],
    contentTypes: structuredClone(SEED_CONTENT_TYPES),
    places: toManagedPlaces(places),
    articles,
    versions,
    media,
    audit,
    counters: { article: 100, audit: auditN, version: 0, media: 0, source: 0, grant: 2 },
  };
}
