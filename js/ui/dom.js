/* DOM helpers. The generic ones (h, append, icon, formatters) are shared and
   live in core/ui/dom.js; the Japanese-specific markup stays here. */
import { h } from '../../core/ui/dom.js';

export * from '../../core/ui/dom.js';

/** Japanese text span with lang="ja" so screen readers switch voices. */
export function jp(text, cls = '') {
  return h('span', { class: `jp ${cls}`.trim(), lang: 'ja' }, text);
}

/** Ruby text: base with reading above. kind 'furigana' (kana) or 'romaji'. */
export function ruby(base, reading, kind = 'furigana') {
  const r = h('ruby', { lang: 'ja' }, base);
  r.append(h('rp', null, '('), h('rt', { class: kind === 'romaji' ? 'romaji' : '' }, reading), h('rp', null, ')'));
  return r;
}
