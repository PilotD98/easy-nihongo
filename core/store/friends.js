/* Friend streaks. One client for every app built on this core, so a learner in
   Easy Nihongo and a learner in Easy Chinese talk to the same Friend Streak
   service (core/friends-config.js) and can share a streak.

   Only three things ever leave the device, and only after the learner turns
   friend streaks on: a nickname, which app they use, and the calendar dates
   they studied. Lesson content, answers and scores stay here.

   The device identity ({ id, secret, name }) is kept in localStorage per local
   profile, not in IndexedDB, so it is never written into backup files. */
import { FRIENDS_API } from '../friends-config.js';
import { pack } from '../pack.js';
import { dbNameFor } from './profiles.js';
import { days, dayKey } from './days.js';

/** This app's code on the service: 'ja' (Easy Nihongo) or 'zh' (Easy Chinese). */
export function appCode() { return pack().id; }
export const APP_LINKS = {
  ja: 'https://pilotd98.github.io/easy-nihongo/',
  zh: 'https://pilotd98.github.io/easy-chinese/'
};
const SYNC_DAYS = 60;                          // re-sent each sync, so offline days catch up
const KEY = () => `${dbNameFor()}:friends`;
const SENT_KEY = () => `${dbNameFor()}:friends-sent`;

export class FriendsError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

export function friendsAvailable() { return !!FRIENDS_API; }

export function identity() {
  try { const v = JSON.parse(localStorage.getItem(KEY()) || 'null'); return v && v.id && v.secret ? v : null; }
  catch { return null; }
}

function saveIdentity(v) {
  try {
    if (v) localStorage.setItem(KEY(), JSON.stringify(v));
    else { localStorage.removeItem(KEY()); localStorage.removeItem(SENT_KEY()); }
  } catch { /* storage unavailable */ }
}

async function api(method, path, body) {
  if (!FRIENDS_API) throw new FriendsError('not_configured');
  const me = identity();
  const headers = { 'Content-Type': 'application/json' };
  if (me) headers.Authorization = `Bearer ${me.id}.${me.secret}`;
  let res;
  try {
    res = await fetch(FRIENDS_API + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new FriendsError('offline');
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    // The server forgot this device (account erased elsewhere): drop the stale identity.
    if (res.status === 401 && me) saveIdentity(null);
    throw new FriendsError(data.error || `http_${res.status}`, res.status);
  }
  return data;
}

/** Turn friend streaks on for this profile. */
export async function join(name) {
  const { id, secret } = await api('POST', '/v1/register', { name, app: appCode() });
  saveIdentity({ id, secret, name });
  await syncDays().catch(() => {});
  return identity();
}

export async function rename(name) {
  await api('POST', '/v1/profile', { name, app: appCode() });
  const me = identity();
  if (me) saveIdentity({ ...me, name });
}

/** Turn friend streaks off and erase this learner from the service. */
export async function leave() {
  try { await api('DELETE', '/v1/me'); }
  finally { saveIdentity(null); }
}

/** Send the recent days with any study activity (idempotent on the server). */
export async function syncDays() {
  if (!friendsAvailable() || !identity()) return;
  const rows = await days.recent(SYNC_DAYS);
  const active = rows.filter((r) => r.seconds > 0 || r.reviews > 0 || r.newItems > 0).map((r) => r.id);
  await api('POST', '/v1/checkin', { days: active });
  try { localStorage.setItem(SENT_KEY(), active.includes(dayKey()) ? dayKey() : ''); } catch { /* ignore */ }
}

/** Called after study activity is logged: report today once, quietly. */
export function noteActivity() {
  if (!friendsAvailable() || !identity()) return;
  let sent = '';
  try { sent = localStorage.getItem(SENT_KEY()) || ''; } catch { /* ignore */ }
  if (sent === dayKey()) return;
  syncDays().catch(() => { /* offline: the next sync sends it */ });
}

export async function listFriends() {
  const { friends } = await api('GET', `/v1/friends?today=${dayKey()}`);
  return friends || [];
}

export async function createInvite() { return api('POST', '/v1/invite'); }

export async function acceptInvite(code) {
  return api('POST', '/v1/accept', { code, today: dayKey() });
}

export async function removeFriend(id) { return api('DELETE', `/v1/friends/${encodeURIComponent(id)}`); }

export function formatCode(code) { return code && code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code; }
