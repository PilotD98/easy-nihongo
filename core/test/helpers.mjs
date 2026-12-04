/* Minimal browser stand-ins for node tests: localStorage, window events, <html data-*>. */
export function installDom() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
    clear: () => store.clear()
  };
  const listeners = new Map();
  globalThis.window = globalThis.window || {
    addEventListener: (t, fn) => { (listeners.get(t) || listeners.set(t, []).get(t)).push(fn); },
    removeEventListener: () => {},
    dispatchEvent: (e) => { (listeners.get(e.type) || []).forEach((fn) => fn(e)); return true; }
  };
  globalThis.CustomEvent = globalThis.CustomEvent || class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  globalThis.document = globalThis.document || { documentElement: { dataset: {}, lang: 'en' } };
  return { store };
}

/** A small valid pack; override any part. */
export function fakePack(over = {}) {
  return {
    id: 'ja', appName: 'Test App', appVersion: '9.9.9',
    storage: { ns: 'tt', baseDb: 'test-db', lsPrefix: (db) => `tt:db:${db}:`, backupMarker: 'test-db', backupFilePrefix: 'test-backup' },
    settings: { defaults: { theme: 'system', dailyNew: 10, voice: '' }, options: {}, appearanceKeys: ['theme'], mirrorKeys: ['theme'] },
    progress: { itemTypes: ['a', 'b'], recordDefaults: { display: 1 }, defaultDisplay: (type) => (type === 'a' ? 3 : 1), afterAnswer: (rec) => ({ ...rec, touched: true }) },
    i18n: { languages: [['en', 'English'], ['ja', '日本語']], tables: { en: { hello: 'Hello {name}', n_items: '{n} item{s}', close: 'Shut' } }, loaders: { ja: async () => ({ default: { hello: 'こんにちは {name}' } }) }, locale: (l) => (l === 'ja' ? 'ja-JP' : undefined) },
    script: { cls: 'jp', lang: 'ja' },
    levels: { name: (id) => id.toUpperCase() },
    speech: { locale: 'ja-JP', isVoice: () => true, region: () => 0, preferred: [], prepareText: (x) => x, sample: 'あ' },
    routes: {},
    search: { available: async () => true, run: async () => [] },
    ...over
  };
}
