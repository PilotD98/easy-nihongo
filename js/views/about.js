/* About & credits. Every open-licensed source used by the app is listed here
   and in README.md, with its license. */
import { h, jp } from '../ui/dom.js';
import { appVersion } from '../../core/util/platform.js';

export const title = 'About';

const SOURCES = [
  { name: 'Noto Sans JP, Noto Serif JP', use: 'Japanese typefaces', license: 'SIL Open Font License 1.1', url: 'https://fonts.google.com/noto', status: 'in use' },
  { name: 'KanjiVG', use: 'Hiragana, katakana and kanji stroke-order diagrams', license: 'CC BY-SA 3.0', url: 'https://kanjivg.tagaini.net/', status: 'in use' },
  { name: 'KANJIDIC2 (EDRDG)', use: 'Kanji readings, meanings, stroke counts', license: 'EDRDG licence (CC BY-SA 4.0)', url: 'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project', status: 'in use' },
  { name: 'JMdict/EDICT (EDRDG)', use: 'Vocabulary readings and meanings', license: 'EDRDG licence (CC BY-SA 4.0)', url: 'https://www.edrdg.org/jmdict/j_jmdict.html', status: 'in use (verification)' },
  { name: 'Tatoeba', use: 'Example sentences', license: 'CC BY 2.0 FR', url: 'https://tatoeba.org/', status: 'not used yet (examples are original)' }
];

export async function render(el) {
  el.append(
    h('header', { class: 'page-head' }, h('h1', null, 'About Easy Nihongo'), h('p', { class: 'lede' }, jp('かんたん日本語'), ' — “the path of words”. Version ', appVersion(), '.')),
    h('section', { class: 'card' },
      h('h2', null, 'What it is'),
      h('p', null, 'A serious, calm study tool for Japanese: from the first hiragana to advanced reading and speaking, with progress measured against JLPT N5 → N1. Spaced repetition decides what you review; script support (romaji, kana, furigana) fades per character as you master it.'),
      h('p', null, 'No accounts, no servers, no analytics. Everything is stored on your device and can be exported as a JSON file.')
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Content sources and licenses'),
      h('p', { class: 'muted small' }, 'The JLPT has not published official vocabulary or kanji lists since 2010; level assignments follow commonly used community lists. No content is copied from commercial textbooks or apps.'),
      h('ul', { class: 'path' }, SOURCES.map((s) => h('li', { style: { gridTemplateColumns: '1fr auto' } },
        h('div', null, h('div', { class: 'step-title' }, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.name)), h('div', { class: 'step-sub' }, `${s.use} · ${s.license}`)),
        h('span', { class: 'pill' }, s.status)
      )))
    ),
    h('section', { class: 'card' },
      h('h2', null, 'Privacy'),
      h('p', null, 'Easy Nihongo makes no network requests except to load its own files, open-licensed curriculum data, and fonts. Speech synthesis and recognition use your browser’s built-in engines; on some platforms (Chrome, Safari) recognition sends audio to the browser vendor’s service while you use the Speak feature. Recordings stay in memory on this device and are discarded when you leave the page.')
    ),
    h('p', { class: 'small muted' }, 'Application code is released under the MIT License.')
  );
}
