/* Browser and device capability detection, PWA install handling, connectivity. */
import { pack } from '../pack.js';

/** The app's version (each app versions itself; core has its own core/VERSION). */
export function appVersion() { return pack().appVersion; }

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

export function isIOS() {
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
export function isAndroid() { return /Android/.test(ua); }
export function isSafari() { return /Safari/.test(ua) && !/Chrome|CriOS|Chromium|Edg/.test(ua); }
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}
export function isTouch() { return navigator.maxTouchPoints > 0 || 'ontouchstart' in window; }

export function osName() {
  if (isIOS()) return 'ios';
  if (isAndroid()) return 'android';
  if (/Windows/.test(ua)) return 'windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macos';
  if (/Linux/.test(ua)) return 'linux';
  return 'other';
}

/** Feature support map used by Speak and Settings to show honest capability notes. */
export function supports() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  return {
    indexedDB: typeof indexedDB !== 'undefined',
    serviceWorker: 'serviceWorker' in navigator,
    dialog: typeof HTMLDialogElement !== 'undefined',
    speechSynthesis: 'speechSynthesis' in window,
    speechRecognition: !!SR,
    mediaRecorder: typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
    storageEstimate: !!navigator.storage?.estimate,
    fileSystemAccess: 'showSaveFilePicker' in window
  };
}

/** Every speechSynthesis voice on this device (may be empty until voices load). */
export function allVoices() {
  if (!('speechSynthesis' in window)) return [];
  try { return speechSynthesis.getVoices() || []; } catch { return []; }
}
/** Is this a voice of the taught language? */
export function isTargetVoice(v) { return !!v && pack().speech.isVoice(v); }
/** Variety rank of a voice (0 = the variety the course teaches); lower sorts first. */
export function voiceRegion(v) { return pack().speech.region(v); }
/** Voices of the taught language installed for speechSynthesis (may be empty until voices load). */
export function targetVoices() {
  return allVoices().filter(isTargetVoice).sort((a, b) => voiceRegion(a) - voiceRegion(b));
}
/** Stable id for a voice. iOS can list several voices with the same name
    (compact, enhanced, premium), so the voiceURI is preferred over the name. */
export function voiceId(v) { return v ? (v.voiceURI || v.name) : ''; }

/** Resolve once the voice list is populated. Chrome fills it asynchronously and
    fires voiceschanged; Safari, especially in a Home Screen web app, often fills
    it late without firing the event, so the list is also polled. */
export function waitForVoices(timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve([]); return; }
    const have = allVoices();
    if (have.length) { resolve(have); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; clearInterval(poll); resolve(allVoices()); };
    speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
    const poll = setInterval(() => { if (allVoices().length) finish(); }, 150);
    setTimeout(finish, timeoutMs);
  });
}

/* ---------- Install prompt ---------- */
let deferredPrompt = null;
const installListeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installListeners.forEach((fn) => fn(true));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((fn) => fn(false));
  });
}
export function canPromptInstall() { return !!deferredPrompt; }
export function onInstallAvailable(fn) { installListeners.add(fn); return () => installListeners.delete(fn); }
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return choice?.outcome || 'dismissed';
}

/* ---------- Connectivity ---------- */
export function isOnline() { return navigator.onLine !== false; }
export function onConnectivity(fn) {
  const on = () => fn(true), off = () => fn(false);
  window.addEventListener('online', on);
  window.addEventListener('offline', off);
  fn(isOnline());
  return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
}
