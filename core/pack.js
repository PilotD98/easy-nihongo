/* The language pack: the one interface between the shared engine (core/) and
   an app. Each app builds a pack object in js/lang/pack.js and registers it
   with definePack() before anything else runs; core reads it through pack().

   Core modules must only call pack() inside functions, never while a module is
   being evaluated, so the order in which the pack's own imports load can never
   break them (core/test/imports.test.mjs enforces this).

   Shape (everything listed in REQUIRED must be present):

   {
     id: 'ja',                       // also the app code sent to the friend service
     appName: 'Easy Nihongo',
     appVersion: '1.6.0',
     storage: {
       ns: 'kp',                     // prefix of localStorage keys and window events
       baseDb: 'kotoba-path',        // IndexedDB name of the default profile
       lsPrefix(dbName) -> string,   // localStorage fallback prefix for a database
       backupMarker: 'kotoba-path',  // `app` field of backup files
       backupFilePrefix: 'easy-nihongo-backup'
     },
     settings: {
       defaults: { ... },            // every setting key with its default
       options: { key: [[value, label or i18n key], ...] },
       appearanceKeys: ['theme', 'fontSize', 'jpFont', 'motion'],   // mirrored onto <html data-*>
       mirrorKeys: [...]             // also copied to localStorage for the pre-paint script
     },
     progress: {
       itemTypes: [...],
       recordDefaults: { display: 0 },     // merged into every new progress record
       defaultDisplay(type) -> number,     // display level when an item enters the SRS
       afterAnswer(rec, rating) -> rec     // script scaffolding after a review answer
     },
     i18n: {
       languages: [['en', 'English']],
       tables: { en: { key: 'text' } },
       loaders: { ja: () => import('...') },   // optional, lazy tables
       locale(lang) -> BCP 47 tag or undefined
     },
     script: { cls: 'jp', lang: 'ja' },        // how a span of the taught language is marked up
     levels: { name(id) -> string },
     speech: {
       locale: 'ja-JP',
       isVoice(voice) -> boolean,
       region(voice) -> number,                // 0 = preferred variety; sorts ascending
       preferred: [RegExp],                    // voice names, best first
       prepareText(text, opts) -> string,      // what to hand the synthesiser
       sample: 'こんにちは'
     },
     routes: { home: () => import('...'), ... },
     search: { available() -> Promise<boolean>, run(query) -> Promise<[{ id, text, reading, meaning, type, level }]> },
     pron: { targetFor, scoreTranscript, scoreProsody, soundLabel, pool, renderTarget? }
                                               // optional pronunciation adapter, see core/views/pron-coach.js
   } */

const REQUIRED = {
  id: 'string', appName: 'string', appVersion: 'string',
  'storage.ns': 'string', 'storage.baseDb': 'string', 'storage.lsPrefix': 'function',
  'storage.backupMarker': 'string', 'storage.backupFilePrefix': 'string',
  'settings.defaults': 'object', 'settings.options': 'object', 'settings.appearanceKeys': 'object', 'settings.mirrorKeys': 'object',
  'progress.itemTypes': 'object', 'progress.recordDefaults': 'object', 'progress.defaultDisplay': 'function', 'progress.afterAnswer': 'function',
  'i18n.languages': 'object', 'i18n.tables': 'object', 'i18n.locale': 'function',
  'script.cls': 'string', 'script.lang': 'string',
  'levels.name': 'function',
  'speech.locale': 'string', 'speech.isVoice': 'function', 'speech.region': 'function', 'speech.preferred': 'object', 'speech.prepareText': 'function', 'speech.sample': 'string',
  routes: 'object',
  'search.available': 'function', 'search.run': 'function'
};

/** Optional pronunciation adapter: if present, these members are required. */
const PRON_REQUIRED = ['targetFor', 'scoreTranscript', 'scoreProsody', 'soundLabel', 'pool'];

let current = null;

function dig(obj, path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }

/** Problems with a pack object, as a list of strings (empty = valid). */
export function validatePack(p) {
  const errors = [];
  if (!p || typeof p !== 'object') return ['pack is not an object'];
  for (const [path, type] of Object.entries(REQUIRED)) {
    const v = dig(p, path);
    if (v == null) errors.push(`missing ${path}`);
    else if (typeof v !== type) errors.push(`${path} must be a ${type}`);
  }
  if (p.i18n?.tables && !p.i18n.tables.en) errors.push('i18n.tables.en is required (English is the fallback)');
  if (p.pron) for (const k of PRON_REQUIRED) if (typeof p.pron[k] !== 'function') errors.push(`pron.${k} must be a function`);
  return errors;
}

/** Register the app's language pack. Call once, before core/boot.js runs. */
export function definePack(p) {
  const errors = validatePack(p);
  if (errors.length) throw new Error(`Invalid language pack: ${errors.join('; ')}`);
  current = p;
  return p;
}

/** The registered pack. Throws if the app forgot to register one. */
export function pack() {
  if (!current) throw new Error('No language pack registered. Import js/lang/pack.js before core modules run.');
  return current;
}

export function hasPack() { return !!current; }

/** Tests only. */
export function _resetPack() { current = null; }
