/* Interface language. Every UI string in core goes through t(); content fields
   with a `_ja` twin go through tr(). Lookup order for a key: the pack's table
   for the current language, core's table for that language, the pack's English
   table, core's English table. English is the default and the fallback; other
   tables load only when selected. */
import { pack, hasPack } from './pack.js';
import coreEn from './strings/en.js';

let lang = 'en';
const packTables = {};          // lang -> table supplied by the pack
const coreTables = { en: coreEn };

function ns() { return pack().storage.ns; }
function known(code) { return hasPack() && pack().i18n.languages.some(([c]) => c === code); }

/** Languages the app offers: [[code, label], ...]. */
export function languages() { return pack().i18n.languages; }

/** Load the tables for `code` and make it current. Safe to call before the DOM is ready. */
export async function setLanguage(code) {
  const c = known(code) ? code : 'en';
  const p = pack().i18n;
  if (!packTables[c]) {
    try { packTables[c] = p.tables[c] || (p.loaders?.[c] ? (await p.loaders[c]()).default : {}); }
    catch (err) { console.warn('Language table failed to load', err); packTables[c] = {}; }
  }
  if (!coreTables[c]) {
    try { coreTables[c] = (await import(`./strings/${c}.js`)).default; }
    catch { coreTables[c] = {}; }
  }
  lang = c;
  if (typeof document !== 'undefined') document.documentElement.lang = c;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(`${ns()}:language`, { detail: { lang: c } }));
}

export function language() { return lang; }
export function isJa() { return lang === 'ja'; }

/** Locale for Intl formatting. */
export function locale() { return hasPack() ? pack().i18n.locale(lang) : undefined; }

function format(str, params) {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 's') return params.n === 1 ? '' : 's';
    if (k === 'es') return params.n === 1 ? '' : 'es';
    return k in params ? String(params[k]) : m;
  });
}

function lookup(key) {
  const packEn = hasPack() ? pack().i18n.tables.en : null;
  return packTables[lang]?.[key] ?? coreTables[lang]?.[key] ?? packEn?.[key] ?? coreEn[key];
}

/** Translate a key with optional {params}. {s} / {es} pluralise on params.n; {app} is the app name. */
export function t(key, params) {
  const s = lookup(key);
  if (s === undefined) { console.warn('Missing string', key); return key; }
  if (s.includes('{app}')) params = { app: pack().appName, ...params };
  return format(s, params);
}

/** Is there a string for this key (used for optional strings and plain-text titles)? */
export function has(key) { return lookup(key) !== undefined; }

/**
 * Pick the localised field of a content item: tr(item, 'meanings') returns
 * item.meanings_ja in Japanese when present, else item.meanings.
 * tr(ex, 'en', 'ja') handles {en, ja} pairs.
 */
export function tr(obj, key, jaKey = `${key}_ja`) {
  if (!obj) return undefined;
  if (lang === 'ja') {
    const v = obj[jaKey];
    if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) return v;
  }
  return obj[key];
}

/** Localised meanings joined for display (items with `meanings` or `meaning`). */
export function meaningsOf(item, sep = '; ') {
  if (!item) return '';
  const m = tr(item, 'meanings');
  if (Array.isArray(m)) return m.join(sep);
  return tr(item, 'meaning') || '';
}
/** First localised meaning. */
export function meaningOf(item) {
  if (!item) return '';
  const m = tr(item, 'meanings');
  if (Array.isArray(m)) return m[0] || '';
  return tr(item, 'meaning') || '';
}

/** Format a date in the current locale. */
export function fmtDate(iso, opts = { dateStyle: 'medium' }) {
  try { return new Intl.DateTimeFormat(locale(), opts).format(new Date(iso)); }
  catch { return String(iso); }
}
