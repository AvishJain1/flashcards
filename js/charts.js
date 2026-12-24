// Bar and line charts as SVG, with hover values and a table for anyone who can't use the picture.
import { h, render, $ } from './ui.js';

function niceTicks(lo, hi, n = 4, whole = false) {
  const span = hi - lo || Math.abs(hi) || 1;
  const rough = span / n;
  const p = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= rough);
  if (whole) step = Math.max(1, Math.ceil(step));
  const ticks = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

/**
 * Draw a chart into `el`. rows: [{ label, value, tip }].
 * type 'bar' starts at zero; type 'line' fits the values. `at` (0 to 1) places line points by date.
 */
export function chart(el, { type = 'bar', rows, label, fmt = String, height = 190, whole = false, target = null }) {
  if (!rows.length) return;
  const W = Math.max(260, el.clientWidth || 600);
  const H = height;
  const vals = rows.map((r) => r.value).concat(target ?? []);
  const ticks = niceTicks(type === 'bar' ? Math.min(0, ...vals) : Math.min(...vals), Math.max(...vals, type === 'bar' ? 1e-9 : -Infinity), 3, whole);
  const [lo, hi] = [ticks[0], ticks.at(-1)];
  const L = Math.max(...ticks.map((t) => fmt(t).length)) * 7.4 + 12;
  const [T, B, R] = [10, 26, 10];
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const slot = (W - L - R) / rows.length;
  const x = (i) => (type === 'line' && rows[i].at != null ? L + 8 + (W - L - R - 16) * rows[i].at : L + slot * (i + 0.5));
  const every = Math.ceil(Math.max(...rows.map((r) => String(r.label).length)) * 7.6 / slot) || 1;
  const bw = Math.min(28, Math.max(2, slot - Math.max(2, slot * 0.3)));
  let last = -99;
  const labels = rows.map((r, i) => {
    const half = String(r.label).length * 3.6;
    const cx = Math.min(W - half - 2, Math.max(half, x(i)));
    const show = type === 'line' ? cx - half > last + 10 : i % every === 0;
    if (!show || !r.label) return '';
    last = cx + half;
    return h`<text x="${cx}" y="${H - 7}" text-anchor="middle">${r.label}</text>`;
  });
  const bar = (r, i) => {
    if (!r.value) return '';
    const top = y(Math.max(0, r.value)); const bottom = y(Math.min(0, r.value));
    const rad = Math.min(4, bw / 2, bottom - top);
    return h`<path class="bar" data-i="${i}" d="M${x(i) - bw / 2} ${bottom}V${top + rad}q0 ${-rad} ${rad} ${-rad}h${bw - 2 * rad}q${rad} 0 ${rad} ${rad}V${bottom}z"/>`;
  };
  render(el, h`<figure class="chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">
      ${ticks.map((t) => h`<line class="${t === 0 ? 'base' : 'gridline'}" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`)}
      ${type === 'bar' ? rows.map(bar) : h`<polyline points="${rows.map((r, i) => `${x(i)},${y(r.value)}`).join(' ')}"/>${rows.length < 40 ? rows.map((r, i) => h`<circle data-i="${i}" cx="${x(i)}" cy="${y(r.value)}" r="4"/>`) : ''}`}
      ${target != null ? h`<line class="target" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/>` : ''}
      ${labels}</svg><div class="tip" hidden></div>
    <details><summary>Show as a table</summary><table><tbody>${rows.filter((r) => r.value).map((r) => h`<tr><th scope="row">${r.tip || r.label}</th><td>${fmt(r.value)}</td></tr>`)}</tbody></table></details></figure>`);
  const svg = $('svg', el);
  const tip = $('.tip', el);
  const show = (e) => {
    const px = (e.clientX - svg.getBoundingClientRect().left) * (W / svg.clientWidth);
    let i = 0;
    rows.forEach((_, k) => { if (Math.abs(x(k) - px) < Math.abs(x(i) - px)) i = k; });
    svg.querySelectorAll('[data-i]').forEach((m) => m.classList.toggle('on', +m.dataset.i === i));
    tip.hidden = false;
    render(tip, h`<b>${fmt(rows[i].value)}</b> ${rows[i].tip || rows[i].label}`);
    const w = tip.offsetWidth;
    tip.style.left = `${Math.min(W - w, Math.max(0, x(i) - w / 2))}px`;
    tip.style.top = `${Math.max(-6, y(Math.max(rows[i].value, lo)) - 40)}px`;
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; svg.querySelectorAll('.on').forEach((m) => m.classList.remove('on')); });
}
