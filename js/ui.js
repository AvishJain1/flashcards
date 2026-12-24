// Shared UI helpers: safe HTML templates, toasts, dialogs, menus, files, theme.
import { ICONS } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Mark a string as already-safe HTML for h``. */
export const raw = (html) => ({ __raw: true, html: String(html) });

function toHtml(v) {
  if (v == null || v === false || v === true) return '';
  if (v.__raw) return v.html;
  if (Array.isArray(v)) return v.map(toHtml).join('');
  return esc(v);
}

/** HTML template tag. Everything is escaped unless it came from h`` or raw(). */
export function h(strings, ...values) {
  return raw(strings.reduce((out, s, i) => {
    const v = values[i - 1];
    // In an attribute such as aria-pressed="${on}", a boolean has to be spelled out.
    return out + (typeof v === 'boolean' && out.endsWith('="') ? v : toHtml(v)) + s;
  }));
}

export function render(el, tpl) {
  el.innerHTML = toHtml(tpl);
  return el;
}

export function icon(name) {
  return raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`);
}

/* ---------- Toasts ---------- */
export function toast(message, { action, onAction, timeout = 4500 } = {}) {
  let root = $('#toasts');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toasts';
    root.setAttribute('role', 'status');
  }
  // A modal dialog sits above the page, so show toasts inside it while it's open.
  ($$('dialog[open]').at(-1) || document.body).append(root);
  // Undo always takes back the latest change, so an older Undo button must not linger.
  if (action) $$('button', root).forEach((b) => b.parentElement.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  render(el, h`<span>${message}</span>${action ? h`<button type="button">${action}</button>` : ''}`);
  root.append(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  const close = () => el.remove();
  $('button', el)?.addEventListener('click', () => { close(); onAction?.(); });
  setTimeout(close, timeout);
}

/* ---------- Dialogs ---------- */
export function sheet({ title, body, foot, className = '', onClose }) {
  const el = document.createElement('dialog');
  el.className = `sheet ${className}`;
  el.setAttribute('aria-label', title);
  render(el, h`
    <header class="sheet-head"><h2>${title}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Close">${icon('close')}</button></header>
    <div class="sheet-body">${body}</div>
    ${foot ? h`<footer class="sheet-foot">${foot}</footer>` : ''}`);
  document.body.append(el);
  let pressedOutside = false;
  el.addEventListener('pointerdown', (e) => { pressedOutside = e.target === el; });
  el.addEventListener('click', (e) => {
    if ((e.target === el && pressedOutside) || e.target.closest('[data-close]')) el.close();
  });
  el.addEventListener('close', () => {
    const toasts = $('#toasts', el);
    if (toasts) document.body.append(toasts);
    el.remove();
    onClose?.();
  });
  el.showModal();
  return { el, close: () => el.close() };
}

export function confirmSheet({ title, text, action = 'OK', danger = false }) {
  return new Promise((resolve) => {
    let ok = false;
    const s = sheet({
      title,
      body: h`<p>${text}</p>`,
      foot: h`<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-ok>${action}</button>`,
      onClose: () => resolve(ok),
    });
    $('[data-ok]', s.el).addEventListener('click', () => { ok = true; s.close(); });
    $('[data-ok]', s.el).focus();
  });
}

export function promptSheet({ title, label, value = '', action = 'Save', type = 'text', placeholder = '' }) {
  return new Promise((resolve) => {
    let result = null;
    const s = sheet({
      title,
      body: h`<form id="prompt-form"><label class="field"><span>${label}</span><input name="v" type="${type}" value="${value}" placeholder="${placeholder}" required maxlength="200" autocomplete="off"></label></form>`,
      foot: h`<button type="button" class="btn" data-close>Cancel</button><button class="btn primary" form="prompt-form">${action}</button>`,
      onClose: () => resolve(result),
    });
    const input = $('input', s.el);
    input.focus();
    input.select();
    $('form', s.el).addEventListener('submit', (e) => {
      e.preventDefault();
      result = input.value.trim();
      if (result) s.close();
    });
  });
}

/** Small popup menu. items: [{label, icon, danger, run}] */
export function menu(anchor, items) {
  $('.menu')?.remove();
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'menu');
  render(el, items.map((it, i) => h`<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}">${it.icon ? icon(it.icon) : ''}<span>${it.label}</span></button>`));
  (anchor.closest('dialog') || document.body).append(el);
  const r = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
  el.style.top = `${r.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, r.top - el.offsetHeight - 6) : r.bottom + 6}px`;
  const close = () => {
    el.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', keys, true);
  };
  const outside = (e) => { if (!el.contains(e.target)) close(); };
  const keys = (e) => {
    const all = $$('button', el);
    const at = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); anchor.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); all[(at + 1) % all.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); all[(at - 1 + all.length) % all.length].focus(); }
    if (e.key === 'Tab') close();
  };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keys, true);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (b) { close(); items[b.dataset.i].run(); }
  });
  $('button', el).focus();
}

/* ---------- Files ---------- */
export function download(name, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function pickFiles(accept, { multiple = false, capture } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    if (capture) input.setAttribute('capture', capture);
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/* ---------- App plumbing ---------- */
export function applyTheme(theme) {
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  $$('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
}

export function segmented(name, value, options) {
  return h`<div class="seg" role="group" aria-label="${name}">${options.map(([v, label]) => h`<button type="button" data-seg="${name}" data-value="${v}" aria-pressed="${String(v) === String(value)}">${label}</button>`)}</div>`;
}

export function isTyping(e) {
  return !!e.target.closest?.('input, textarea, select, [contenteditable="true"]') || !!$('dialog[open]');
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline mode is unavailable', err));
  }
  navigator.storage?.persist?.().catch(() => {});
}
