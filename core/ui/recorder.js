/* Self-check recording with MediaRecorder (see core/speech/capture.js for the
   analysed recordings of the pronunciation coach). Recordings live in memory for the
   session only (object URLs) and never leave the device. */
import { t } from '../i18n.js';

export function recordingSupported() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/* MP4 first and only formats this browser can play back: iPhone browsers record
   WebM but cannot reliably play it (see core/speech/capture.js). */
function pickMime() {
  const types = ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
  let probe = null;
  try { probe = document.createElement('audio'); } catch { probe = null; }
  const playable = (x) => !probe?.canPlayType || probe.canPlayType(x) !== '';
  return types.find((x) => MediaRecorder.isTypeSupported?.(x) && playable(x)) || '';
}

/**
 * startRecording() -> { stop(): Promise<{ blob, url, duration }> }
 * Throws if the microphone is unavailable or blocked.
 */
export async function startRecording({ maxMs = 20000 } = {}) {
  if (!recordingSupported()) throw new Error(t('mic_unsupported'));
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = pickMime();
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks = [];
  const startedAt = Date.now();
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise((resolve) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
      resolve({ blob, url: URL.createObjectURL(blob), duration: Date.now() - startedAt });
    };
  });
  rec.start();
  const timer = setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, maxMs);
  return {
    stop() { clearTimeout(timer); if (rec.state === 'recording') rec.stop(); return done; },
    get state() { return rec.state; }
  };
}

export function micErrorMessage(err) {
  const n = err?.name || '';
  if (n === 'NotAllowedError' || n === 'SecurityError') return t('mic_blocked');
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return t('mic_not_found');
  if (n === 'NotReadableError') return t('mic_busy');
  return err?.message || t('mic_failed');
}
