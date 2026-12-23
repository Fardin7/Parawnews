// Home / task board. One primary action ("New article"); role-specific lists.
import { html, icon, render } from '../ui/dom.js';
import { t, getLang, fmtDateTime, nameOf } from '../i18n/index.js';
import { correctionActions, openCorrection } from '../domain/corrections.js';
import { canApproveTranslation } from '../config/permissions.js';
import { statusBadge, langChip, emptyState, hint } from '../ui/components.js';
import { can, state, person, sectionName, placeName } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.dashboard');

/** Headline in the UI language when that version exists, else the Persian source. */
export function displayHeadline(a) {
  const l = getLang();
  const lang = a.headline[l] ? l : 'fa';
  return { text: a.headline[lang] || '—', lang, dir: lang === 'fa' ? 'rtl' : 'ltr' };
}

function item(a, { extra = '' } = {}) {
  const h = displayHeadline(a);
  const langs = Object.entries(a.languageStatus).filter(([, s]) => s !== 'not_started');
  return html`<li class="task">
  <a class="task__title" href="#/articles/${a.id}" lang="${h.lang}" dir="${h.dir}">${h.text}</a>
  <div class="task__meta">
    ${statusBadge(a.status)}
    <span>${sectionName(a.sectionIds[0])}${a.sectionIds[1] ? ` + ${sectionName(a.sectionIds[1])}` : ''}</span>
    ${a.placeId ? html`<span>${placeName(a.placeId)}</span>` : ''}
    ${a.bylineHidden ? html`<span class="muted">${icon('lock')}${t('byline.hidden')}</span>` : html`<span class="muted">${nameOf(person(a.authorId))}</span>`}
  </div>
  <div class="task__langs">${langs.map(([l, s]) => langChip(l, s))}</div>
  ${extra}
</li>`;
}

function list(id, titleKey, iconName, items, emptyKey, { total, renderExtra, tone } = {}) {
  return html`<section class="board__col${tone ? ` board__col--${tone}` : ''}" aria-labelledby="col-${id}">
  <h2 id="col-${id}" class="board__title">${icon(iconName)}<span>${t(titleKey)}</span><span class="count" aria-label="${total ?? items.length}">${total ?? items.length}</span></h2>
  ${items.length ? html`<ul class="tasks">${items.map((a) => item(a, { extra: renderExtra ? renderExtra(a) : '' }))}</ul>` : emptyState(t(emptyKey))}
</section>`;
}

const deadlineLine = (a) => (a.deadline ? html`<p class="task__when task__when--late">${icon('clock')}${t('dash.deadline', { time: fmtDateTime(a.deadline) })}</p>` : '');
const scheduleLine = (a) => html`<p class="task__when">${icon('calendar')}${t('dash.publishesAt', { time: fmtDateTime(a.scheduledAt) })}</p>`;
// Ticker state from the summary: waiting for the chief editor, confirmed (shows once live), or on the ticker now.
const breakingLine = (a) => {
  const key = !a.breakingConfirmed ? 'breaking.awaiting' : a.status === 'published' ? 'breaking.confirmed' : 'breaking.confirmedNotLive';
  const act = !a.breakingConfirmed && can('breaking.confirm') ? html` <a href="#/articles/${a.id}">${t('breaking.review')}</a>` : '';
  return html`<p class="task__when ${a.breakingConfirmed ? '' : 'task__when--breaking'}">${icon('bolt')}<span>${t(key)}${act}</span></p>`;
};

