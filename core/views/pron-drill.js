/* Pronunciation practice (#/pron): a short session of recordings chosen so the
   sounds the learner misses most come back first.
     #/pron                 weak sounds, capability notes, start
     #/pron?focus=<key>     practise items that contain one sound
     #/pron?item=<id>       practise a single item (linked from item pages)
   The items and everything language-specific come from the pack's
   pronunciation adapter; see core/views/pron-coach.js. */
import { h, append, icon, cjk } from '../ui/dom.js';
import { t } from '../i18n.js';
import { pack } from '../pack.js';
import { speak, canSpeak, initAudio, stopSpeaking } from '../ui/audio.js';
import { recognitionSupported } from '../ui/recognizer.js';
import { captureSupport } from '../speech/capture.js';
import { pronCoach } from './pron-coach.js';
import { pronState, rankWeak } from '../store/pron.js';
import { days } from '../store/days.js';

export const title = 'pron_title';
const SESSION = 8;

/** Pure: order the pool for a session. Items with weak sounds first, then least recently practised. */
export function pickItems(pool, state, { focus = null, size = SESSION, now = Date.now() } = {}) {
  const weak = new Map(rankWeak(state, { limit: 20 }).map((w, i) => [w.key, 20 - i]));
  const scored = pool
    .filter((p) => !focus || (p.sounds || []).includes(focus))
    .map((p, i) => {
      const seen = state.items?.[p.target.id];
      const weakness = (p.sounds || []).reduce((s, k) => s + (weak.get(k) || 0), 0);
      const stale = seen ? Math.min(30, (now - seen.at) / 86400000) : 31;       // days since last try; never tried counts most
      const low = seen ? (100 - seen.last) / 100 : 0.5;
      return { p, i, rank: weakness * 3 + stale * 0.2 + low * 5 };
    });
  scored.sort((a, b) => b.rank - a.rank || a.i - b.i);
  return scored.slice(0, size).map((x) => x.p);
}

export async function render(el, ctx) {
  const adapter = pack().pron;
  append(el, [h('header', { class: 'page-head' }, h('h1', null, t('pron_title')), h('p', { class: 'lede' }, t('pron_lede')))]);
  if (!adapter) { el.append(h('section', { class: 'card' }, h('p', { style: { margin: 0 } }, t('pron_empty')))); return; }
  await initAudio();
  const body = h('div');
  el.append(body);
  let coach = null;
  const startedAt = Date.now();
  let practised = false;

  const pool = await adapter.pool().catch(() => []);
  let state = await pronState();

  function hub() {
    const sup = captureSupport();
    const weak = rankWeak(state);
    const focus = ctx.params?.focus || null;
    body.replaceChildren(
      h('section', { class: 'card', 'aria-labelledby': 'pron-weak-h' },
        h('h2', { id: 'pron-weak-h' }, t('pron_weak_title')),
        weak.length
          ? h('ul', { class: 'pron-weak' }, weak.map((w) => h('li', null,
            h('a', { class: 'pron-weak-row', href: `#/pron?focus=${encodeURIComponent(w.key)}` },
              h('strong', null, adapter.soundLabel(w.key)),
              h('span', { class: 'small muted' }, t('pron_weak_rate', { pct: Math.round(w.rate * 100), n: w.n }))))))
          : h('p', { class: 'muted' }, t('pron_weak_none')),
        focus ? h('p', { class: 'small' }, t('pron_focus', { what: adapter.soundLabel(focus) }), ' · ', h('a', { href: '#/pron' }, t('pron_show_all'))) : null,
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-primary btn-lg', type: 'button', disabled: !pool.length, onClick: () => session(pickItems(pool, state, { focus })) }, icon('speak'), weak.length && !focus ? t('pron_start_weak') : t('pron_start'))),
        pool.length ? null : h('p', { class: 'small muted' }, t('pron_empty'))),
      h('details', { class: 'card' },
        h('summary', { class: 'pron-cap-summary' }, t('pron_cap_title')),
        h('ul', { class: 'speak-tips' },
          h('li', null, recognitionSupported() ? t('pron_cap_sr_yes') : t('pron_cap_sr_no')),
          h('li', null, sup.analysis ? t('pron_cap_pitch_yes') : t('pron_cap_pitch_no')),
          h('li', null, t('pron_limits')),
          h('li', null, t('pron_privacy')))));
  }

  function session(items) {
    if (!items.length) { hub(); return; }
    let idx = 0;
    const scores = [];
    const show = () => {
      coach?.stop(); coach = null; stopSpeaking();
      if (idx >= items.length) { summary(scores, items); return; }
      const { target } = items[idx];
      const foot = h('div', { class: 'lesson-foot' }, h('button', { class: 'btn btn-block', type: 'button', onClick: () => { idx += 1; show(); } }, t('pron_skip')));
      const nextBtn = () => h('button', { class: 'btn btn-primary btn-lg btn-block speak-next', type: 'button', onClick: () => { idx += 1; show(); } }, t('pron_next'));
      coach = pronCoach(target, { onScore: (s) => { practised = true; scores.push({ id: target.id, ...s }); foot.replaceChildren(nextBtn()); } });
      body.replaceChildren(
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('span', { class: 'small muted' }, t('pron_item_of', { n: idx + 1, total: items.length })),
          h('a', { class: 'btn', href: '#/speak' }, t('pron_back_speak'))),
        h('div', { class: 'bar' }, h('span', { style: { width: `${(idx / items.length) * 100}%` } })),
        h('section', { class: 'card' },
          h('div', { class: 'speak-phrase' },
            h('div', { class: `speak-${pack().script.cls}` }, adapter.renderTarget ? adapter.renderTarget(target) : cjk(target.text)),
            target.reading && !adapter.renderTarget ? h('div', { class: 'muted' }, target.reading) : null,
            target.meaning ? h('div', { class: 'muted' }, target.meaning) : null),
          canSpeak() ? h('div', { class: 'btn-row' },
            h('button', { class: 'btn', type: 'button', onClick: () => speak(target.speak.text, { ...(target.speak.opts || {}), rate: 1 }) }, icon('speak'), t('pron_model')),
            h('button', { class: 'btn', type: 'button', onClick: () => speak(target.speak.text, { ...(target.speak.opts || {}), rate: 0.7 }) }, '0.7×')) : null,
          h('hr'),
          coach.el,
          foot));
      window.scrollTo(0, 0);
    };
    show();
  }

  function summary(scores, items) {
    const measured = scores.filter((s) => !s.self);
    const avg = scores.length ? Math.round(scores.reduce((a, s) => a + s.score, 0) / scores.length) : null;
    body.replaceChildren(h('section', { class: 'card' },
      h('h2', null, t('pron_done_title')),
      h('div', { class: 'stat-grid' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, avg == null ? '—' : `${avg}%`), h('div', { class: 'stat-label' }, t('pron_done_avg'))),
        h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, `${measured.length} / ${items.length}`), h('div', { class: 'stat-label' }, t('pron_done_checked')))),
      h('div', { class: 'btn-row', style: { marginTop: '16px' } },
        h('button', { class: 'btn btn-primary', type: 'button', onClick: async () => { state = await pronState(); hub(); window.scrollTo(0, 0); } }, t('pron_again')),
        h('a', { class: 'btn', href: '#/speak' }, t('pron_back_speak')))));
  }

  const only = ctx.params?.item ? pool.filter((p) => p.target.id === ctx.params.item) : null;
  if (only && only.length) session(only); else hub();

  return () => {
    coach?.stop(); stopSpeaking();
    if (practised) days.log({ seconds: Math.round((Date.now() - startedAt) / 1000) });
  };
}
