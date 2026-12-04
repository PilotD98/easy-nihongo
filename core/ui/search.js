/* Global quick lookup: searches everything in the loaded curriculum through the
   pack's search adapter. Opens with the search button or the "/" key.
   A result is { id, text, reading, meaning, type, level }. */
import { h, cjk, levelName } from './dom.js';
import { openSheet } from './dialog.js';
import { pack } from '../pack.js';
import { t, has } from '../i18n.js';

let open = false;

export function openSearch() {
  if (open) return;
  open = true;
  const input = h('input', {
    class: 'search-input', type: 'search', placeholder: t('search_placeholder'),
    'aria-label': t('search_label'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search'
  });
  const list = h('ul', { class: 'search-results', role: 'listbox', 'aria-label': t('results') });
  const status = h('div', { class: 'search-empty', role: 'status' });
  const body = h('div', null, input, status, list);
  const sheet = openSheet({ title: t('quick_lookup'), body, onClose: () => { open = false; } });

  let timer = null, seq = 0;
  pack().search.available().then((ok) => { status.textContent = ok ? t('type_to_search') : t('no_content_yet'); })
    .catch(() => { status.textContent = t('index_failed'); });

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++seq;
      const q = input.value.trim();
      if (!q) { list.replaceChildren(); return; }
      const results = await pack().search.run(q).catch(() => []);
      if (mine !== seq) return;
      list.replaceChildren(...results.map((r) =>
        h('li', { role: 'option' }, h('a', { href: `#/learn/item/${encodeURIComponent(r.id)}`, onClick: () => sheet.close() },
          cjk(r.text, `r-${pack().script.cls}`),
          h('span', null, h('div', null, r.meaning || ''), h('div', { class: 'r-meta' }, [r.reading, has(`type_${r.type}`) ? t(`type_${r.type}`) : r.type, levelName(r.level)].filter(Boolean).join(' · ')))
        ))
      ));
      status.textContent = results.length ? t('n_results', { n: results.length }) : t('no_matches');
    }, 120);
  });
  setTimeout(() => input.focus(), 30);
}