export async function render_(main) {
  const me = state.me;
  const canWrite = can('article.create');
  const header = html`<div class="page-head">
  <div><h1 tabindex="-1">${t('dash.hello', { name: nameOf(me) })}</h1><p class="muted">${t('dash.intro')}</p></div>
  ${canWrite ? html`<a class="btn btn--primary btn--lg" href="#/articles/new">${icon('plus')}${t('dash.new')}</a>` : ''}
</div>
${canWrite ? hint('dashboard', t('hint.dash.title'), t('hint.dash.body')) : ''}`;

  render(main, html`${header}<p class="loading">${t('loading')}</p>`);

  let cols;
  if (can('article.read') && can('article.approve')) {
    // Editor + chief editor: the four lists from the brief.
    const [review, overdue, scheduled, breaking, live] = await Promise.all([
      api.listArticles({ reviewableBy: me.id, sort: 'deadline', pageSize: 6 }),
      api.listArticles({ overdue: true, sort: 'deadline', pageSize: 6 }),
      api.listArticles({ status: 'scheduled', sort: 'scheduledAt', pageSize: 6 }),
      api.listArticles({ breaking: true, status: ['draft', 'in_review', 'approved', 'scheduled', 'published'], pageSize: 6 }),
      api.listArticles({ status: 'published', pageSize: 100 }),
    ]);
    const sentBack = live.items.filter((a) => a.pendingCorrection?.status === 'sent_back' && a.pendingCorrection.proposedBy === me.id);
    const correctionComment = (a) => html`<p class="task__comment" dir="auto">${t('dash.comment', { name: nameOf(person(a.pendingCorrection.decidedBy)), text: a.pendingCorrection.decisionComment || '' })}</p>`;
    const awaitingLangs = (a) => {
      // Each language waiting for this reviewer links straight to its side-by-side review screen.
      const langs = Object.entries(a.languageStatus).filter(([l, s]) => s === 'awaiting_review' && canApproveTranslation(me, l)).map(([l]) => l);
      const check = (a.needsCheck || []).filter((l) => canApproveTranslation(me, l));
      const open = openCorrection(a);
      const correction = open && correctionActions(me, open).includes('approve');
      const links = (key, ls) => html`<p class="task__when">${icon('check')}<span>${t(key)} ${ls.map((l, i) => html`${i ? '، ' : ''}<a href="#/articles/${a.id}${l === 'fa' ? '' : `/lang/${l}`}">${t(`lang.${l}`)}</a>`)}</span></p>`;
      if (correction || check.length) return html`${correction ? html`<p class="task__when">${icon('edit')}<span>${t('dash.correctionWaiting')} <a href="#/articles/${a.id}">${t('corr.compare')}</a></span></p>` : ''}${check.length ? links('dash.needsCheck', check) : ''}${langs.length ? links('dash.translationReviewLead', langs) : ''}`;
      return langs.length ? links('dash.translationReviewLead', langs) : deadlineLine(a);
    };
    cols = [
      list('review', 'dash.review', 'inbox', review.items, 'dash.empty.review', { total: review.total, renderExtra: awaitingLangs }),
      sentBack.length ? list('corrback', 'dash.correctionsBack', 'edit', sentBack, 'dash.empty.sentBack', { renderExtra: correctionComment, tone: 'late' }) : '',
      list('overdue', 'dash.overdue', 'clock', overdue.items, 'dash.empty.overdue', { total: overdue.total, renderExtra: deadlineLine, tone: 'late' }),
      list('scheduled', 'dash.scheduled', 'calendar', scheduled.items, 'dash.empty.scheduled', { total: scheduled.total, renderExtra: scheduleLine }),
      list('breaking', 'dash.breaking', 'bolt', breaking.items, 'dash.empty.breaking', { total: breaking.total, renderExtra: breakingLine, tone: 'breaking' }),
    ];
  } else if (canWrite) {
    // Reporter: own work only (the API scopes the list server-side).
    const [drafts, overdue, inReview, breaking] = await Promise.all([
      api.listArticles({ status: 'draft', pageSize: 20 }),
      api.listArticles({ overdue: true, sort: 'deadline', pageSize: 6 }),
      api.listArticles({ status: ['in_review', 'approved', 'scheduled'], pageSize: 6 }),
      api.listArticles({ breaking: true, status: ['draft', 'in_review', 'approved'], pageSize: 6 }),
    ]);
    const full = await Promise.all(drafts.items.map((a) => api.getArticle(a.id)));
    const sentBackIds = new Set(full.filter((a) => a.lastReview).map((a) => a.id));
    const sentBack = drafts.items.filter((a) => sentBackIds.has(a.id));
    const mine = drafts.items.filter((a) => !sentBackIds.has(a.id));
    const commentOf = (a) => {
      const r = full.find((x) => x.id === a.id)?.lastReview;
      return r ? html`<p class="task__comment" lang="${r.language}" dir="auto">${t('dash.comment', { name: nameOf(person(r.by)), text: r.text })}</p>` : '';
    };
    cols = [
      list('sentback', 'dash.sentBack', 'edit', sentBack, 'dash.empty.sentBack', { renderExtra: commentOf, tone: 'late' }),
      list('drafts', 'dash.myDrafts', 'doc', mine, 'dash.empty.myDrafts', { renderExtra: deadlineLine }),
      list('overdue', 'dash.overdue', 'clock', overdue.items, 'dash.empty.overdue', { total: overdue.total, renderExtra: deadlineLine, tone: 'late' }),
      list('review', 'status.in_review', 'inbox', inReview.items, 'dash.empty.review', { total: inReview.total }),
      breaking.total ? list('breaking', 'dash.breaking', 'bolt', breaking.items, 'dash.empty.breaking', { renderExtra: breakingLine, tone: 'breaking' }) : '',
    ];
  } else {
    // Administrator: accounts, sections and activity, no writing.
    const recent = await api.listAuditLog({ pageSize: 8 });
    cols = [html`<section class="board__col board__col--wide" aria-labelledby="col-recent">
  <h2 id="col-recent" class="board__title">${icon('history')}<span>${t('dash.recent')}</span></h2>
  ${recent.items.length ? html`<ul class="activity">${recent.items.map((e) => html`<li><time datetime="${e.at}">${fmtDateTime(e.at)}</time> <strong>${nameOf(person(e.actorId))}</strong> <code dir="ltr">${e.action}</code> <span class="muted" dir="ltr">${e.entityId}</span></li>`)}</ul>
     <p><a href="#/settings/audit">${t('audit.title')}</a></p>` : emptyState(t('dash.empty.recent'))}
</section>`];
  }
  render(main, html`${header}<div class="board">${cols}</div>`);
}
export { render_ as render };
