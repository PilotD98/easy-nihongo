/* Card for the Speak screen: the way into pronunciation practice, with the
   learner's weakest sounds listed once there are any. Renders at once and
   fills in the weak sounds when the store answers. */
import { h, icon } from '../ui/dom.js';
import { t } from '../i18n.js';
import { pack } from '../pack.js';
import { weakSounds } from '../store/pron.js';

export function pronCard() {
  const adapter = pack().pron;
  if (!adapter) return null;
  const weak = h('p', { class: 'small', hidden: true });
  const card = h('section', { class: 'card card-accent', 'aria-labelledby': 'pron-card-h' },
    h('div', { class: 'card-title' },
      h('h2', { id: 'pron-card-h' }, t('pron_card_title')),
      h('a', { class: 'btn btn-primary', href: '#/pron' }, icon('speak'), t('pron_card_open'))),
    h('p', { class: 'muted' }, t('pron_card_blurb')),
    weak);
  weakSounds({ limit: 4 }).then((list) => {
    if (!list.length) return;
    weak.append(`${t('pron_weak_title')}: `, ...list.flatMap((w, i) => [i ? ', ' : '', h('a', { href: `#/pron?focus=${encodeURIComponent(w.key)}` }, adapter.soundLabel(w.key))]));
    weak.hidden = false;
  }).catch(() => {});
  return card;
}
