/* User settings. Stored in the `settings` store as { id, value }.
   The keys, defaults and option lists belong to the app (language pack):
   Easy Nihongo has romaji/furigana settings, Easy Chinese has pinyin,
   traditional forms and an interface language. Appearance settings (and any
   other `mirrorKeys`) are mirrored to localStorage ('<ns>:appearance') so the
   inline script in index.html can apply them before first paint. */
import { db } from './db.js';
import { appearanceKeyFor } from './profiles.js';
import { pack } from '../pack.js';

/** Every setting key with its default value. */
export function defaults() { return pack().settings.defaults; }
/** Option lists: { key: [[value, label or i18n key], ...] }. */
export function options() { return pack().settings.options; }

let state = null;
let loaded = false;
function st() { if (!state) state = { ...defaults() }; return state; }
function emit(key, value) { window.dispatchEvent(new CustomEvent(`${pack().storage.ns}:settings`, { detail: { key, value } })); }

export const settings = {
  async load() {
    const rows = await db.getAll('settings');
    const s = st();
    for (const row of rows || []) {
      if (row && row.id in defaults()) s[row.id] = row.value;
    }
    loaded = true;
    this.apply();
    return { ...s };
  },
  get(key) { return st()[key]; },
  all() { return { ...st() }; },
  isLoaded() { return loaded; },
  async set(key, value) {
    if (!(key in defaults())) throw new Error(`Unknown setting: ${key}`);
    st()[key] = value;
    await db.put('settings', { id: key, value });
    this.apply();
    emit(key, value);
  },
  async setMany(obj) {
    for (const [k, v] of Object.entries(obj)) {
      if (k in defaults()) { st()[k] = v; await db.put('settings', { id: k, value: v }); }
    }
    this.apply();
    emit(null, null);
  },
  async resetToDefaults() {
    await db.clear('settings');
    Object.assign(st(), defaults());
    this.apply();
    emit(null, null);
  },
  /** Push appearance settings onto <html> and mirror them for the pre-paint script. */
  apply() {
    const { appearanceKeys, mirrorKeys } = pack().settings;
    const s = st();
    const root = document.documentElement;
    for (const k of appearanceKeys) root.dataset[k] = s[k];
    syncThemeColor(root.dataset.theme);
    try {
      const mirror = {};
      for (const k of mirrorKeys) mirror[k] = s[k];
      localStorage.setItem(appearanceKeyFor(), JSON.stringify(mirror));
    } catch { /* storage may be unavailable; harmless */ }
  }
};

/** The interface language saved for this profile, readable before the database opens (for boot). */
export function savedLanguage() {
  try { const a = JSON.parse(localStorage.getItem(appearanceKeyFor()) || 'null'); return a?.language || 'en'; }
  catch { return 'en'; }
}

/* The browser / status bar colour. index.html declares one theme-color per system scheme;
   when the learner forces Light or Dark in Settings, both are pointed at that theme's colour
   so the bar matches the page, and "System" puts the declared values back. */
function syncThemeColor(theme) {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const metas = [...document.querySelectorAll('meta[name="theme-color"][media]')];
  if (!metas.length) return;
  for (const m of metas) if (!m.dataset.declared) m.dataset.declared = m.content;
  const forced = theme === 'dark' || theme === 'light' ? metas.find((m) => m.media.includes(`prefers-color-scheme: ${theme}`)) : null;
  for (const m of metas) m.content = forced ? forced.dataset.declared : m.dataset.declared;
}
