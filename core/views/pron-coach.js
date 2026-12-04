/* The pronunciation coach: one card that records the learner, lets them listen
   back next to the model voice, and says what to fix.

   What is checked depends on what the device can do, and the card says which:
   - SpeechRecognition (where the browser has it) gives the words that were
     heard; the language pack compares them with the target sound by sound
     (mora in Japanese, initial/final/tone in Chinese).
   - The recording itself is pitch-tracked on the device (core/speech/f0.js);
     the pack compares the contour with the target tones or pitch accent.
   - Without either, the learner still gets listen-back and self-rating.
   When the audio is too quiet, noisy or short to measure, the card says
   "couldn't hear clearly" and shows no score rather than a made-up one.

   The pack's pronunciation adapter (pack().pron):
     targetFor(step)                 -> target { id, text, reading?, meaning?, speak: { text, opts } }
     scoreTranscript(target, alts)   -> { score, heard, chips: [{ text, sub?, state, title? }], tips: [], note?, sounds: [{ key, ok }] } | null
     scoreProsody(target, track, { quality }) -> null | { kind: 'tone' | 'pitch', confident, reason?, score, even?,
                                        units: [{ label, sub?, target, heard, state }], continuous?, tips: [], notes?: [], sounds: [] }
     renderTarget(target)            -> Node (optional)
     soundLabel(key)                 -> string
     pool()                          -> Promise<[{ target, sounds: [keys] }]>

   pronCoach(target, { onScore({ score, self, measured }) }) -> { el, stop() } */
import { h, append, icon } from '../ui/dom.js';
import { t } from '../i18n.js';
import { pack } from '../pack.js';
import { speak, canSpeak, stopSpeaking } from '../ui/audio.js';
import { createRecognizer, recognitionSupported } from '../ui/recognizer.js';
import { micErrorMessage } from '../ui/recorder.js';
import { startCapture, captureSupport } from '../speech/capture.js';
import { trackF0, quality } from '../speech/f0.js';
import { contourView } from '../ui/contour-view.js';
import { recordAttempt } from '../store/pron.js';

const SR_BLOCKING = new Set(['audio-capture', 'not-allowed', 'service-not-allowed', 'start']);
const noSrKey = () => `${pack().storage.ns}:pron-no-sr`;
function srAllowed() { try { return sessionStorage.getItem(noSrKey()) !== '1'; } catch { return true; } }
function srGiveUp() { try { sessionStorage.setItem(noSrKey(), '1'); } catch { /* ignore */ } }

/** Pure: put the two partial results together. Exported for tests. */
export function combine(seg, pros) {
  const prosUsable = !!(pros && pros.confident && typeof pros.score === 'number');
  if (seg && prosUsable) return { score: Math.round(0.6 * seg.score + 0.4 * pros.score), basis: 'all' };
  if (seg) return { score: seg.score, basis: 'sounds' };
  if (prosUsable) return { score: pros.score, basis: 'prosody' };
  return { score: null, basis: 'none' };
}

/** Pure: analyse captured audio. Exported so tests can run it without a microphone. */
export function analyse(target, capture, alternatives, adapter = pack().pron) {
  let track = null, q = { ok: false, reason: 'none' };
  if (capture?.samples && capture.samples.length && capture.sampleRate) {
    track = trackF0(capture.samples, capture.sampleRate);
    q = quality(track, capture.samples);
  }
  const seg = alternatives && alternatives.length ? adapter.scoreTranscript(target, alternatives) : null;
  const pros = q.ok ? adapter.scoreProsody(target, track, { quality: q }) : null;
  return { track, quality: q, seg, pros, ...combine(seg, pros) };
}

