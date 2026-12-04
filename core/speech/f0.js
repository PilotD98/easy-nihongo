/* Fundamental-frequency (pitch) tracking in plain JavaScript.

   trackF0() runs the YIN algorithm (de Cheveigné & Kawahara, 2002) frame by
   frame over mono PCM and returns a pitch track: one F0 value per 10 ms, 0
   where the frame is unvoiced, silent or too noisy to trust. Everything here
   is pure (no Web Audio), so it runs in node tests and in the browser alike.

   Honesty note: this is a single-speaker tracker for a quiet room. Background
   speech, music or a noisy microphone give wrong or missing values; quality()
   says when a track should not be scored. */

const TARGET_RATE = 16000;

/** Decimate to about 16 kHz by averaging whole groups of samples (cheap anti-alias). */
export function downsample(samples, sampleRate, targetRate = TARGET_RATE) {
  const factor = Math.max(1, Math.floor(sampleRate / targetRate));
  if (factor === 1) return { samples, sampleRate };
  const n = Math.floor(samples.length / factor);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < factor; k++) sum += samples[i * factor + k];
    out[i] = sum / factor;
  }
  return { samples: out, sampleRate: sampleRate / factor };
}

/**
 * YIN on one frame. Returns { f0, clarity }: f0 in Hz (0 = no pitch found),
 * clarity 0..1 (1 = perfectly periodic).
 */
export function yinFrame(frame, sampleRate, { fmin = 70, fmax = 500, threshold = 0.15 } = {}) {
  const tauMin = Math.max(2, Math.floor(sampleRate / fmax));
  const tauMax = Math.min(Math.floor(frame.length / 2), Math.ceil(sampleRate / fmin));
  if (tauMax <= tauMin + 2) return { f0: 0, clarity: 0 };
  const w = frame.length - tauMax;          // integration window
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < w; i++) { const x = frame[i] - frame[i + tau]; sum += x * x; }
    d[tau] = sum;
  }
  // cumulative mean normalised difference
  const cm = new Float32Array(tauMax + 1);
  cm[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    cm[tau] = running > 0 ? (d[tau] * tau) / running : 1;
  }
  // first dip under the threshold, followed down to its local minimum
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (cm[t] < threshold) {
      while (t + 1 <= tauMax && cm[t + 1] < cm[t]) t++;
      tau = t; break;
    }
  }
  if (tau < 0) {
    // no clear dip: report the global minimum with its (low) clarity so callers can reject it
    let best = tauMin;
    for (let t = tauMin + 1; t <= tauMax; t++) if (cm[t] < cm[best]) best = t;
    return { f0: 0, clarity: Math.max(0, 1 - cm[best]) };
  }
  // parabolic interpolation around the minimum
  let refined = tau;
  if (tau > 1 && tau < tauMax) {
    const a = cm[tau - 1], b = cm[tau], c = cm[tau + 1];
    const denom = a - 2 * b + c;
    if (denom !== 0) refined = tau + (a - c) / (2 * denom);
  }
  return { f0: sampleRate / refined, clarity: Math.max(0, Math.min(1, 1 - cm[tau])) };
}

function median(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
}

/**
 * Pitch track of a whole recording.
 * Returns { hop (seconds per frame), f0: Float32Array (Hz, 0 = unvoiced),
 *           clarity: Float32Array, rms: Float32Array, duration, sampleRate }.
 */
export function trackF0(input, inputRate, { fmin = 70, fmax = 500, threshold = 0.15, hopMs = 10, winMs = 40 } = {}) {
  const { samples, sampleRate } = downsample(input, inputRate);
  const hop = Math.round((sampleRate * hopMs) / 1000);
  const win = Math.round((sampleRate * winMs) / 1000);
  const frames = samples.length >= win ? 1 + Math.floor((samples.length - win) / hop) : 0;
  const f0 = new Float32Array(frames), clarity = new Float32Array(frames), rms = new Float32Array(frames);
  for (let k = 0; k < frames; k++) {
    const start = k * hop;
    const frame = samples.subarray(start, start + win);
    let sum = 0, mean = 0;
    for (let i = 0; i < win; i++) mean += frame[i];
    mean /= win;
    for (let i = 0; i < win; i++) { const x = frame[i] - mean; sum += x * x; }
    rms[k] = Math.sqrt(sum / win);
  }
  // Loudness gate: frames more than 30 dB below the loud part of the recording are not speech.
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const loud = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
  const gate = Math.max(loud * 0.03, 1e-4);
  for (let k = 0; k < frames; k++) {
    if (rms[k] < gate) continue;
    const r = yinFrame(samples.subarray(k * hop, k * hop + win), sampleRate, { fmin, fmax, threshold });
    clarity[k] = r.clarity;
    f0[k] = r.f0 >= fmin && r.f0 <= fmax ? r.f0 : 0;
  }
  cleanTrack(f0);
  return { hop: hop / sampleRate, f0, clarity, rms, duration: samples.length / sampleRate, sampleRate };
}

