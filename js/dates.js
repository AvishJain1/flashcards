// Date helpers. Days are 'YYYY-MM-DD' strings in local time.

export const pad = (n) => String(n).padStart(2, '0');
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const todayKey = (now = new Date()) => toKey(now);
export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}
export const diffDays = (a, b) => Math.round((fromKey(a) - fromKey(b)) / 86400000);
export function startOfWeek(key, weekStartsOn = 1) {
  return addDays(key, -((fromKey(key).getDay() - weekStartsOn + 7) % 7));
}
export const fmtDate = (key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => fromKey(key).toLocaleDateString(undefined, opts);
export function prettyDate(key, today = todayKey()) {
  const diff = diffDays(key, today);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return fmtDate(key, sameYear ? undefined : { day: 'numeric', month: 'short', year: 'numeric' });
}
/** Days in a row, ending today or yesterday, that appear in `days`. */
export function streak(days, today = todayKey()) {
  const set = new Set(days);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}
export const fmtClock = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const hrs = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return hrs ? `${hrs}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};
export const fmtMinutes = (min) => {
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
};
