// Writes backend/tests/fixtures/js-rules.json: what the admin panel's own rules answer for every combination.
// The C# tests must give the same answers. Run again after changing admin/src/js/{config/permissions,domain}:
//   node backend/tools/export-js-rules.mjs
import { writeFileSync } from 'node:fs';
import { PERMISSION_LIST, SEED_ROLES, canEditArticle, canViewArticle, canSeeConfidential } from '../../admin/src/js/config/permissions.js';
import { ACTIONS, TR_ACTIONS, TRANSITIONS, TR_TRANSITIONS, blockReason, translationBlockReason } from '../../admin/src/js/domain/workflow.js';
import { CORRECTION_ACTIONS, correctionBlockReason } from '../../admin/src/js/domain/corrections.js';
import { mapPosition, parseCoord } from '../../admin/src/js/domain/places.js';
import { FEATURE_FLAGS } from '../../admin/src/js/config/feature-flags.js';

const STATUSES = ['draft', 'in_review', 'approved', 'scheduled', 'published', 'unpublished'];
const TR_STATUSES = ['not_started', 'draft', 'awaiting_review', 'approved'];
const YES_NO = [true, false];
const user = (role, reviewLanguages = ['fa', 'en', 'de']) => ({ id: 'me', status: 'active', permissions: role.permissionCodes, reviewLanguages });
const person = (own) => (own ? 'me' : 'other');

const stories = [], access = [], translations = [], corrections = [];
for (const role of SEED_ROLES) for (const status of STATUSES) for (const own of YES_NO) for (const native of YES_NO) {
  // Published in Persian only, German approved: "publish languages" has something to do.
  const article = {
    status, authorId: person(own), createdBy: person(own), publishedLanguages: ['fa'],
    translations: [{ language: 'fa', status: 'approved' }, { language: 'en', status: 'draft' }, { language: 'de', status: 'approved' }],
  };
  if (native) access.push({ role: role.id, status, own, view: canViewArticle(user(role), article), edit: canEditArticle(user(role), article), confidential: canSeeConfidential(user(role), article) });
  for (const action of ACTIONS) stories.push({ role: role.id, status, own, native, action, blocked: blockReason(user(role, native ? ['fa'] : ['en', 'de']), article, action) });
}
for (const role of SEED_ROLES) for (const status of TR_STATUSES) for (const live of YES_NO) for (const native of YES_NO) for (const ownText of YES_NO) for (const sourceChanged of YES_NO) {
  const article = {
    status: live ? 'published' : 'draft', authorId: 'me', createdBy: 'me', publishedLanguages: live ? ['fa', 'en'] : [],
    translations: [{ language: 'fa', status: 'approved' }, { language: 'en', status, updatedBy: person(ownText), ...(sourceChanged ? { sourceChangedAt: '2027-01-01T00:00:00Z' } : {}) }, { language: 'de', status: 'not_started' }],
  };
  for (const action of TR_ACTIONS) translations.push({ role: role.id, status, live, native, ownText, sourceChanged, action, blocked: translationBlockReason(user(role, native ? ['en'] : ['de']), article, 'en', action) });
}
for (const role of SEED_ROLES) for (const status of ['open', 'approved', 'sent_back', 'withdrawn']) for (const own of YES_NO) for (const languages of [['fa'], ['en'], ['fa', 'en']]) for (const action of CORRECTION_ACTIONS) {
  corrections.push({ role: role.id, status, own, languages, action, blocked: correctionBlockReason(user(role, ['fa', 'de']), { status, proposedBy: person(own), languages }, action) });
}
const texts = ['34.31', '34,31', '۳۴٫۳۱', '٣٤.٣١', '-12.5', '−12.5', ' 7 ', '', 'abc', '1.2.3', '1e3', '12.'];
const points = [[52.52, 13.405], [50.9375, 6.9603], [48.1351, 11.582], [34.3142, 47.065], [35.6892, 51.389], [29.5918, 52.5837], [40.71, -74.01], [-33.87, 151.21]];

const lines = (list) => `[\n${list.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`;
const parts = {
  permissions: PERMISSION_LIST.map((p) => ({ code: p.code, area: p.area, dangerous: Boolean(p.dangerous) })),
  roles: SEED_ROLES.map((r) => ({ id: r.id, requiresTwoFactor: r.requiresTwoFactor, permissionCodes: r.permissionCodes })),
  featureFlags: Object.keys(FEATURE_FLAGS),
  transitions: Object.entries(TRANSITIONS).map(([action, t]) => ({ action, ...t })),
  translationTransitions: Object.entries(TR_TRANSITIONS).map(([action, t]) => ({ action, ...t })),
  access, stories, translations, corrections,
  coordinates: texts.map((text) => { const v = parseCoord(text); return { text, value: Number.isFinite(v) ? v : null }; }),
  mapPositions: points.map(([lat, lon]) => ({ lat, lon, position: mapPosition(lat, lon) })),
};
const out = new URL('../tests/fixtures/js-rules.json', import.meta.url);
writeFileSync(out, `{\n${Object.entries(parts).map(([k, v]) => `  ${JSON.stringify(k)}: ${lines(v)}`).join(',\n')}\n}\n`);
console.log(Object.entries(parts).map(([k, v]) => `${k}: ${v.length}`).join(', '));
