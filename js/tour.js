// A guided tour: points at one thing at a time and says what it's for. It's offered once, on a first visit, and lives in Settings after that.
import { $, $$, h, render } from './ui.js';

const shown = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
const find = (on) => [on].flat().map((s) => $$(s).find(shown)).find(Boolean) || null;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Where the card goes: beside the spot, on whichever side has room. All in pixels. Exported for its test. */
export function place(spot, card, screen, gap = 14) {
  const keep = (v, size, max) => Math.max(12, Math.min(v, max - size - 12)); if (!spot) return { x: (screen.w - card.w) / 2, y: (screen.h - card.h) / 2 };
  const midX = keep(spot.x + spot.w / 2 - card.w / 2, card.w, screen.w); const midY = keep(spot.y + spot.h / 2 - card.h / 2, card.h, screen.h);
  if (spot.y + spot.h + gap + card.h + 12 <= screen.h) return { x: midX, y: spot.y + spot.h + gap }; if (spot.y - gap - card.h >= 12) return { x: midX, y: spot.y - gap - card.h };
  if (spot.x + spot.w + gap + card.w + 12 <= screen.w) return { x: spot.x + spot.w + gap, y: midY }; if (spot.x - gap - card.w >= 12) return { x: spot.x - gap - card.w, y: midY };
  return { x: (screen.w - card.w) / 2, y: screen.h - card.h - 12 };
}
export const tourRow = h`<div class="setting"><div><b>Guided tour</b><p>See what each part is for. It takes about a minute.</p></div><button class="btn small" type="button" data-tour>Start the tour</button></div>`;

/**
 * steps: [{ title, text, on, at }]. `on` is a selector, or several to try in order. `at` is the page to open first, such as '#/trends'.
 * `press` is something to click first if the target isn't showing, such as a note in a list.
 * A step whose target isn't on the screen is left out, so one list does for phones and computers.
 */
export function setupTour({ key, name, steps, when = '#app > *' }) {
  let live = false; const flag = `${key}.tour`; const seen = () => { try { return localStorage[flag]; } catch { return 'yes'; } }; const saw = () => { try { localStorage[flag] = 'yes'; } catch { /* it will be offered again */ } };
  const visit = (hash) => { if (location.hash === hash || (hash === '#/' && !location.hash)) return false; history.pushState(null, '', hash); dispatchEvent(new PopStateEvent('popstate')); return true; };
  async function start() {
    if (live) return; live = true; saw(); $('.tour-offer')?.remove(); $$('dialog[open]').forEach((d) => d.close()); const from = location.hash || '#/'; const back = document.activeElement; const app = $('#app');
    const el = document.createElement('div'); el.className = 'tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `Tour of ${name}`); render(el, h`<div class="tour-spot"></div><div class="tour-card"></div>`); document.body.append(el); app.inert = true; const card = $('.tour-card', el); const spot = $('.tour-spot', el); let i = -1; let target = null; let busy = false;
    const lay = () => { const r = target?.getBoundingClientRect(); const p = 6; const s = r && { x: Math.max(4, r.x - p), y: Math.max(4, r.y - p), w: Math.min(innerWidth - 8, r.width + p * 2), h: Math.min(innerHeight - 8, r.height + p * 2) }; if (s) { s.w = Math.min(s.w, innerWidth - 4 - s.x); s.h = Math.min(s.h, innerHeight - 4 - s.y); } spot.classList.toggle('none', !s); Object.assign(spot.style, s ? { left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` } : { left: '50%', top: '50%', width: '0', height: '0' }); const at = place(s, { w: card.offsetWidth, h: card.offsetHeight }, { w: innerWidth, h: innerHeight }); Object.assign(card.style, { left: `${at.x}px`, top: `${at.y}px` }); };
    const stop = () => { if (!live) return; live = false; app.inert = false; el.remove(); removeEventListener('keydown', keys, true); removeEventListener('resize', lay); if (location.hash !== from) visit(from); back?.isConnected && back.focus?.(); };
    async function show(n, way = 1) {
      if (busy) return; busy = true; let step;
      for (; ; n += way) { step = steps[n]; if (!step) { busy = false; if (n >= steps.length) stop(); return; } if (!step.press && visit(step.at || from)) await pause(60); if (step.press && !find(step.on)) { find(step.press)?.click(); await pause(60); } target = null; for (let k = 0; step.on && k < 12 && !target; k++) { target = find(step.on); if (!target) await pause(50); } if (!live) return; if (target || !step.on) break; }
      i = n; target?.scrollIntoView({ block: target.offsetHeight > innerHeight * 0.6 ? 'start' : 'center', behavior: 'instant' }); if (target) await pause(30); const last = !steps[i + 1];
      render(card, h`<h2>${step.title}</h2><p>${step.text}</p><div class="tour-bar" role="progressbar" aria-label="Tour" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="${i + 1}"><i style="width:${((i + 1) / steps.length) * 100}%"></i></div><div class="row"><button class="btn small quiet" type="button" data-go="stop">${last ? '' : 'Skip the tour'}</button><span class="grow"></span>${i ? h`<button class="btn small" type="button" data-go="back">Back</button>` : ''}<button class="btn small primary" type="button" data-go="next">${last ? 'Done' : 'Next'}</button></div>`); if (last) $('[data-go=stop]', card).hidden = true;
      app.inert = true; lay(); $('[data-go=next]', card).focus({ preventScroll: true }); busy = false;
    }
    // Nothing typed here should reach the app underneath.
    const keys = (e) => { if (e.key === 'Tab') { const l = $$('button', card).filter((b) => !b.hidden); const at = l.indexOf(document.activeElement); e.preventDefault(); l[(at + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus(); } e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); stop(); } if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft' && i) show(i - 1, -1); };
    addEventListener('keydown', keys, true); addEventListener('resize', lay); card.addEventListener('click', (e) => { const g = e.target.closest('[data-go]')?.dataset.go; if (g === 'stop') stop(); if (g === 'next') show(i + 1); if (g === 'back') show(i - 1, -1); }); await show(0);
  }
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-tour]')) { e.preventDefault(); start(); } });
  if (!seen()) { const wait = setInterval(() => {
    if (seen()) { clearInterval(wait); return; } if (!find(when) || $('dialog[open]')) return; clearInterval(wait); const el = document.createElement('aside'); el.className = 'tour-offer'; el.setAttribute('aria-label', 'Tour');
    render(el, h`<b>New to ${name}?</b><p>Take a one-minute tour of what everything does.</p><div class="row"><button class="btn small primary" type="button" data-tour>Show me round</button><button class="btn small quiet" type="button" data-no>Not now</button></div>`); $('[data-no]', el).addEventListener('click', () => { saw(); el.remove(); }); document.body.append(el);
  }, 700); }
  return { start };
}