export function pronCoach(target, { onScore = null } = {}) {
  const sup = captureSupport();
  const useSr = recognitionSupported();
  const status = h('div', { class: 'small muted pron-status', 'aria-live': 'polite' });
  const meter = h('div', { class: 'pron-meter', hidden: true, 'aria-hidden': 'true' }, h('span'));
  const result = h('div', { class: 'pron-result' });
  const recBtn = h('button', { class: 'btn btn-lg pron-rec', type: 'button', disabled: !sup.mic }, icon('speak'), t('pron_record'));
  let capture = null, recognizer = null, busy = false, lastUrl = null;

  const el = h('div', { class: 'pron-coach' },
    h('div', { class: 'btn-row' }, recBtn),
    meter, status, result);
  if (!sup.mic) status.textContent = t('pron_mic_needed');

  const setRecording = (on) => {
    recBtn.classList.toggle('is-listening', on);
    recBtn.lastChild.textContent = on ? t('pron_stop') : t('pron_record');
    meter.hidden = !on;
  };

  recBtn.addEventListener('click', async () => {
    if (busy) return;
    if (capture) { finish(); return; }
    stopSpeaking();
    result.replaceChildren();
    status.textContent = '';
    busy = true;
    let alts = null, srError = null, srEnded = null;
    try {
      capture = await startCapture({ onLevel: (v) => { meter.firstChild.style.width = `${Math.round(v * 100)}%`; } });
    } catch (err) { busy = false; capture = null; status.textContent = micErrorMessage(err); return; }
    busy = false;
    setRecording(true);
    status.textContent = t('pron_recording');
    // Recognition runs alongside when the browser offers it. Some browsers cannot share the
    // microphone between the two; if recognition fails for that reason it is skipped from then on.
    if (useSr && srAllowed()) {
      srEnded = new Promise((resolve) => {
        recognizer = createRecognizer({
          onFinal: (a) => { alts = a; },
          onError: (code) => { srError = code; if (SR_BLOCKING.has(code)) srGiveUp(); },
          onEnd: () => { resolve(); if (alts && capture?.active) setTimeout(() => { if (capture?.active) finish(); }, 250); }
        });
        try { recognizer.start(); } catch { resolve(); }
      });
    }
    el._pending = { get alts() { return alts; }, get srError() { return srError; }, srEnded };
  });

  async function finish() {
    if (!capture || busy) return;
    busy = true;
    const cap = capture, pending = el._pending;
    setRecording(false);
    status.textContent = t('pron_analysing');
    try { recognizer?.stop(); } catch { /* ignore */ }
    const [rec] = await Promise.all([cap.stop(), pending?.srEnded ? Promise.race([pending.srEnded, new Promise((r) => setTimeout(r, 1500))]) : null]);
    capture = null; recognizer = null;
    if (lastUrl) { try { URL.revokeObjectURL(lastUrl); } catch { /* ignore */ } }
    lastUrl = rec?.url || null;
    let out;
    try { out = analyse(target, rec, pending?.alts || null); }
    catch (err) { console.error(err); out = { quality: { ok: false, reason: 'none' }, seg: null, pros: null, score: null, basis: 'none' }; }
    status.textContent = '';
    render(out, rec, { srTried: !!pending?.srEnded });
    busy = false;
    if (out.score != null) {
      const sounds = [...(out.seg?.sounds || []), ...(out.pros?.confident ? out.pros.sounds || [] : [])];
      recordAttempt({ itemId: target.id, score: out.score, sounds });
      onScore?.({ score: out.score, self: false, measured: out.basis });
    }
  }

  function render(out, rec, { srTried }) {
    const what = out.pros?.kind === 'pitch' ? t('pron_what_pitch') : t('pron_what_tone');
    const parts = [];

    // 1. Listen back: model, mine, one after the other.
    if (rec?.url) {
      const audio = h('audio', { src: rec.url, preload: 'auto', class: 'pron-audio', controls: true });
      const playMine = () => { try { audio.currentTime = 0; } catch { /* ignore */ } return audio.play().catch(() => {}); };
      const model = () => speak(target.speak.text, target.speak.opts || {});
      const both = async () => {
        // Prime the element inside the tap so iOS lets it play after the voice finishes.
        try { await audio.play(); audio.pause(); audio.currentTime = 0; } catch { /* ignore */ }
        await model();
        playMine();
      };
      parts.push(h('div', { class: 'pron-listen' },
        h('div', { class: 'small muted' }, t('pron_your_recording', { sec: (rec.duration / 1000).toFixed(1) })),
        audio,
        h('div', { class: 'btn-row' },
          canSpeak() ? h('button', { class: 'btn', type: 'button', onClick: both }, icon('speak'), t('pron_model_then_mine')) : null,
          canSpeak() ? h('button', { class: 'btn', type: 'button', onClick: model }, t('pron_model')) : null,
          h('button', { class: 'btn', type: 'button', onClick: playMine }, t('pron_mine')))));
    }

    // 2. Score, or an honest "couldn't hear clearly".
    if (out.score != null) {
      const grade = out.score >= 90 ? t('pron_grade_excellent') : out.score >= 75 ? t('pron_grade_good') : out.score >= 50 ? t('pron_grade_getting_there') : t('pron_grade_try_again');
      const basis = out.basis === 'all' ? t('pron_score_all', { what }) : out.basis === 'sounds' ? t('pron_score_sounds') : t('pron_score_prosody_only', { what });
      parts.push(h('div', { class: 'row pron-scoreline', style: { justifyContent: 'space-between' } },
        h('strong', { class: `speak-score ${out.score >= 75 ? 'is-good' : ''}` }, `${out.score}%`),
        h('span', null, grade, ' · ', h('span', { class: 'muted' }, basis))));
    } else {
      const reason = out.quality?.reason || 'none';
      const key = { silent: 'pron_unclear_silent', short: 'pron_unclear_short', noisy: 'pron_unclear_noisy', clipped: 'pron_unclear_clipped' }[reason] || 'pron_unclear_none';
      const unsure = out.quality?.ok && out.pros && !out.pros.confident;
      if (unsure || (out.quality?.ok && !out.pros)) {
        // The recording was fine; there is simply nothing here the app can score on its own.
        parts.push(h('div', { class: 'notice pron-unclear' }, icon('info'),
          h('div', null, h('strong', null, t('pron_no_auto')),
            h('p', { class: 'small', style: { margin: '4px 0 0' } }, out.pros?.reason || t('pron_no_auto_why')))));
      } else {
        parts.push(h('div', { class: 'notice notice-warn pron-unclear' }, icon('info'),
          h('div', null, h('strong', null, t('pron_unclear')),
            h('p', { class: 'small', style: { margin: '4px 0 0' } }, t(key)),
            h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, t('pron_no_score_note')))));
      }
    }

    // 3. Sounds (from recognition).
    if (out.seg) {
      parts.push(h('div', { class: 'mora-row', lang: pack().script.lang, 'aria-label': t('pron_score_sounds') },
        out.seg.chips.map((c) => h('span', { class: `mora ${c.state === 'ok' ? 'is-ok' : c.state === 'wild' ? 'is-wild' : c.state === 'extra' ? 'is-extra' : c.state === 'missing' ? 'is-bad is-missing' : c.state === 'tone' ? 'is-bad is-tone' : 'is-bad'}`, title: c.title || null }, c.text, c.sub ? h('small', null, c.sub) : null))));
      parts.push(h('div', { class: 'small muted' }, t('pron_heard'), ' ', h('span', { lang: pack().script.lang }, out.seg.heard || '—')));
      if (out.seg.note) parts.push(h('div', { class: 'small muted' }, out.seg.note));
    } else if (out.score != null) {
      parts.push(h('p', { class: 'small muted' }, srTried ? t('pron_sr_failed') : t('pron_sounds_unchecked', { what })));
    }

    // 4. Pitch: the learner's contour over the target shape.
    if (out.pros && out.pros.units?.length) {
      parts.push(h('div', { class: 'pron-contour-wrap' },
        contourView(out.pros.units, { continuous: !!out.pros.continuous, ariaLabel: t('pron_contour_label') }),
        h('div', { class: 'small muted pron-legend' },
          out.pros.units.some((u) => u.target) ? h('span', { class: 'pron-key pron-key-target' }, t('pron_legend_target')) : null,
          h('span', { class: 'pron-key pron-key-you' }, t('pron_legend_you')))));
      if (!out.pros.confident && out.score != null) parts.push(h('p', { class: 'small muted' }, t('pron_prosody_unsure', { what, why: out.pros.reason || '' })));
      else if (out.pros.even) parts.push(h('p', { class: 'small muted' }, t('pron_prosody_even')));
      for (const n of out.pros.notes || []) parts.push(h('p', { class: 'small muted' }, n));
    }

    // 5. What to fix.
    const tips = [...(out.pros?.confident ? out.pros.tips || [] : []), ...(out.seg?.tips || [])].slice(0, 5);
    if (tips.length) parts.push(h('div', null, h('div', { class: 'small', style: { fontWeight: 600, marginTop: '8px' } }, t('pron_fix')), h('ul', { class: 'speak-tips' }, tips.map((x) => h('li', null, x)))));
    else if (out.score != null && out.score >= 90) parts.push(h('p', { class: 'small', style: { color: 'var(--ok)' } }, t('pron_all_good')));

    // 6. No measured score: the learner rates the attempt, as before.
    if (out.score == null && rec?.url) {
      parts.push(h('div', { class: 'row pron-self' }, h('span', { class: 'small muted' }, t('pron_self_rate')),
        [[t('pron_way_off'), 40], [t('pron_close'), 75], [t('pron_spot_on'), 100]].map(([label, v]) =>
          h('button', { class: 'btn', type: 'button', onClick: (e) => { e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => { b.disabled = true; }); onScore?.({ score: v, self: true, measured: 'none' }); } }, label))));
    }
    result.replaceChildren();
    append(result, parts);
  }

  return {
    el,
    stop() {
      try { recognizer?.abort(); } catch { /* ignore */ }
      capture?.cancel(); capture = null;
      if (lastUrl) { try { URL.revokeObjectURL(lastUrl); } catch { /* ignore */ } lastUrl = null; }
    }
  };
}
