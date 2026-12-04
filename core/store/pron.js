/* Pronunciation results. Every checked attempt updates two tallies kept in
   the existing `meta` store (so they travel in backups like the rest of the
   learner's data, with no schema change):

     { id: 'pron:v1', value: {
         sounds: { '<key>': { n, ok, last } },      // per sound: attempts, successes, last time
         items:  { '<item id>': { n, best, last, at } } } }

   A "sound" is whatever the language pack scores: a tone, small っ, long
   vowels, an initial such as zh. The keys are the pack's; its soundLabel()
   turns them into words. weakSounds() ranks them so the practice drill and
   the Speak screen can bring the weak ones back. */
import { db } from './db.js';

const ID = 'pron:v1';
const MAX_ITEMS = 400;

async function read() {
  const row = await db.get('meta', ID);
  const v = row?.value;
  return { sounds: v?.sounds || {}, items: v?.items || {} };
}

/** Pure: fold one attempt into the tallies. Exported for tests. */
export function applyAttempt(state, { itemId = null, score = null, sounds = [] }, now = Date.now()) {
  const next = { sounds: { ...state.sounds }, items: { ...state.items } };
  for (const s of sounds) {
    if (!s || !s.key || typeof s.ok !== 'boolean') continue;
    const cur = next.sounds[s.key] || { n: 0, ok: 0, last: 0, recent: [] };
    const recent = [...(cur.recent || []), s.ok ? 1 : 0].slice(-12);
    next.sounds[s.key] = { n: cur.n + 1, ok: cur.ok + (s.ok ? 1 : 0), last: now, recent };
  }
  if (itemId && typeof score === 'number') {
    const cur = next.items[itemId] || { n: 0, best: 0, last: 0, at: 0 };
    next.items[itemId] = { n: cur.n + 1, best: Math.max(cur.best, score), last: score, at: now };
    const ids = Object.keys(next.items);
    if (ids.length > MAX_ITEMS) {
      ids.sort((a, b) => next.items[a].at - next.items[b].at).slice(0, ids.length - MAX_ITEMS).forEach((id) => { delete next.items[id]; });
    }
  }
  return next;
}

/**
 * Pure: sounds worth practising, weakest first. A sound counts once it has
 * been tried `minTries` times; "weak" is a recent success rate under `below`.
 * Returns [{ key, n, ok, rate }].
 */
export function rankWeak(state, { minTries = 3, below = 0.8, limit = 6 } = {}) {
  const out = [];
  for (const [key, s] of Object.entries(state.sounds || {})) {
    const recent = s.recent && s.recent.length ? s.recent : null;
    const n = recent ? recent.length : s.n;
    if (n < minTries) continue;
    const rate = recent ? recent.reduce((a, b) => a + b, 0) / recent.length : s.ok / s.n;
    if (rate < below) out.push({ key, n: s.n, ok: s.ok, rate });
  }
  return out.sort((a, b) => a.rate - b.rate || b.n - a.n).slice(0, limit);
}

/** Record one attempt: { itemId, score (0-100 or null), sounds: [{ key, ok }] }. */
export async function recordAttempt(attempt) {
  try {
    const next = applyAttempt(await read(), attempt);
    await db.put('meta', { id: ID, value: next });
    return next;
  } catch (err) { console.warn('Pronunciation result was not saved', err); return null; }
}

export async function pronState() { return read(); }
export async function weakSounds(opts) { return rankWeak(await read(), opts); }
export async function itemScore(id) { return (await read()).items[id] || null; }
export async function clearPron() { await db.remove('meta', ID); }
