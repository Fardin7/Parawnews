// Login screen, invite-only: no self-registration, no "create account" link.
// With the mock and with a local Admin API it shows an email form (sample accounts, the password is not checked).
// With any other Admin API it shows one button that opens the identity provider; no password ever reaches this page.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, nameOf, getLang } from '../i18n/index.js';
import { notConnected, notConnectedNote } from '../ui/components.js';
import { brand, langSwitch } from '../ui/shell.js';
import { api } from '../api/index.js';
import { APP_CONFIG } from '../config/app-config.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function renderLogin(root, { notice, problem } = {}) {
  const atProvider = api.kind === 'http' && !APP_CONFIG.devSignIn;
  const accounts = api.demoAccounts ? api.demoAccounts() : [];
  render(root, html`<a class="skip-link" href="#main" data-action="skip">${t('skip')}</a>
<div class="login">
  <header class="login__top">${brand()}${langSwitch()}</header>
  <main id="main" class="login__card" tabindex="-1">
    <h1>${t('login.title')}</h1>
    ${notice ? html`<p class="notice notice--success" role="status">${icon('check')}<span>${notice}</span></p>` : ''}
    ${problem ? html`<p class="notice notice--error" role="alert">${icon('alert')}<span>${problem}</span></p>` : ''}
    ${atProvider ? providerSignIn() : emailForm()}
    ${accounts.length ? html`<section class="login__demo" aria-labelledby="demo-title">
      <h2 id="demo-title">${t('login.demoTitle')}</h2>
      <ul>${accounts.map((a) => html`<li><button type="button" class="demo-account" data-action="demo-login" data-email="${a.email}">
        <span class="demo-account__name">${t('login.demoAs', { name: nameOf(a) })}</span><span class="demo-account__role">${a.roleName?.[getLang()] || a.roleId}${a.directCount ? ` ${t('proto.plusDirect', { n: a.directCount })}` : ''}</span></button></li>`)}</ul>
    </section>` : ''}
  </main>
</div>`);
}

function providerSignIn() {
  return html`<div class="login__form">
      <a class="btn btn--primary btn--block" href="${api.signInUrl}">${icon('shield')}<span>${t('login.microsoft')}</span></a>
      <p class="field__hint login__invite">${icon('lock')}<span>${t('login.inviteOnly')}</span></p>
    </div>`;
}

function emailForm() {
  return html`<p class="notice notice--info">${icon('info')}<span>${t(api.kind === 'http' ? 'login.devNote' : 'login.mockNote')}</span></p>
    <form class="login__form" novalidate data-form="login">
      <div class="error-summary" tabindex="-1" hidden></div>
      <div class="field" data-field="username">
        <label class="field__label" for="login-email">${t('login.email')}</label>
        <input class="input" id="login-email" name="username" type="email" autocomplete="username" inputmode="email" dir="ltr" required aria-describedby="login-email-err">
        <p class="field__error" id="login-email-err" hidden></p>
      </div>
      <div class="field" data-field="password">
        <label class="field__label" for="login-password">${t('login.password')}</label>
        <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" dir="ltr" required aria-describedby="login-password-err">
        <p class="field__error" id="login-password-err" hidden></p>
      </div>
      <button class="btn btn--primary btn--block" type="submit">${t('login.submit')}</button>
      <div class="login__alt">
        ${notConnected('passwordReset', t('login.forgot'), { iconName: 'lock', block: true })}
        ${notConnected('externalSignIn', t('login.microsoft'), { iconName: 'shield', block: true })}
      </div>
      <p class="field__hint login__invite">${icon('lock')}<span>${t('login.inviteOnly')}</span></p>
      <p class="login__2fa">${notConnectedNote('twoFactorAuth', t('login.twoFactor'))}</p>
    </form>`;
}

/** Client-side validation; the API validates again (as the real server will). */
export function validateLogin(form) {
  const v = { username: form.username.value.trim(), password: form.password.value };
  const errors = {};
  if (!v.username) errors.username = 'err.required';
  else if (!EMAIL_RE.test(v.username)) errors.username = 'err.email';
  if (!v.password) errors.password = 'err.required';
  return { values: v, errors };
}

export function showLoginErrors(form, errors) {
  const summary = $('.error-summary', form);
  const keys = Object.keys(errors);
  for (const name of ['username', 'password']) {
    const field = $(`[data-field="${name}"]`, form);
    const input = field.querySelector('input');
    const msg = field.querySelector('.field__error');
    const err = errors[name];
    field.classList.toggle('field--error', Boolean(err));
    input.setAttribute('aria-invalid', err ? 'true' : 'false');
    msg.hidden = !err;
    render(msg, err ? html`${icon('alert')}<span>${t(err)}</span>` : '');
  }
  if (!keys.length) { summary.hidden = true; return; }
  const labelOf = { username: t('login.email'), password: t('login.password'), form: '' };
  render(summary, html`<h2>${t('err.summary')}</h2><ul>${keys.map((k) => html`<li><a href="#${k === 'password' ? 'login-password' : 'login-email'}" data-action="focus-field">${labelOf[k] ? `${labelOf[k]}: ` : ''}${t(errors[k])}</a></li>`)}</ul>`);
  summary.hidden = false;
  summary.focus();
}
