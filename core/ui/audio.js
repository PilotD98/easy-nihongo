/* Text-to-speech wrapper around the Web Speech API (speechSynthesis).
   Uses any voice installed on the device: the one picked in Settings, else the
   best voice of the taught language, else the system default for its locale.
   What is language-specific comes from the pack (speech.locale, isVoice,
   region, preferred, prepareText).

   iOS notes (Safari and Home Screen web apps):
   - speechSynthesis.speak() must be called synchronously inside the tap that
     asks for it. Awaiting anything first makes iOS drop the utterance silently,
     so speak() never awaits before speaking.
   - The voice list often arrives late and without a voiceschanged event, so it
     is re-read on every call and polled at start-up.
   - Speech follows the Ring/Silent switch: with the phone on Silent nothing is
     heard and no error is reported.
   - cancel() immediately followed by speak() can swallow the new utterance in
     WebKit, so cancel() is only called when something is actually playing. */
import { settings } from '../store/settings.js';
import { t } from '../i18n.js';
import { pack } from '../pack.js';
import { toast } from './toast.js';
import { allVoices, targetVoices, voiceRegion, isTargetVoice, voiceId, waitForVoices, isIOS } from '../util/platform.js';

let voice = null;
let ready = null;
let current = null;           // keep the utterance referenced until it ends (Safari GC bug)
let lastErrorToast = 0;
let wired = false;

const hasTTS = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
const quality = (v) => /premium/i.test(v.voiceURI || '') ? 0 : /enhanced/i.test(v.voiceURI || '') ? 1 : 2;
const emitVoices = () => window.dispatchEvent(new CustomEvent(`${pack().storage.ns}:voices`));

/** Installed voices of the taught language, best first (preferred variety, then quality, then known-good names). */
export function rankedVoices() {
  const preferred = pack().speech.preferred;
  const rank = (v) => { const i = preferred.findIndex((re) => re.test(v.name)); return i < 0 ? preferred.length : i; };
  return targetVoices().sort((a, b) => voiceRegion(a) - voiceRegion(b) || quality(a) - quality(b) || rank(a) - rank(b) || (b.localService ? 1 : 0) - (a.localService ? 1 : 0));
}

/** Every voice on the device that is not a voice of the taught language, sorted by language then name. */
export function otherVoices() {
  return allVoices().filter((v) => !isTargetVoice(v)).sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

/** Find the saved voice. Accepts the voiceURI or the voice name (older versions saved the name). */
function findSaved(want) {
  if (!want) return null;
  const voices = allVoices();
  return voices.find((v) => voiceId(v) === want) || voices.find((v) => v.name === want) || null;
}

function pickVoice() {
  voice = findSaved(settings.get('voice')) || rankedVoices()[0] || null;
  return voice;
}

/* iOS will not play speech that was not started by a tap. Speaking one silent
   utterance on the first tap anywhere unlocks speech for the session, so
   autoplay in lessons and quizzes works afterwards. */
function unlock() {
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('touchend', unlock, true);
  window.removeEventListener('keydown', unlock, true);
  if (!hasTTS() || speechSynthesis.speaking) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    u.lang = pack().speech.locale;
    speechSynthesis.speak(u);
  } catch { /* ignore */ }
}

/** Attach the listeners once. Called from boot and from the first audio call. */
function wire() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  window.addEventListener(`${pack().storage.ns}:settings`, (e) => { if (e.detail?.key === 'voice' || e.detail?.key == null) pickVoice(); });
  if (!hasTTS()) return;
  speechSynthesis.addEventListener?.('voiceschanged', () => { pickVoice(); emitVoices(); });
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('touchend', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

export function initAudio() {
  wire();
  if (!ready) {
    ready = waitForVoices().then(() => {
      pickVoice();
      emitVoices();
      return canSpeak();
    });
  }
  return ready;
}

/** Can this device speak the taught language? iOS ships voices for both courses even
    when the list has not been reported yet, so it is trusted to have one. */
export function canSpeak() {
  if (!hasTTS()) return false;
  if (!voice) pickVoice();
  return !!voice || isIOS();
}

/** Current voice (or null). */
export function currentVoice() { if (!voice) pickVoice(); return voice; }

function reportError(code) {
  if (code === 'interrupted' || code === 'canceled') return;
  const now = Date.now();
  if (now - lastErrorToast < 4000) return;
  lastErrorToast = now;
  toast(`${t('voice_failed')} (${code || 'error'})${isIOS() ? ' ' + t('voice_silent_switch') : ''}`, { duration: 9000 });
}

/**
 * Speak text of the taught language. Returns a promise that resolves when playback ends.
 * Extra options (for example the line's romaji in Easy Nihongo) are handed to the pack's
 * prepareText(), which returns what the synthesiser should read; [slot] markers are
 * removed there. Starts speaking synchronously, so it must be called directly from
 * the tap handler (no await before it).
 */
export function speak(text, { rate = null, interrupt = true, voice: useVoice = null, ...textOpts } = {}) {
  if (!hasTTS()) return Promise.resolve(false);
  initAudio();
  const clean = String(pack().speech.prepareText(text, textOpts) || '').trim();
  if (!clean) return Promise.resolve(false);
  if (!voice) pickVoice();
  const v = useVoice || voice;
  if (interrupt && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
  return new Promise((resolve) => {
    let u;
    try {
      u = new SpeechSynthesisUtterance(clean);
      u.lang = v?.lang || pack().speech.locale;
      if (v) u.voice = v;
      const r = Number(rate ?? settings.get('audioRate'));
      u.rate = Number.isFinite(r) && r > 0 ? r : 1;
      u.onend = () => { if (current === u) current = null; resolve(true); };
      u.onerror = (e) => { if (current === u) current = null; reportError(e?.error); resolve(false); };
      current = u;
      if (speechSynthesis.paused) speechSynthesis.resume();
      speechSynthesis.speak(u);
    } catch (err) {
      reportError(err?.name || 'error');
      resolve(false);
    }
  });
}

export function stopSpeaking() { if (hasTTS()) speechSynthesis.cancel(); }
