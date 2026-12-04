/* Compact friend-streak card for the Home screen. Renders nothing unless friend
   streaks are turned on; fills in after the network answers so Home never waits. */
import { h } from '../ui/dom.js';
import { friendsAvailable, identity, listFriends } from '../store/friends.js';
import { L } from './friends-strings.js';

const MAX_ROWS = 3;

export function friendsHomeCard() {
  if (!friendsAvailable() || !identity()) return null;
  const list = h('ul', { class: 'fr-mini' });
  const card = h('section', { class: 'card', 'aria-labelledby': 'fr-home-h', hidden: true },
    h('div', { class: 'card-title' },
      h('h2', { id: 'fr-home-h' }, L('fr_home_title')),
      h('a', { class: 'btn', href: '#/friends' }, L('fr_home_all'))),
    list);

  listFriends().then((friends) => {
    if (!friends.length) return;
    const sorted = friends.slice().sort((a, b) => b.streak - a.streak);
    for (const f of sorted.slice(0, MAX_ROWS)) {
      const status = f.meToday && f.themToday ? L('fr_both_done')
        : f.meToday ? L('fr_wait_them', { name: f.name })
          : f.themToday ? L('fr_wait_me', { name: f.name }) : L('fr_neither');
      list.append(h('li', { class: 'fr-mini-row' },
        h('span', { class: `fr-mini-n ${f.meToday && f.themToday ? 'is-lit' : ''}` }, String(f.streak)),
        h('span', { class: 'grow' },
          h('strong', null, f.name), ' · ', h('span', { class: 'muted' }, L(f.app === 'zh' ? 'fr_learning_zh' : 'fr_learning_ja')),
          h('span', { class: 'small fr-status', style: { display: 'block' } }, status))));
    }
    if (sorted.length > MAX_ROWS) list.append(h('li', { class: 'small muted' }, L('fr_home_more', { n: sorted.length - MAX_ROWS })));
    card.hidden = false;
  }).catch(() => { /* offline: keep Home quiet */ });
  return card;
}
