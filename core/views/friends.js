/* Friends: shared streaks with learners in Easy Nihongo or Easy Chinese.
   One view for every app; text comes from core/strings (keys fr_*). */
import { h, append, icon } from '../ui/dom.js';
import { toast } from '../ui/toast.js';
import { confirm, openSheet } from '../ui/dialog.js';
import { activeProfile } from '../store/profiles.js';
import {
  friendsAvailable, identity, join, rename, leave, listFriends,
  createInvite, acceptInvite, removeFriend, syncDays, formatCode, APP_LINKS, FriendsError
} from '../store/friends.js';
import { t as L, locale } from '../i18n.js';

export const title = 'fr_title';

function dayInitial(day) {
  return new Intl.DateTimeFormat(locale(), { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

export async function render(el, ctx) {
  append(el, [
    h('header', { class: 'page-head' },
      h('h1', null, L('fr_title')),
      h('p', { class: 'lede' }, L('fr_lede')))
  ]);

  if (!friendsAvailable()) {
    el.append(h('section', { class: 'card' }, h('p', { style: { margin: 0 } }, L('fr_not_setup'))));
    return;
  }

  const body = h('div');
  el.append(body);
  const refresh = () => (identity() ? renderJoined(body, refresh, ctx) : renderJoin(body, refresh));
  await refresh();

  const onVisible = () => { if (document.visibilityState === 'visible' && identity()) refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  return () => document.removeEventListener('visibilitychange', onVisible);
}

/* ---------- not joined yet ---------- */

function renderJoin(body, refresh) {
  const profileName = activeProfile()?.name;
  const input = h('input', {
    type: 'text', class: 'input', id: 'fr-name', maxlength: 24, autocomplete: 'nickname',
    value: profileName && profileName !== 'Me' ? profileName : '', placeholder: L('fr_nickname')
  });
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('check'), L('fr_turn_on'));
  const form = h('form', {
    onSubmit: async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      btn.disabled = true;
      try { await join(name); await refresh(); }
      catch (err) { toast(errorText(err)); btn.disabled = false; }
    }
  },
  h('div', { class: 'field' },
    h('label', { for: 'fr-name' }, L('fr_nickname')), input,
    h('span', { class: 'hint' }, L('fr_nickname_hint'))),
  h('div', { class: 'btn-row' }, btn));

  body.replaceChildren(
    h('section', { class: 'card', 'aria-labelledby': 'fr-join-h' },
      h('h2', { id: 'fr-join-h' }, L('fr_how_title')),
      h('ol', { class: 'fr-steps' },
        h('li', null, L('fr_how_1')), h('li', null, L('fr_how_2')), h('li', null, L('fr_how_3'))),
      form,
      h('p', { class: 'small muted', style: { marginBottom: 0 } }, L('fr_privacy')))
  );
  setTimeout(() => { if (!input.value) input.focus(); }, 50);
}

/* ---------- joined ---------- */

async function renderJoined(body, refresh, ctx) {
  const me = identity();
  const listCard = h('section', { class: 'card', 'aria-labelledby': 'fr-list-h', 'aria-busy': 'true' },
    h('div', { class: 'card-title' },
      h('h2', { id: 'fr-list-h' }, L('fr_your_friends')),
      h('button', { class: 'btn', type: 'button', onClick: () => refresh() }, L('fr_refresh'))),
    h('p', { class: 'muted' }, L('fr_loading')));

  body.replaceChildren(listCard, inviteCard(refresh, ctx), accountCard(me, refresh));

  try {
    await syncDays().catch(() => {});
    const friends = await listFriends();
    listCard.removeAttribute('aria-busy');
    listCard.lastChild.remove();
    if (!friends.length) listCard.append(h('p', { class: 'muted', style: { marginBottom: 0 } }, L('fr_none')));
    else listCard.append(h('ul', { class: 'fr-list' }, friends.map((f) => friendRow(f, refresh))));
  } catch (err) {
    listCard.removeAttribute('aria-busy');
    listCard.lastChild.replaceWith(h('p', { class: 'muted', style: { marginBottom: 0 } }, errorText(err)));
    if (!identity()) refresh(); // the service no longer knows this device
  }
}

function friendRow(f, refresh) {
  const status = f.meToday && f.themToday ? L('fr_both_done')
    : f.meToday ? L('fr_wait_them', { name: f.name })
      : f.themToday ? L('fr_wait_me', { name: f.name })
        : L('fr_neither');
  const lit = f.meToday && f.themToday;

  return h('li', { class: 'fr-friend' },
    h('div', { class: `fr-streak ${f.streak ? 'is-on' : ''} ${lit ? 'is-lit' : ''}`, 'aria-hidden': 'true' },
      h('span', { class: 'fr-streak-n' }, String(f.streak)),
      h('span', { class: 'fr-streak-u' }, L(f.streak === 1 ? 'fr_day_short' : 'fr_days_short'))),
    h('div', { class: 'fr-main' },
      h('div', { class: 'fr-name-row' },
        h('strong', { class: 'fr-name' }, f.name),
        h('span', { class: `pill fr-app fr-app-${f.app}` }, L(f.app === 'zh' ? 'fr_learning_zh' : 'fr_learning_ja'))),
      h('div', { class: 'sr-only' }, f.streak ? L('fr_streak', { n: f.streak }) : L('fr_no_streak')),
      h('div', { class: 'small fr-status' }, status),
      weekStrip(f),
      f.best > f.streak ? h('div', { class: 'small muted' }, L('fr_best', { n: f.best })) : null),
    h('button', {
      class: 'icon-btn fr-remove', type: 'button', 'aria-label': L('fr_remove_q', { name: f.name }), title: L('fr_remove'),
      onClick: async () => {
        const ok = await confirm({ title: L('fr_remove_q', { name: f.name }), body: L('fr_remove_body', { name: f.name }), confirmLabel: L('fr_remove'), danger: true });
        if (!ok) return;
        try { await removeFriend(f.id); refresh(); } catch (err) { toast(errorText(err)); }
      }
    }, icon('trash')));
}

function weekStrip(f) {
  return h('div', { class: 'fr-week', role: 'img', 'aria-label': L('fr_week_label') },
    f.week.map((d) => {
      const cls = d.me && d.them ? 'both' : (d.me || d.them) ? 'one' : 'none';
      const who = d.me && d.them ? L('fr_both') : d.me ? L('fr_you') : d.them ? f.name : '—';
      return h('span', { class: `fr-day fr-${cls}`, title: `${d.day}: ${who}` },
        h('span', { class: 'fr-dot' }), h('span', { class: 'fr-dow' }, dayInitial(d.day)));
    }));
}

function inviteCard(refresh, ctx) {
  const codeBox = h('div', { class: 'fr-code-box', hidden: true });
  const makeBtn = h('button', { class: 'btn btn-primary', type: 'button', onClick: makeCode }, icon('plus'), L('fr_make_code'));

  async function makeCode() {
    makeBtn.disabled = true;
    try {
      const { code } = await createInvite();
      const pretty = formatCode(code);
      const text = L('fr_share_text', { code: pretty, link: APP_LINKS.ja, link2: APP_LINKS.zh });
      codeBox.replaceChildren(
        h('div', { class: 'fr-code', 'aria-label': L('fr_code_label') }, pretty),
        h('p', { class: 'small muted' }, L('fr_invite_expiry')),
        h('div', { class: 'btn-row' },
          navigator.share ? h('button', { class: 'btn btn-primary', type: 'button', onClick: () => navigator.share({ text }).catch(() => {}) }, L('fr_share')) : null,
          h('button', { class: 'btn', type: 'button', onClick: () => copy(text) }, L('fr_copy'))));
      codeBox.hidden = false;
      makeBtn.replaceChildren(L('fr_new_code'));
      makeBtn.classList.remove('btn-primary');
    } catch (err) { toast(errorText(err)); }
    makeBtn.disabled = false;
  }

  const input = h('input', {
    type: 'text', class: 'input fr-code-input', id: 'fr-code', inputmode: 'text', autocapitalize: 'characters',
    autocomplete: 'off', spellcheck: 'false', maxlength: 12, placeholder: 'ABCD-2345', value: ctx.params?.code || ''
  });
  const addBtn = h('button', { class: 'btn', type: 'submit' }, L('fr_add'));
  const form = h('form', {
    class: 'fr-add',
    onSubmit: async (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (!code) { input.focus(); return; }
      addBtn.disabled = true;
      try {
        const res = await acceptInvite(code);
        toast(res.already ? L('fr_already', { name: res.friend?.name || '' }) : L('fr_added', { name: res.friend?.name || '' }));
        input.value = '';
        refresh();
      } catch (err) { toast(errorText(err)); }
      addBtn.disabled = false;
    }
  }, h('label', { for: 'fr-code', class: 'sr-only' }, L('fr_have_code')), input, addBtn);

  return h('section', { class: 'card', 'aria-labelledby': 'fr-inv-h' },
    h('h2', { id: 'fr-inv-h' }, L('fr_invite_title')),
    h('p', null, L('fr_invite_blurb')),
    h('div', { class: 'btn-row' }, makeBtn),
    codeBox,
    h('h3', { style: { marginTop: '20px' } }, L('fr_have_code')),
    form);
}

function accountCard(me, refresh) {
  return h('section', { class: 'card', 'aria-labelledby': 'fr-acct-h' },
    h('h2', { id: 'fr-acct-h' }, L('fr_settings')),
    h('p', null, L('fr_shown_as'), ' ', h('strong', null, me.name)),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', type: 'button', onClick: () => renameSheet(me, refresh) }, icon('edit'), L('fr_rename')),
      h('button', {
        class: 'btn btn-danger', type: 'button',
        onClick: async () => {
          const ok = await confirm({ title: L('fr_leave_q'), body: L('fr_leave_body'), confirmLabel: L('fr_leave'), danger: true });
          if (!ok) return;
          try { await leave(); } catch (err) { toast(errorText(err)); }
          refresh();
        }
      }, L('fr_leave'))),
    h('p', { class: 'small muted', style: { marginBottom: 0 } }, L('fr_privacy')));
}

function renameSheet(me, refresh) {
  const input = h('input', { type: 'text', class: 'input', value: me.name, maxlength: 24, autocomplete: 'nickname', 'aria-label': L('fr_nickname') });
  openSheet({
    title: L('fr_rename'),
    body: h('div', null, h('label', { class: 'field' }, h('span', { class: 'field-label' }, L('fr_nickname')), input)),
    actions: [{ label: L('fr_cancel') }, {
      label: L('fr_save'), primary: true,
      onClick: () => {
        const v = input.value.trim();
        if (!v) { input.focus(); return false; }
        rename(v).then(refresh).catch((err) => toast(errorText(err)));
      }
    }]
  });
  setTimeout(() => input.focus(), 50);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast(L('fr_copied')); }
  catch { toast(text, { duration: 12000 }); }
}

export function errorText(err) {
  const code = err instanceof FriendsError ? err.code : 'unknown';
  if (code === 'offline') return L('fr_offline');
  if (code === 'code_not_found' || code === 'bad_code') return L('fr_err_code');
  if (code === 'own_code') return L('fr_err_own');
  if (code === 'too_many_friends') return L('fr_err_full');
  if (code === 'name_required') return L('fr_nickname_hint');
  if (code === 'unauthorized') return L('fr_err_signed_out');
  if (code === 'bad_today') return L('fr_err_clock');
  return L('fr_err_generic', { code });
}
