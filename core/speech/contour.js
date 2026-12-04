/* Working with a pitch track (see f0.js): semitones, the speaker's own range,
   cutting the track into units (syllables or mora) and describing the shape
   of each piece. Pure functions; the language packs build tone and
   pitch-accent judgements on top of these. */

export function hzToSemitones(f, ref) { return 12 * Math.log2(f / ref); }

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[i];
}

/**
 * The speaker's pitch in this recording: median (Hz) and the 5th..95th
 * percentile span in semitones. Tones are judged relative to this, never in
 * absolute Hz, so low and high voices are treated alike.
 */
export function speakerRange(track) {
  const v = Array.from(track.f0).filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return { median: 0, low: 0, high: 0, span: 0 };
  const med = percentile(v, 0.5);
  const low = hzToSemitones(percentile(v, 0.05), med), high = hzToSemitones(percentile(v, 0.95), med);
  return { median: med, low, high, span: high - low };
}

/** Voiced stretches as [{ start, end }] frame ranges (end exclusive); gaps up to bridgeMs are joined. */
export function voicedRuns(track, { bridgeMs = 40, minMs = 40 } = {}) {
  const bridge = Math.round(bridgeMs / 1000 / track.hop), min = Math.round(minMs / 1000 / track.hop);
  const runs = [];
  let start = -1, gap = 0;
  for (let k = 0; k <= track.f0.length; k++) {
    const voiced = k < track.f0.length && track.f0[k] > 0;
    if (voiced) { if (start < 0) start = k; gap = 0; }
    else if (start >= 0) {
      gap++;
      if (gap > bridge || k === track.f0.length) { const end = k - gap + 1; if (end - start >= min) runs.push({ start, end }); start = -1; gap = 0; }
    }
  }
  return runs;
}

/** First and last voiced frame: the stretch that holds the speech. */
export function speechSpan(track) {
  let first = -1, last = -1;
  for (let k = 0; k < track.f0.length; k++) if (track.f0[k] > 0) { if (first < 0) first = k; last = k; }
  return first < 0 ? null : { start: first, end: last + 1 };
}

/**
 * Cut the speech into `n` units (syllables or mora). Returns
 * { units: [{ start, end }], method } or null when there is no speech.
 *   'runs'    the voiced stretches line up one-to-one with the units (clear
 *             pauses or voiceless consonants between them): the boundaries are real;
 *   'mixed'   fewer stretches than units: each stretch is shared out between
 *             the units it probably holds, in proportion to its length;
 *   'merged'  more stretches than units: the closest neighbours are joined;
 *   'even'    the span from first to last voiced frame divided by `weights`
 *             (default equal). Use mode 'even' for mora-timed speech, where a
 *             silent beat (small っ) is a unit of its own.
 * Every method but 'runs' is an estimate; callers lower their confidence.
 */
export function segmentUnits(track, n, { weights = null, mode = 'auto' } = {}) {
  const span = speechSpan(track);
  if (!span || n < 1) return null;
  const runs = voicedRuns(track);
  if (mode === 'auto' && runs.length) {
    if (n === 1) return { units: [{ start: runs[0].start, end: runs[runs.length - 1].end }], method: 'runs' };
    if (runs.length === n) return { units: runs, method: 'runs' };
    if (runs.length < n) {
      // Share the n units between the runs by length (every run holds at least one).
      const lens = runs.map((r) => r.end - r.start);
      const total = lens.reduce((a, b) => a + b, 0);
      const counts = lens.map(() => 1);
      let left = n - runs.length;
      while (left > 0) {
        let best = 0;
        for (let i = 1; i < runs.length; i++) if (lens[i] / counts[i] > lens[best] / counts[best]) best = i;
        counts[best] += 1; left -= 1;
      }
      void total;
      const units = [];
      runs.forEach((r, i) => {
        for (let k = 0; k < counts[i]; k++) {
          const start = r.start + Math.round(((r.end - r.start) * k) / counts[i]);
          const end = r.start + Math.round(((r.end - r.start) * (k + 1)) / counts[i]);
          units.push({ start, end: Math.max(end, start + 1) });
        }
      });
      return { units, method: 'mixed' };
    }
    // More runs than units: join the neighbours with the smallest gap until they match.
    const merged = runs.map((r) => ({ ...r }));
    while (merged.length > n) {
      let best = 0;
      for (let i = 1; i < merged.length - 1; i++) if (merged[i + 1].start - merged[i].end < merged[best + 1].start - merged[best].end) best = i;
      merged.splice(best, 2, { start: merged[best].start, end: merged[best + 1].end });
    }
    return { units: merged, method: 'merged' };
  }
  const w = weights && weights.length === n ? weights : new Array(n).fill(1);
  const total = w.reduce((a, b) => a + b, 0);
  const units = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const start = span.start + Math.round(((span.end - span.start) * acc) / total);
    acc += w[i];
    const end = span.start + Math.round(((span.end - span.start) * acc) / total);
    units.push({ start, end: Math.max(end, start + 1) });
  }
  return { units, method: 'even' };
}

