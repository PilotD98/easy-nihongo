/* Easy Nihongo pronunciation adapter for the shared coach (core/views/pron-coach.js).
   - Sounds: the recogniser's text is read back to kana and compared with the
     target beat by beat (engine/mora.js); long vowels, small っ and ん are
     tallied separately so the weak ones come back in practice.
   - Pitch accent: for words that carry an accent number, the recording's pitch
     is cut into mora and the place where it drops is compared with the
     dictionary accent (engine/accent.js). Phrases without accent data get
     their pitch line drawn but no pitch score.
   Mora boundaries are estimated by dividing the word evenly (Japanese is
   mora-timed), so a drop one mora off is reported as "close", not "wrong". */
import { toMora, bestOf } from '../engine/mora.js';
import { readingDict, toKanaReading } from '../engine/speech-text.js';
import { pitchPattern, judgeAccent, moraKinds } from '../engine/accent.js';
import { speakerRange, segmentUnits, unitLevel, innerGaps } from '../../core/speech/contour.js';
import { h } from '../../core/ui/dom.js';

const SLOT = /\[[^\]]+\]/g;
const MAX_PITCH_MORA = 7;       // longer words: even division is too rough to place a drop
const LABELS = {
  sokuon: 'Small っ (the one-beat stop)', n: 'ん as a full beat', long: 'Long vowels (two beats)',
  yoon: 'きゃ・しゅ・ちょ sounds (one beat)', r: 'The ら-row tap', pitch: 'Pitch accent'
};

/** Build a coach target from a speaking step or a kana-stage word. */
export function targetFor(item, { dict = null } = {}) {
  const text = item.jp;
  const plain = String(text || '').replace(SLOT, '');
  const mora = toMora(plain);
  const pitch = typeof item.pitch === 'number' && !/[\s。、]/.test(plain) && !SLOT.test(text) ? item.pitch : null;
  return {
    id: item.id,
    text,
    reading: item.romaji || '',
    meaning: item.en || item.meaning || '',
    speak: { text, opts: { romaji: item.romaji, kanji: item.alt?.[0] || null } },
    mora, kinds: moraKinds(mora), pitch,
    hasSlots: SLOT.test(text),
    dict: dict || readingDict([{ kanji: item.alt, kana: text }])
  };
}

/** Progress keys for the special beats an alignment exercised. */
export function soundsOf(ops) {
  const target = ops.filter((o) => o.t && o.t !== '*' && (o.type === 'match' || o.type === 'sub' || o.type === 'del'));
  const kinds = moraKinds(target.map((o) => o.t));
  return target.map((o, i) => (kinds[i] ? { key: kinds[i], ok: o.type === 'match' } : null)).filter(Boolean);
}

export function scoreTranscript(target, alternatives) {
  const best = bestOf(target.text, alternatives.map((a) => toKanaReading(a, target.dict)));
  if (!best) return null;
  const chips = [];
  for (const o of best.ops) {
    if (o.type === 'match') chips.push({ text: o.t, state: 'ok' });
    else if (o.type === 'sub') chips.push({ text: o.t, sub: o.s, state: 'bad', title: `heard ${o.s}` });
    else if (o.type === 'del') chips.push({ text: o.t, state: 'missing', title: 'missing' });
    else if (o.type === 'wild') chips.push({ text: o.s, state: 'wild' });
    else if (o.type === 'ins') chips.push({ text: o.s, state: 'extra', title: 'extra' });
  }
  const sounds = soundsOf(best.ops);
  const tally = {};
  for (const s of sounds) { const c = tally[s.key] || (tally[s.key] = [0, 0]); c[1]++; if (s.ok) c[0]++; }
  const summary = Object.entries(tally).map(([k, [ok, n]]) => `${{ sokuon: 'small っ', n: 'ん', long: 'long vowels', yoon: 'きゃ-type beats', r: 'ら-row' }[k]} ${ok}/${n}`).join(' · ');
  return {
    score: best.score,
    heard: best.transcript,
    chips,
    tips: best.tips,
    note: [summary, best.saidHasKanji ? 'Part of this came back in kanji the app could not read, so those beats could not be compared.' : ''].filter(Boolean).join(' '),
    sounds
  };
}

const toLevel = (st) => Math.max(0.8, Math.min(5.2, 3 + st / 2));

