/* Easy Nihongo service worker: this app's configuration. The logic is shared with
   the sibling app and lives in core/sw-core.js (see the strategy notes there).

   Bump VERSION whenever shell files change so installed apps pick up the new
   build: the worker installs in the background, the app shows "A new version
   is ready", and the old shell cache is deleted when the new worker takes over.
   Kana and N5 data are stored at install; the other levels (about 5 MB) are
   stored when first opened or all at once from Settings.
   `node scripts/check-core.mjs` fails if a file under js/ or css/ is missing
   from `shell` below. Core's own files are listed in core/sw-files.js. */

const VERSION = '1.6.0';

self.SW_CONFIG = {
  version: VERSION,
  prefix: 'kp',   // cache names: kp-shell-<version>, kp-data, kp-fonts. Never change.

  // Content stored at install so the beginner path works offline straight away.
  // Higher levels are cached when first opened or via Settings → Offline content.
  coreData: [
    './data/index.json',
    './data/orientation.json',
    './data/kana.json',
    './data/strokes/hiragana.json',
    './data/katakana.json',
    './data/strokes/katakana.json',
    './data/speaking.json',
    './data/situations.json',
    './data/guides.json',
    './data/strokes/kanji-n5.json',
    './data/n5/kanji.json',
    './data/n5/vocab.json',
    './data/n5/grammar.json',
    './data/n5/readings.json',
    './data/n5/listening.json',
    './data/n5/units.json'
  ],

  shell: [
    './',
    './index.html',
    './manifest.webmanifest',
    './css/lesson.css',
    './css/n5.css',
    './css/theme.css',
    './js/app.js',
    './js/content/ids.js',
    './js/content/kana.js',
    './js/content/loader.js',
    './js/content/n5.js',
    './js/content/speaking.js',
    './js/engine/accent.js',
    './js/engine/furigana.js',
    './js/engine/mora.js',
    './js/engine/placement.js',
    './js/engine/romaji.js',
    './js/engine/scaffold.js',
    './js/engine/speech-text.js',
    './js/lang/en.js',
    './js/lang/pack.js',
    './js/lang/pron.js',
    './js/ui/dom.js',
    './js/ui/exam-n5.js',
    './js/ui/kanatext.js',
    './js/ui/kanjitext.js',
    './js/ui/pitch.js',
    './js/ui/quiz-n5.js',
    './js/ui/quiz.js',
    './js/ui/stroke.js',
    './js/ui/tracepad.js',
    './js/views/about.js',
    './js/views/exam.js',
    './js/views/guides.js',
    './js/views/home.js',
    './js/views/item.js',
    './js/views/kana-stage.js',
    './js/views/learn.js',
    './js/views/lesson.js',
    './js/views/mock.js',
    './js/views/n5-stage.js',
    './js/views/orientation.js',
    './js/views/placement.js',
    './js/views/progress.js',
    './js/views/read.js',
    './js/views/reading.js',
    './js/views/review.js',
    './js/views/settings.js',
    './js/views/speak-session.js',
    './js/views/speak.js',
    './js/views/unit.js',
    './assets/icons/icon.svg',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png',
    './assets/icons/icon-maskable-512.png',
    './assets/icons/apple-touch-icon.png'
  ]
};

importScripts('./core/sw-files.js', './core/sw-core.js');