/** Fix octave jumps against the local median, then drop voiced islands shorter than 30 ms. In place. */
export function cleanTrack(f0, { minRun = 3 } = {}) {
  const n = f0.length;
  const global = median(Array.from(f0));
  if (!global) return f0;
  for (let k = 0; k < n; k++) {
    if (!f0[k]) continue;
    const near = [];
    for (let j = Math.max(0, k - 5); j <= Math.min(n - 1, k + 5); j++) if (j !== k && f0[j]) near.push(f0[j]);
    const ref = near.length >= 3 ? median(near) : global;
    const ratio = f0[k] / ref;
    if (ratio > 1.8 && ratio < 2.2) f0[k] /= 2;
    else if (ratio > 0.45 && ratio < 0.56) f0[k] *= 2;
    else if (ratio > 2.2 || ratio < 0.45) f0[k] = 0;
  }
  let runStart = -1;
  for (let k = 0; k <= n; k++) {
    const voiced = k < n && f0[k] > 0;
    if (voiced && runStart < 0) runStart = k;
    if (!voiced && runStart >= 0) {
      if (k - runStart < minRun) for (let j = runStart; j < k; j++) f0[j] = 0;
      runStart = -1;
    }
  }
  return f0;
}

/**
 * Can this track be scored? Returns
 * { ok, reason ('' | 'silent' | 'short' | 'noisy' | 'clipped'), voicedMs, voicedRatio, snrDb, clarity }.
 * Callers show "couldn't hear clearly" instead of a score when ok is false.
 */
export function quality(track, input = null) {
  const n = track.f0.length;
  let voiced = 0, claritySum = 0, speech = 0, noise = 0, speechN = 0, noiseN = 0;
  let first = -1, last = -1;
  for (let k = 0; k < n; k++) if (track.f0[k] > 0) { voiced++; claritySum += track.clarity[k]; if (first < 0) first = k; last = k; }
  for (let k = 0; k < n; k++) {
    const e = track.rms[k] * track.rms[k];
    if (track.f0[k] > 0) { speech += e; speechN++; }
    else if (first < 0 || k < first || k > last) { noise += e; noiseN++; }
  }
  const voicedMs = voiced * track.hop * 1000;
  const span = first >= 0 ? last - first + 1 : 0;
  const voicedRatio = span ? voiced / span : 0;
  const clarity = voiced ? claritySum / voiced : 0;
  const snrDb = speechN && noiseN && noise > 0 ? 10 * Math.log10((speech / speechN) / (noise / noiseN)) : (speechN ? 60 : 0);
  let clipped = 0;
  if (input) { let c = 0; for (let i = 0; i < input.length; i++) if (Math.abs(input[i]) > 0.985) c++; clipped = c / Math.max(1, input.length); }
  // Nothing voiced: either nobody spoke (quiet) or there was sound with no pitch in it (noise).
  let peak = 0;
  for (let k = 0; k < n; k++) if (track.rms[k] > peak) peak = track.rms[k];
  let reason = '';
  if (!voiced) reason = peak > 0.02 ? 'noisy' : 'silent';
  else if (voicedMs < 120) reason = 'short';
  else if (snrDb < 10 || clarity < 0.6 || voicedRatio < 0.35) reason = 'noisy';
  else if (clipped > 0.02) reason = 'clipped';
  return { ok: !reason, reason, voicedMs, voicedRatio, snrDb, clarity, clipped, first, last };
}