/**
 * The pitch contour of one unit, in semitones relative to `refHz`, resampled
 * to `points` values. Returns { values, coverage, frames } or null when fewer
 * than 3 voiced frames fall inside the unit. The first and last 10% of the
 * unit are trimmed: pitch is unreliable where a consonant meets the vowel.
 */
export function unitContour(track, unit, refHz, points = 8) {
  const len = unit.end - unit.start;
  const trim = len >= 10 ? Math.floor(len * 0.1) : 0;
  const xs = [], ys = [];
  for (let k = unit.start + trim; k < unit.end - trim; k++) {
    if (track.f0[k] > 0) { xs.push(k); ys.push(hzToSemitones(track.f0[k], refHz)); }
  }
  if (xs.length < 3) return null;
  const values = [];
  const x0 = xs[0], x1 = xs[xs.length - 1];
  for (let p = 0; p < points; p++) {
    const x = x0 + ((x1 - x0) * p) / (points - 1);
    let j = 0;
    while (j < xs.length - 2 && xs[j + 1] < x) j++;
    const xa = xs[j], xb = xs[j + 1];
    const tt = xb === xa ? 0 : Math.min(1, Math.max(0, (x - xa) / (xb - xa)));
    values.push(ys[j] + (ys[j + 1] - ys[j]) * tt);
  }
  return { values: smooth(values), coverage: xs.length / Math.max(1, len - 2 * trim), frames: xs.length };
}

function smooth(v) {
  if (v.length < 3) return v;
  return v.map((x, i) => (i === 0 ? (2 * x + v[1]) / 3 : i === v.length - 1 ? (v[i - 1] + 2 * x) / 3 : (v[i - 1] + x + v[i + 1]) / 3));
}

/** Shape of a contour: where it starts and ends, its mean, its lowest point and where that is (0..1). */
export function shape(values) {
  const n = values.length;
  const k = Math.max(1, Math.round(n / 4));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const start = avg(values.slice(0, k)), end = avg(values.slice(n - k));
  let min = Infinity, minAt = 0, max = -Infinity;
  values.forEach((v, i) => { if (v < min) { min = v; minAt = i; } if (v > max) max = v; });
  return { start, end, mean: avg(values), min, max, minPos: n > 1 ? minAt / (n - 1) : 0, rise: end - start, range: max - min };
}

/** Median pitch of a unit in semitones relative to refHz, or null when it has under 2 voiced frames. */
export function unitLevel(track, unit, refHz) {
  const v = [];
  for (let k = unit.start; k < unit.end; k++) if (track.f0[k] > 0) v.push(hzToSemitones(track.f0[k], refHz));
  if (v.length < 2) return null;
  v.sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/** Silent or unvoiced gaps inside the speech, as [{ start, end, ms }] (for example the stop of a small っ). */
export function innerGaps(track, { minMs = 60 } = {}) {
  const span = speechSpan(track);
  if (!span) return [];
  const gaps = [];
  let start = -1;
  for (let k = span.start; k < span.end; k++) {
    if (!(track.f0[k] > 0)) { if (start < 0) start = k; }
    else if (start >= 0) { const ms = (k - start) * track.hop * 1000; if (ms >= minMs) gaps.push({ start, end: k, ms }); start = -1; }
  }
  return gaps;
}
