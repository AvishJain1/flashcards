// Scheduling with FSRS (Free Spaced Repetition Scheduler), version 4.5.
// Each card has a stability (days until recall drops to 90%) and a difficulty (1 to 10).
// Algorithm: https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm

const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
const FACTOR = 19 / 81;
const DECAY = -0.5;
export const DAY = 86400000;
const MIN = 60000;
export const AGAIN = 1; export const HARD = 2; export const GOOD = 3; export const EASY = 4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const newCard = () => ({ state: 'new', due: 0, s: 0, d: 0, step: 0, reps: 0, lapses: 0, last: 0 });

/** Chance of remembering after `days`, given stability `s`. */
export const recall = (days, s) => (1 + (FACTOR * days) / s) ** DECAY;
/** Days until the chance of remembering falls to `target`. */
export const interval = (s, target = 0.9) => clamp(Math.round((s / FACTOR) * (target ** (1 / DECAY) - 1)), 1, 3650);

const startD = (g) => clamp(W[4] - (g - 3) * W[5], 1, 10);
const nextD = (d, g) => clamp(W[7] * startD(3) + (1 - W[7]) * (d - W[6] * (g - 3)), 1, 10);
function nextS(d, s, r, g) {
  if (g === AGAIN) return clamp(W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)), 0.1, s);
  const bonus = g === HARD ? W[15] : g === EASY ? W[16] : 1;
  return s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * bonus);
}

/** Minutes for cards still being learned: twice in one sitting before the first long gap. */
const STEPS = [1, 10];

/** Returns the card as it would be after `grade`. Never changes the card passed in. */
export function schedule(card, grade, now, target = 0.9) {
  const c = { ...card, reps: card.reps + 1, last: now };
  const days = card.last ? Math.max(0, (now - card.last) / DAY) : 0;
  if (card.state === 'new') {
    c.s = W[grade - 1];
    c.d = startD(grade);
  } else {
    // Repeats on the same day say little about long-term memory, so they move stability only a little.
    c.s = days < 0.5 && card.state !== 'review' ? clamp(card.s * [0.7, 0.9, 1.05, 1.3][grade - 1], 0.1, 3650) : nextS(card.d, card.s, recall(days, card.s), grade);
    c.d = nextD(card.d, grade);
  }
  if (card.state === 'review' && grade === AGAIN) { c.lapses += 1; c.state = 'relearn'; c.step = 1; c.due = now + STEPS[1] * MIN; return c; }
  if (card.state !== 'review' && grade < EASY) {
    const step = grade === AGAIN ? 0 : grade === HARD ? card.step : card.step + 1;
    if (step < STEPS.length) {
      c.state = card.state === 'relearn' ? 'relearn' : 'learn';
      c.step = step;
      c.due = now + (grade === HARD ? 6 : STEPS[step]) * MIN;
      return c;
    }
  }
  c.state = 'review';
  c.step = 0;
  let gap = interval(c.s, target);
  if (card.state === 'review') {
    // Keep the choices in order: Hard < Good < Easy.
    const hard = interval(nextS(card.d, card.s, recall(days, card.s), HARD), target);
    const good = Math.max(hard + 1, interval(nextS(card.d, card.s, recall(days, card.s), GOOD), target));
    gap = grade === HARD ? hard : grade === GOOD ? good : Math.max(good + 1, gap);
  }
  c.due = now + gap * DAY;
  return c;
}

export function fmtGap(ms) {
  const m = ms / MIN;
  if (m < 60) return `${Math.max(1, Math.round(m))} min`;
  const d = Math.round(ms / DAY);
  if (d < 1) return `${Math.round(m / 60)} h`;
  if (d < 31) return `${d} ${d === 1 ? 'day' : 'days'}`;
  if (d < 365) return `${(d / 30.4).toFixed(1).replace('.0', '')} mo`;
  return `${(d / 365).toFixed(1).replace('.0', '')} yr`;
}
