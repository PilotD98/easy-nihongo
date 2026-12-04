/* Easy Nihongo language pack: everything the shared engine (core/) needs to
   know about this app. See core/pack.js for the interface. Registering the
   pack is this module's side effect, so js/app.js imports it first.

   Storage names here are what existing installs already use ("kotoba-path" was
   the app's first name). Never change them: progress, settings, profiles,
   backups and friend links hang off them. */
import { definePack } from '../../core/pack.js';
import { afterAnswer } from '../engine/scaffold.js';
import { ttsText } from '../engine/speech-text.js';
import * as pron from './pron.js';
import en from './en.js';

export const pack = definePack({
  id: 'ja',
  appName: 'Easy Nihongo',
  appVersion: '1.6.0',

  storage: {
    ns: 'kp',
    baseDb: 'kotoba-path',
    /* The default profile's fallback keys have no database segment ("kp:db:progress:…"),
       because they predate profiles; other profiles use "kp:db:<db>:…". */
    lsPrefix: (dbName) => `kp:db:${dbName === 'kotoba-path' ? '' : dbName + ':'}`,
    backupMarker: 'kotoba-path',
    backupFilePrefix: 'easy-nihongo-backup'
  },

  settings: {
    defaults: Object.freeze({
      // Appearance
      theme: 'system',        // system | light | dark
      fontSize: 'medium',     // small | medium | large | xlarge
      jpFont: 'sans',         // sans | serif
      motion: 'system',       // system | reduce | full
      // Script scaffolding (per-item automatic levels can be overridden here)
      romaji: 'auto',         // auto | always | never
      furigana: 'auto',       // auto | always | never
      // Study plan
      dailyNew: 10,           // new items per day
      dailyReviewCap: 100,    // max reviews scheduled per day; the rest spill to later days
      audioRate: 1.0,         // 0.7 | 1.0
      voice: '',              // name of a speechSynthesis voice; '' = best available
      autoplayAudio: true,
      // Flags
      onboarded: false
    }),
    options: Object.freeze({
      theme: [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']],
      fontSize: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['xlarge', 'Extra large']],
      jpFont: [['sans', 'Sans (Noto Sans JP)'], ['serif', 'Textbook serif (Noto Serif JP)']],
      motion: [['system', 'System'], ['reduce', 'Reduced'], ['full', 'Full']],
      romaji: [['auto', 'Automatic (recommended)'], ['always', 'Always show romaji'], ['never', 'Never show romaji (Japanese only)']],
      furigana: [['auto', 'Automatic (recommended)'], ['always', 'Always show furigana'], ['never', 'Never show furigana']],
      audioRate: [['0.7', '0.7× (slow)'], ['1', '1.0× (natural)']]
    }),
    appearanceKeys: ['theme', 'fontSize', 'jpFont', 'motion'],
    mirrorKeys: ['theme', 'fontSize', 'jpFont', 'motion']
  },

  progress: {
    itemTypes: ['kana', 'kanji', 'vocab', 'grammar', 'sentence', 'reading'],
    recordDefaults: { display: 0 },
    /* Kanji and grammar start with furigana (3); kana items with romaji ruby (1). */
    defaultDisplay: (type) => (type === 'kanji' || type === 'grammar' ? 3 : 1),
    afterAnswer
  },

  i18n: {
    languages: [['en', 'English']],
    tables: { en },
    locale: () => undefined
  },

  script: { cls: 'jp', lang: 'ja' },

  levels: { name: (id) => String(id).toUpperCase() },

  speech: {
    locale: 'ja-JP',
    isVoice: (v) => /^ja(-|_|$)/i.test(v?.lang || ''),
    region: () => 0,
    /* Higher-quality voices first: premium/enhanced downloads, then the natural
       system voices, then whatever else is installed. */
    preferred: [/premium/i, /enhanced/i, /o-ren/i, /kyoko/i, /google 日本語/i, /nanami/i, /keita/i, /ayumi/i, /haruka/i, /ichiro/i, /hattori/i, /microsoft .* japan/i],
    /* Pass the line's `romaji` (to read particle は/へ as wa/e in kana text) and, when
       there is one, its `kanji` spelling, which the engine reads most naturally. */
    prepareText: (text, opts) => ttsText(text, opts),
    sample: 'こんにちは'
  },

  routes: {
    home: () => import('../views/home.js'),
    learn: () => import('../views/learn.js'),
    review: () => import('../views/review.js'),
    speak: () => import('../views/speak.js'),
    read: () => import('../views/read.js'),
    progress: () => import('../views/progress.js'),
    settings: () => import('../views/settings.js'),
    about: () => import('../views/about.js'),
    lesson: () => import('../views/lesson.js'),
    unit: () => import('../views/unit.js'),
    placement: () => import('../views/placement.js'),
    mock: () => import('../views/mock.js'),
    exam: () => import('../views/exam.js'),
    guides: () => import('../views/guides.js')
  },

  search: {
    available: async () => (await (await import('../content/loader.js')).availableLevels()).length > 0,
    run: async (query) => (await (await import('../content/loader.js')).searchContent(query)).map((r) => ({ ...r, text: r.jp }))
  },

  /* Pronunciation feedback: mora from the recogniser, pitch accent from the recording. */
  pron
});