export function scoreProsody(target, track) {
  const mora = target.mora || [];
  const n = mora.length;
  if (!n || target.hasSlots) return null;
  const seg = segmentUnits(track, n, { mode: 'even' });
  if (!seg) return null;
  const ref = speakerRange(track).median;
  const levels = seg.units.map((u) => unitLevel(track, u, ref));
  const notes = [], tips = [], sounds = [];

  // Small っ should leave a silent beat. Only its absence can be heard here, and only roughly.
  const stops = target.kinds.filter((k) => k === 'sokuon').length;
  if (stops) {
    const gaps = innerGaps(track, { minMs: 90 }).length;
    if (gaps < stops) { tips.push('Small っ: no pause was heard. Stop the sound for one full beat before the next consonant.'); sounds.push({ key: 'sokuon', ok: false }); }
  }

  if (target.pitch == null) {
    // No accent data for this line: show the learner's pitch, judge nothing.
    const few = n <= 14;
    return {
      kind: 'pitch', confident: false, score: null,
      reason: 'There is no pitch-accent data for this phrase, so the line below is only your own pitch. Compare it by ear with the model voice.',
      units: few ? mora.map((m, i) => ({ label: m, target: null, heard: levels[i] == null ? null : [toLevel(levels[i])], state: 'unknown' })) : [],
      continuous: true, tips, notes, sounds
    };
  }

  const pattern = pitchPattern(n, target.pitch);
  const j = judgeAccent(levels, target.pitch);
  const units = mora.map((m, i) => ({ label: m, target: [pattern[i] ? 4 : 2], heard: levels[i] == null ? null : [toLevel(levels[i])], state: 'unknown' }));
  let confident = j.judged, reason = '';
  if (!j.judged) reason = j.reason === 'one-mora' ? 'A one-beat word has no pitch movement to hear on its own.' : 'Too little of the recording had a clear pitch.';
  else if (n > MAX_PITCH_MORA) { confident = false; reason = `With ${n} beats the app cannot place the pitch drop reliably. The line shows your pitch.`; }
  let score = null;
  if (j.judged) {
    score = j.ok ? 100 : j.close ? 60 : 25;
    const where = (a) => (a === 0 ? 'no drop (flat)' : `a drop after beat ${a} (${mora[a - 1]})`);
    if (!j.ok) {
      const at = Math.max(j.heard, j.expected) - 1;
      if (units[at]) units[at].state = 'bad';
      tips.push(`Pitch accent: this word has ${where(j.expected)}; yours had ${where(j.heard)}.${j.close ? ' That is one beat away, which is within what this check can tell apart, so listen back to be sure.' : ''}`);
      if (j.expected === 0) tips.push('Flat (heiban) words start low, step up on the second beat and stay up. Do not let the end fall.');
      else if (j.expected === 1) tips.push('Head-high words start high on the first beat and fall straight away.');
    } else units.forEach((u) => { if (u.heard) u.state = 'ok'; });
    sounds.push({ key: 'pitch', ok: j.ok });
    if (j.ok && target.pitch === n && n > 1) notes.push('This word drops after its last beat, which you only hear when a particle follows (try it with が).');
  }
  return { kind: 'pitch', confident, reason, score, even: confident, units, continuous: true, tips, notes, sounds };
}

export function soundLabel(key) { return LABELS[key] || key; }

/** The phrase in kana with its romaji underneath (the coach shows the meaning). */
export function renderTarget(target) {
  return h('span', null, h('span', { class: 'jp', lang: 'ja' }, target.text), target.reading ? h('span', { class: 'muted small', style: { display: 'block' } }, target.reading) : null);
}

let poolCache = null;
/** Everything that can be practised now: kana-stage words that carry a pitch accent, and the lines of unlocked speaking sets. */
export function pool() {
  if (!poolCache) {
    poolCache = (async () => {
      const [{ speakingMenu, stepsFor }, kana] = await Promise.all([import('../content/speaking.js'), import('../content/kana.js')]);
      const out = [], seen = new Set();
      const add = (item, dict) => {
        if (!item.id || seen.has(item.id) || !item.jp) return;
        const target = targetFor(item, { dict });
        if (target.hasSlots || !target.mora.length || target.mora.length > 16) return;
        seen.add(item.id);
        const keys = new Set(target.kinds.filter(Boolean));
        if (target.pitch != null) keys.add('pitch');
        out.push({ target, sounds: [...keys] });
      };
      // Words from kana groups already passed (plus the first group, so a new learner has something to say).
      const levels = await kana.loadAllKana().catch(() => ({}));
      for (const [levelId, k] of Object.entries(levels)) {
        if (!(await kana.isUnlocked(levelId).catch(() => false))) continue;
        const passed = await kana.passedGroups(levelId).catch(() => new Set());
        const groups = k.data?.groups || k.groups || [];
        groups.forEach((g, gi) => { if (passed.has(g.id) || (levelId === 'kana' && gi === 0)) for (const w of g.words || []) if (typeof w.pitch === 'number') add(w); });
      }
      const menu = await speakingMenu().catch(() => ({}));
      for (const sets of Object.values(menu)) {
        for (const set of sets) {
          if (!set.unlocked) continue;
          const steps = stepsFor(set);
          const dict = readingDict(steps.flatMap((s) => [{ kanji: s.alt, kana: s.jp }, s.q ? { kanji: s.qAlt, kana: s.q } : null]).filter(Boolean));
          for (const s of steps) if (s.kind !== 'listen') add(s, dict);
        }
      }
      return out;
    })();
    poolCache.catch(() => { poolCache = null; });
  }
  return poolCache;
}
