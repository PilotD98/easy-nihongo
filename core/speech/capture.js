/* Microphone capture for the pronunciation coach.

   One getUserMedia stream feeds two things at once:
   - Web Audio (an AudioWorklet tap, or a ScriptProcessor on older browsers)
     collects raw PCM for pitch analysis;
   - MediaRecorder, where it exists, makes the clip the learner plays back.
   If MediaRecorder is missing, the PCM is wrapped as a WAV file instead, so
   listen-back still works. If Web Audio is missing, the recording is decoded
   afterwards when the browser can do that; otherwise there is a recording to
   listen to but nothing to analyse, and the caller says so.

   Recordings stay in memory (object URLs) and never leave the device. */
import { t } from '../i18n.js';

const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

export function captureSupport() {
  const mic = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  return { mic, analysis: mic && !!AC, recorder: mic && typeof MediaRecorder !== 'undefined' };
}

/* The recording must be playable here, not only recordable. Safari on iPhone
   (and every iPhone browser, which all use Safari's engine) now records WebM
   but cannot reliably play it back or decode it, so MP4 comes first, and a
   format is only used when an <audio> element says it can play it. */
function pickMime() {
  const types = ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
  let probe = null;
  try { probe = document.createElement('audio'); } catch { probe = null; }
  const playable = (x) => !probe?.canPlayType || probe.canPlayType(x) !== '';
  return types.find((x) => MediaRecorder.isTypeSupported?.(x) && playable(x)) || '';
}

/** Loudest absolute sample (0 when there is nothing). */
function peakOf(samples) {
  let p = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > p) p = a; }
  return p;
}

/** 16-bit mono WAV from Float32 PCM. */
export function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return buf;
}

/** Decode a recording to mono PCM, with the capture context or a fresh one. */
async function decodeBlob(blob, ctx) {
  let own = null;
  try {
    const data = await blob.arrayBuffer();
    let c = ctx && ctx.state !== 'closed' ? ctx : null;
    if (!c && AC) { own = new AC(); c = own; }
    if (!c) return null;
    const audio = await new Promise((resolve, reject) => {
      const p = c.decodeAudioData(data, resolve, reject);   // old WebKit only has the callback form
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
    return { samples: new Float32Array(audio.getChannelData(0)), sampleRate: audio.sampleRate };
  } catch { return null; }
  finally { try { await own?.close(); } catch { /* ignore */ } }
}

/**
 * startCapture({ maxMs, onLevel(0..1) }) ->
 *   { stop(): Promise<{ samples: Float32Array | null, sampleRate, url, blob, duration }>, cancel() }
 * Call it directly from the tap handler: the AudioContext is created before
 * the first await so iOS lets it run. Throws if the microphone is unavailable
 * or blocked (see micErrorMessage in ui/recorder.js).
 */
export async function startCapture({ maxMs = 15000, onLevel = null } = {}) {
  const sup = captureSupport();
  if (!sup.mic) throw new Error(t('mic_unsupported'));
  let ctx = null;
  if (AC) { try { ctx = new AC(); } catch { ctx = null; } }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (err) { try { await ctx?.close(); } catch { /* ignore */ } throw err; }

  const chunks = [];      // Float32Array blocks of PCM
  let node = null, source = null, sink = null;
  if (ctx) {
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      source = ctx.createMediaStreamSource(stream);
      const onBlock = (data) => {
        chunks.push(data);
        if (onLevel) { let s = 0, c = 0; for (let i = 0; i < data.length; i += 8) { s += data[i] * data[i]; c++; } onLevel(Math.min(1, Math.sqrt(s / Math.max(1, c)) * 4)); }
      };
      sink = ctx.createGain();
      sink.gain.value = 0;                // the tap must reach the destination to run; keep it silent
      // AudioWorklet where the browser has it; the older ScriptProcessor otherwise.
      if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        try {
          await ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url).href);
          node = new AudioWorkletNode(ctx, 'core-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
          node.port.onmessage = (e) => onBlock(e.data);
        } catch { node = null; }
      }
      if (!node) {
        node = ctx.createScriptProcessor(4096, 1, 1);
        node.onaudioprocess = (e) => onBlock(new Float32Array(e.inputBuffer.getChannelData(0)));
      }
      source.connect(node); node.connect(sink); sink.connect(ctx.destination);
    } catch { node = null; }
  }

  let rec = null;
  const parts = [];
  let mime = '';
  if (sup.recorder) {
    try {
      mime = pickMime();
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      rec.start();
    } catch { rec = null; }
  }

  const startedAt = Date.now();
  let finished = null;
  const release = async () => {
    try { if (node) { node.onaudioprocess = null; if (node.port) node.port.onmessage = null; } source?.disconnect(); node?.disconnect(); sink?.disconnect(); } catch { /* ignore */ }
    stream.getTracks().forEach((tr) => tr.stop());
  };

  async function finish() {
    const duration = Date.now() - startedAt;
    let blob = null;
    if (rec) {
      blob = await new Promise((resolve) => {
        if (rec.state === 'inactive') { resolve(parts.length ? new Blob(parts, { type: rec.mimeType || mime || 'audio/webm' }) : null); return; }
        rec.onstop = () => resolve(parts.length ? new Blob(parts, { type: rec.mimeType || mime || 'audio/webm' }) : null);
        try { rec.stop(); } catch { resolve(null); }
      });
    }
    await release();
    let samples = null, sampleRate = ctx?.sampleRate || 0;
    if (chunks.length) {
      const total = chunks.reduce((n, c) => n + c.length, 0);
      samples = new Float32Array(total);
      let off = 0;
      for (const c of chunks) { samples.set(c, off); off += c.length; }
    }
    // No PCM tap (very old WebKit), or a tap that delivered only zeros: iOS can
    // hand Web Audio a silent microphone while MediaRecorder still hears it
    // (an AudioContext opened before the microphone starts gets silence on some
    // iPhones). Real room noise is never exactly zero, so all-but-zero PCM means
    // the tap failed; decode the finished recording instead.
    if (blob && (!samples || peakOf(samples) < 1e-4)) {
      const decoded = await decodeBlob(blob, ctx);
      if (decoded) { samples = decoded.samples; sampleRate = decoded.sampleRate; }
    }
    try { await ctx?.close(); } catch { /* ignore */ }
    if (!blob && samples) blob = new Blob([encodeWav(samples, sampleRate)], { type: 'audio/wav' });
    return { samples, sampleRate, blob, url: blob ? URL.createObjectURL(blob) : null, duration };
  }

  const timer = setTimeout(() => { controller.stop(); }, maxMs);
  const controller = {
    stop() { clearTimeout(timer); if (!finished) finished = finish(); return finished; },
    async cancel() { clearTimeout(timer); if (finished) return; finished = Promise.resolve(null); try { rec && rec.state !== 'inactive' && rec.stop(); } catch { /* ignore */ } await release(); try { await ctx?.close(); } catch { /* ignore */ } },
    get active() { return !finished; }
  };
  return controller;
}
