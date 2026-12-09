/* App entry point, shared by every app built on core. The app's js/app.js
   registers its language pack and then calls boot():

     import './lang/pack.js';
     import { boot } from '../core/boot.js';
     boot();

   boot loads settings and the interface language, starts the router,
   registers the service worker and wires the global UI (offline badge, quick
   lookup, keyboard shortcuts, friend-streak nav). */
import { settings, savedLanguage } from './store/settings.js';
import { setLanguage, t } from './i18n.js';
import { startRouter } from './router.js';
import { toast } from './ui/toast.js';
import { openSearch } from './ui/search.js';
import { showShortcuts } from './ui/shortcuts.js';
import { onConnectivity } from './util/platform.js';
import { pack } from './pack.js';

export async function boot() {
  const ns = pack().storage.ns;
  await setLanguage(savedLanguage());
  try { await settings.load(); }
  catch (err) { console.error('Settings failed to load; using defaults.', err); settings.apply(); }
  const want = settings.get('language');
  if (want && want !== document.documentElement.lang) await setLanguage(want);
  applyChrome();
  window.addEventListener(`${ns}:language`, applyChrome);

  await startRouter(document.getElementById('view'));

  const badge = document.getElementById('offline-badge');
  onConnectivity((online) => { badge.hidden = online; });

  document.getElementById('search-btn').addEventListener('click', openSearch);
  document.addEventListener('keydown', onGlobalKey);

  registerServiceWorker();

  // Start loading the speech voices now. Lessons wait for the voice list before they
  // draw, and some browsers take seconds to report it; asking early means that wait
  // is usually over before the first lesson is opened.
  import('./ui/audio.js').then((m) => m.initAudio()).catch(() => {});

  // Friend streaks: reveal the nav entry and catch up any days studied offline.
  import('./store/friends.js').then((m) => {
    if (!m.friendsAvailable()) return;
    document.querySelectorAll('[data-friends-nav]').forEach((a) => { a.hidden = false; });
    return m.syncDays();
  }).catch(() => {});
}

/** Translate the static shell (nav labels, buttons) outside the view. Elements opt in
    with data-i18n / data-i18n-label; a shell without them is left as written. */
function applyChrome() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); if (el.title) el.title = t(el.dataset.i18nLabel); });
}

function onGlobalKey(e) {
  const el = e.target;
  const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (!typing && e.key === '/') { e.preventDefault(); openSearch(); }
  else if (!typing && e.key === '?') { e.preventDefault(); showShortcuts(); }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Only register over https or localhost; file:// previews skip the worker.
  if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
  const register = async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      // A new version is waiting: offer to reload.
      const offerUpdate = (worker) => {
        toast(t('update_ready'), { sticky: true, action: { label: t('reload'), onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) } });
      };
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw); });
      });
      // Reload when an updated worker takes over. The very first worker also "takes over"
      // (clients.claim) about a second after the first visit; reloading then would throw
      // away whatever the learner had just tapped, so that first hand-over is ignored.
      let controlled = !!navigator.serviceWorker.controller;
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!controlled) { controlled = true; return; }
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
    } catch (err) {
      console.warn('Service worker registration failed', err);
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
