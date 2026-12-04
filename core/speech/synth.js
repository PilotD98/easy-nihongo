/* Synthetic test signals: voiced "syllables" with a chosen pitch path, plus
   silence and noise. Used by the node tests and by the browser test that
   feeds a fake microphone; not loaded by the apps themselves. */

/**
 * synth([{ ms, from, to, via?, amp? } | { ms, silence: true }], sampleRate)
 * Each voiced piece glides from `from` Hz to `to` Hz (through `via` at the
 * midpoint when given) with a few harmonics, like a vowel.
 */
export function synth(pieces, sampleRate = 16000, { noise = 0 } = {}) {
  const total = pieces.reduce((n, p) => n + Math.round((p.ms / 1000) * sampleRate), 0);
  const out = new Float32Array(total);
  let pos = 0, phase = 0, seed = 12345;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  for (const p of pieces) {
    const n = Math.round((p.ms / 1000) * sampleRate);
    for (let i = 0; i < n; i++) {
      let v = 0;
      if (!p.silence) {
        const x = n > 1 ? i / (n - 1) : 0;
        const f = p.via ? (x < 0.5 ? p.from + (p.via - p.from) * (x * 2) : p.via + (p.to - p.via) * ((x - 0.5) * 2)) : p.from + (p.to - p.from) * x;
        phase += (2 * Math.PI * f) / sampleRate;
        const env = Math.min(1, i / (0.01 * sampleRate), (n - i) / (0.01 * sampleRate));
        v = (p.amp ?? 0.4) * env * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)) / 1.75;
      }
      out[pos + i] = v + (noise ? noise * rand() * 2 : 0);
    }
    pos += n;
  }
  return out;
}

/** Hz that is `semitones` above (or below) `base`. */
export function st(base, semitones) { return base * 2 ** (semitones / 12); }
