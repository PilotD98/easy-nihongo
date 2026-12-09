/* Hash router. Routes look like #/learn/hiragana?group=ka.
   Each view module exports { title, render(container, ctx) } and may return a
   cleanup function. `title` is an i18n key or plain text. The route table
   comes from the language pack; core adds the views it owns (friends, pron).
   Views are lazy-loaded (and precached by the service worker). */
import { t, has } from './i18n.js';
import { pack } from './pack.js';

const CORE_ROUTES = {
  friends: () => import('./views/friends.js'),
  pron: () => import('./views/pron-drill.js')
};
const notFound = () => import('./views/notfound.js');

let cleanup = null;
let renderSeq = 0;
let container = null;

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = raw.split('?');
  const segs = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  const params = Object.fromEntries(new URLSearchParams(query));
  return { route: segs[0] || 'home', segs, params };
}

export function navigate(path, { replace = false } = {}) {
  const hash = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  if (replace) history.replaceState(null, '', hash);
  else location.hash = hash;
  if (replace) render();
}

export function currentRoute() { return parseHash().route; }

/* Pages that have no nav entry of their own light up the section they belong to,
   so the tab bar always shows where the learner is. */
const NAV_PARENT = {
  lesson: 'learn', unit: 'learn', guides: 'learn', placement: 'learn', mock: 'learn', exam: 'learn',
  pron: 'speak', about: 'settings'
};

function setActiveNav(route) {
  // Links only: the view container carries data-route too (for layout), and is not a nav entry.
  const hasOwn = !!document.querySelector(`a[data-route="${CSS.escape(route)}"]`);
  const active = hasOwn ? route : (NAV_PARENT[route] || route);
  document.querySelectorAll('a[data-route]').forEach((a) => {
    if (a.dataset.route === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function titleOf(mod) {
  const app = pack().appName;
  if (!mod || !mod.title) return app;
  return `${has(mod.title) ? t(mod.title) : mod.title} · ${app}`;
}

async function render() {
  const seq = ++renderSeq;
  const ctx = parseHash();
  const loader = pack().routes[ctx.route] || CORE_ROUTES[ctx.route];
  container.setAttribute('aria-busy', 'true');
  container.dataset.route = ctx.route === 'learn' && ctx.segs[1] === 'item' ? 'item' : ctx.route;
  let mod;
  try {
    mod = loader ? await loader() : await notFound();
  } catch (err) {
    console.error(err);
    mod = await notFound().catch(() => null);
    ctx.error = err;
  }
  if (seq !== renderSeq) return; // a newer navigation won

  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  container.replaceChildren();
  window.scrollTo(0, 0);

  try {
    const result = mod ? await mod.render(container, { ...ctx, navigate }) : null;
    if (seq !== renderSeq) return;
    if (typeof result === 'function') cleanup = result;
  } catch (err) {
    console.error(err);
    container.replaceChildren();
    const nf = await notFound();
    await nf.render(container, { ...ctx, navigate, error: err });
  }
  document.title = titleOf(mod);
  setActiveNav(ctx.route);
  container.setAttribute('aria-busy', 'false');
  // Restart the short fade-in for the new page (see layout.css).
  container.classList.remove('view-enter'); void container.offsetWidth; container.classList.add('view-enter');

  // Move focus to the page heading for screen-reader and keyboard users.
  const heading = container.querySelector('h1');
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
  else container.focus({ preventScroll: true });
}

export function startRouter(el) {
  container = el;
  if (!location.hash) history.replaceState(null, '', '#/home');
  window.addEventListener('hashchange', render);
  window.addEventListener(`${pack().storage.ns}:language`, () => render());
  return render();
}
