/* Japanese pitch accent and special mora, for speaking feedback. Pure functions;
   core/speech supplies the measured pitch.

   Tokyo-standard accent as NHK/OJAD number it: 0 = heiban (low first mora,
   then high and it stays high), n = the pitch drops after mora n
   (1 = atamadaka, last mora = odaka, in between = nakadaka). */
import { toMora, vowelOf } from './mora.js';

/** High (true) / low (false) for each mora of a word with `count` mora and accent `accent`. */
export function pitchPattern(count, accent) {
  const out = [];
  for (let i = 1; i <= count; i++) {
    if (accent === 0) out.push(i >= 2);
    else if (accent === 1) out.push(i === 1);
    else out.push(i >= 2 && i <= accent);
  }
  if (count === 1) out[0] = accent === 1;
  return out;
}

/**
 * Where the pitch drops in a measured word.
 * `levels`: one value per mora in semitones (null where the mora had no
 * pitch: small っ, a devoiced vowel). A step down of at least `drop`
 * semitones between neighbouring voiced mora, beyond the gentle downward drift
 * every sentence has, counts as the accent; the biggest such step wins.
 * Returns { accent (0 = no drop heard), size (semitones of the drop), voiced }.
 */
export function heardAccent(levels, { drop = 2, drift = 0.4 } = {}) {
  let prev = null, prevIdx = -1, best = { accent: 0, size: 0 };
  let voiced = 0;
  levels.forEach((v, i) => {
    if (v == null) return;
    voiced++;
    if (prev != null) {
      const step = v - prev + drift * (i - prevIdx);
      if (step <= -drop && -step > best.size) best = { accent: prevIdx + 1, size: -step };
    }
    prev = v; prevIdx = i;
  });
  return { ...best, voiced };
}

/**
 * Compare a measured word with its dictionary accent.
 * Returns { ok, close, heard, expected, judged, reason }:
 *   ok     the drop is where it should be (odaka said alone sounds like heiban, so no drop is accepted for it);
 *   close  the drop is one mora away (mora boundaries are estimated, so this is not called wrong outright);
 *   judged false when too little of the word had a pitch to say anything.
 */
export function judgeAccent(levels, expected) {
  const n = levels.length;
  const h = heardAccent(levels);
  if (n < 2) return { ok: null, close: false, heard: null, expected, judged: false, reason: 'one-mora' };
  if (h.voiced < Math.max(2, Math.ceil(n * 0.6))) return { ok: null, close: false, heard: null, expected, judged: false, reason: 'unvoiced' };
  const ok = h.accent === expected || (expected === n && h.accent === 0);
  const close = !ok && expected > 0 && h.accent > 0 && Math.abs(h.accent - expected) === 1;
  return { ok, close, heard: h.accent, expected, judged: true, reason: '' };
}

/**
 * The special beats of a phrase, one entry per mora:
 * 'sokuon' (small っ), 'n' (ん), 'long' (ー, or a vowel mora that lengthens the
 * one before it: おかあさん, せんせい, こうこう), 'yoon' (きゃ), 'r' (ら row), or null.
 */
export function moraKinds(text) {
  const mora = Array.isArray(text) ? text : toMora(text);
  return mora.map((m, i) => {
    if (m === 'っ') return 'sokuon';
    if (m === 'ん') return 'n';
    if (m === 'ー') return 'long';
    const prev = mora[i - 1];
    if (prev && 'あいうえお'.includes(m)) {
      const pv = vowelOf(prev), v = vowelOf(m);
      if (pv && (pv === v || (pv === 'o' && v === 'u') || (pv === 'e' && v === 'i'))) return 'long';
    }
    if (m.length === 2) return 'yoon';
    if (/^[らりるれろ]/.test(m)) return 'r';
    return null;
  });
}
