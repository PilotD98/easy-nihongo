import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installDom, fakePack } from './helpers.mjs';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dom = installDom();
const { definePack, validatePack, pack, _resetPack, hasPack } = await import('../pack.js');

test('every core module can be imported before a pack is registered', async () => {
  _resetPack();
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'test') walk(p); }
      else if (p.endsWith('.js') && !/sw-(core|files)\.js$/.test(p) && !p.endsWith('capture-worklet.js')) files.push(p);
    }
  })(CORE);
  assert.ok(files.length > 30);
  for (const f of files) await import(pathToFileURL(f).href);     // throws if a module reads the pack at load time
  assert.equal(hasPack(), false);
  assert.throws(() => pack(), /No language pack registered/);
});

test('validatePack lists what is missing', () => {
  assert.deepEqual(validatePack(fakePack()), []);
  const broken = fakePack(); delete broken.storage.baseDb; broken.speech.isVoice = 'yes'; broken.i18n.tables = { ja: {} };
  const errors = validatePack(broken).join('; ');
  assert.match(errors, /missing storage\.baseDb/);
  assert.match(errors, /speech\.isVoice must be a function/);
  assert.match(errors, /i18n\.tables\.en is required/);
  assert.throws(() => definePack(broken), /Invalid language pack/);
  assert.match(validatePack(fakePack({ pron: { targetFor() {} } })).join(';'), /pron\.scoreTranscript must be a function/);
});

test('profiles: database and key names come from the pack and keep the legacy shapes', async () => {
  definePack(fakePack());
  const p = await import('../store/profiles.js');
  assert.equal(p.dbNameFor(), 'test-db');
  assert.equal(p.appearanceKeyFor(), 'tt:appearance');
  const id = p.createProfile('Second');
  assert.equal(p.dbNameFor(id), `test-db--${id}`);
  assert.equal(p.appearanceKeyFor(id), `tt:appearance:${id}`);
  assert.ok(dom.store.has('tt:profiles'));
  assert.equal(p.switchProfile(id), true);
  assert.equal(p.dbNameFor(), `test-db--${id}`);
  assert.equal(p.switchProfile('default'), true);
});

test('i18n: pack strings win over core strings, {app} and plurals are filled, missing keys fall back', async () => {
  definePack(fakePack());
  const { t, has, setLanguage, language, locale } = await import('../i18n.js');
  await setLanguage('en');
  assert.equal(t('hello', { name: 'Aki' }), 'Hello Aki');
  assert.equal(t('close'), 'Shut');                         // pack overrides core's "Close"
  assert.equal(t('cancel'), 'Cancel');                      // core string
  assert.equal(t('update_ready'), 'A new version of Test App is ready.');
  assert.equal(t('n_items', { n: 1 }), '1 item');
  assert.equal(t('n_items', { n: 3 }), '3 items');
  assert.equal(has('fr_title'), true);
  assert.equal(has('no_such_key'), false);
  await setLanguage('ja');
  assert.equal(language(), 'ja');
  assert.equal(locale(), 'ja-JP');
  assert.equal(t('hello', { name: 'Aki' }), 'こんにちは Aki');
  assert.equal(t('cancel'), 'キャンセル');                    // core's Japanese table
  assert.equal(t('n_items', { n: 2 }), '2 items');          // pack English fallback
  await setLanguage('xx');
  assert.equal(language(), 'en');
});

test('core string tables have the same keys in English and Japanese', async () => {
  const en = (await import('../strings/en.js')).default, ja = (await import('../strings/ja.js')).default;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ja).sort());
});

test('stores on the localStorage fallback: settings, progress, days, backup round trip', async () => {
  definePack(fakePack());
  const { db } = await import('../store/db.js');
  const { settings } = await import('../store/settings.js');
  const { progress, newRecord } = await import('../store/progress.js');
  const { days, dayKey } = await import('../store/days.js');
  const backup = await import('../store/backup.js');
  assert.equal(await db.isLocalMode(), true);               // node has no IndexedDB
  await settings.load();
  await settings.set('dailyNew', 25);
  await assert.rejects(() => settings.set('nope', 1), /Unknown setting/);
  const rec = newRecord('a:1', 'a');
  assert.equal(rec.display, 1);                             // recordDefaults from the pack
  await progress.save({ ...rec, reps: 2, stability: 10 });
  await days.log({ reviews: 3, answered: 3, correct: 2 });
  await db.put('meta', { id: 'pron:v1', value: { sounds: { x: { n: 1, ok: 1 } }, items: {} } });
  assert.ok([...dom.store.keys()].some((k) => k.startsWith('tt:db:test-db:progress:')), 'fallback keys use the pack prefix');
  assert.equal(document.documentElement.dataset.theme, 'system');
  assert.equal(JSON.parse(dom.store.get('tt:appearance')).theme, 'system');

  const file = JSON.parse(JSON.stringify(await backup.buildExport()));
  assert.deepEqual([file.app, file.schema, file.appVersion], ['test-db', 1, '9.9.9']);
  assert.equal(file.progress[0].stage, 'familiar');
  assert.equal(backup.validateImport(file).ok, true);
  assert.equal(backup.validateImport({ ...file, app: 'other' }).ok, false);
  assert.match(backup.validateImport({ ...file, app: 'other' }).errors[0], /not an? Test App backup/);
  assert.equal(backup.validateImport({ ...file, schema: 2 }).ok, false);

  await backup.clearAllData();
  assert.equal((await progress.all()).length, 0);
  assert.equal(settings.get('dailyNew'), 10);
  const summary = await backup.applyImport(file, { mode: 'replace' });
  assert.equal(summary.progress, 1);
  assert.equal((await progress.get('a:1')).reps, 2);
  assert.equal(settings.get('dailyNew'), 25);
  assert.equal((await days.get(dayKey())).reviews, 3);
  assert.equal((await db.get('meta', 'pron:v1')).value.sounds.x.n, 1, 'pronunciation tallies travel in backups');
  // merge keeps the newer record and the larger day totals
  const older = { ...file, progress: [{ ...file.progress[0], reps: 1, updatedAt: '2000-01-01T00:00:00.000Z' }], days: [{ ...file.days[0], reviews: 1 }] };
  await backup.applyImport(older, { mode: 'merge' });
  assert.equal((await progress.get('a:1')).reps, 2);
  assert.equal((await days.get(dayKey())).reviews, 3);
});

test('scheduler asks the pack for the first display level and for scaffolding', async () => {
  definePack(fakePack());
  const { learnItems, answer } = await import('../engine/scheduler.js');
  const { progress } = await import('../store/progress.js');
  const { Rating } = await import('../engine/fsrs.js');
  await learnItems([{ id: 'a:9', type: 'a' }, { id: 'b:9', type: 'b' }, { id: 'b:8', type: 'b', display: 4 }]);
  assert.equal((await progress.get('a:9')).display, 3);
  assert.equal((await progress.get('b:9')).display, 1);
  assert.equal((await progress.get('b:8')).display, 4);
  const next = await answer(await progress.get('a:9'), Rating.Good);
  assert.equal(next.touched, true);
});

test('friends client: one contract for every app, app code from the pack', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, method: init.method, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : null }); return { ok: true, status: 200, json: async () => (url.endsWith('/v1/register') ? { id: 'u1', secret: 's1' } : url.includes('/v1/friends') ? { friends: [{ id: 'u2', name: 'Li', app: 'zh', streak: 2 }] } : {}) }; };
  for (const id of ['ja', 'zh']) {
    calls.length = 0;
    definePack(fakePack({ id }));
    const f = await import('../store/friends.js');
    await f.leave().catch(() => {});
    calls.length = 0;
    await f.join('Aki');
    assert.deepEqual(calls[0].body, { name: 'Aki', app: id });
    assert.match(calls[0].url, /\/v1\/register$/);
    assert.equal(calls[1].auth, 'Bearer u1.s1');
    assert.match(calls[1].url, /\/v1\/checkin$/);
    assert.ok(Array.isArray(calls[1].body.days));
    assert.equal(JSON.parse(dom.store.get('test-db:friends')).secret, 's1', 'identity key is <db>:friends');
    assert.equal((await f.listFriends())[0].app, 'zh');
    assert.equal(f.formatCode('ABCD2345'), 'ABCD-2345');
  }
  delete globalThis.fetch;
});

test('pronunciation tallies: applyAttempt, rankWeak, pickItems, combine', async () => {
  const { applyAttempt, rankWeak } = await import('../store/pron.js');
  const { pickItems } = await import('../views/pron-drill.js');
  const { combine } = await import('../views/pron-coach.js');
  let s = { sounds: {}, items: {} };
  for (let i = 0; i < 4; i++) s = applyAttempt(s, { itemId: 'w1', score: 40 + i * 10, sounds: [{ key: 'tone:3', ok: i === 3 }, { key: 'tone:1', ok: true }] }, 1000 + i);
  assert.deepEqual([s.sounds['tone:3'].n, s.sounds['tone:3'].ok], [4, 1]);
  assert.deepEqual([s.items.w1.n, s.items.w1.best, s.items.w1.last], [4, 70, 70]);
  assert.deepEqual(rankWeak(s).map((w) => w.key), ['tone:3']);
  assert.equal(rankWeak(applyAttempt({ sounds: {}, items: {} }, { sounds: [{ key: 'x', ok: false }] })).length, 0, 'one miss is not a pattern');
  const pool = [{ target: { id: 'a' }, sounds: ['tone:1'] }, { target: { id: 'b' }, sounds: ['tone:3'] }, { target: { id: 'c' }, sounds: ['tone:3', 'tone:1'] }];
  assert.deepEqual(pickItems(pool, s, { size: 2 }).map((p) => p.target.id).sort(), ['b', 'c']);
  assert.deepEqual(pickItems(pool, s, { focus: 'tone:1' }).map((p) => p.target.id).sort(), ['a', 'c']);
  assert.deepEqual(combine({ score: 80 }, { confident: true, score: 50 }), { score: 68, basis: 'all' });
  assert.deepEqual(combine({ score: 80 }, { confident: false, score: 50 }), { score: 80, basis: 'sounds' });
  assert.deepEqual(combine(null, { confident: true, score: 50 }), { score: 50, basis: 'prosody' });
  assert.deepEqual(combine(null, { confident: false, score: 50 }), { score: null, basis: 'none' });
  assert.deepEqual(combine(null, null), { score: null, basis: 'none' });
});

test('analyse: silence and noise give no score; a clear recording is handed to the pack', async () => {
  const { analyse } = await import('../views/pron-coach.js');
  const { synth } = await import('../speech/synth.js');
  const seen = [];
  const adapter = { scoreTranscript: (target, alts) => ({ score: alts[0] === 'ok' ? 100 : 0, sounds: [] }), scoreProsody: (target, track, ctx) => { seen.push(ctx.quality.ok); return { kind: 'tone', confident: true, score: 90, units: [], sounds: [] }; } };
  const quiet = analyse({}, { samples: new Float32Array(16000), sampleRate: 16000 }, null, adapter);
  assert.deepEqual([quiet.score, quiet.basis, quiet.quality.reason], [null, 'none', 'silent']);
  const noisy = analyse({}, { samples: synth([{ ms: 1000, silence: true }], 16000, { noise: 0.3 }), sampleRate: 16000 }, null, adapter);
  assert.deepEqual([noisy.score, noisy.quality.reason], [null, 'noisy']);
  assert.equal(seen.length, 0, 'the pack is never asked to score audio that could not be heard');
  const clear = synth([{ ms: 200, silence: true }, { ms: 500, from: 200, to: 150 }, { ms: 200, silence: true }], 16000, { noise: 0.002 });
  assert.deepEqual(analyse({}, { samples: clear, sampleRate: 16000 }, null, adapter).basis, 'prosody');
  assert.equal(analyse({}, { samples: clear, sampleRate: 16000 }, ['ok'], adapter).score, 96);
  assert.equal(analyse({}, { samples: null, sampleRate: 0 }, ['ok'], adapter).basis, 'sounds');
});

test('WAV encoding for the listen-back fallback', async () => {
  const { encodeWav } = await import('../speech/capture.js');
  const buf = encodeWav(new Float32Array([0, 1, -1, 0.5]), 16000);
  const v = new DataView(buf);
  assert.equal(buf.byteLength, 44 + 8);
  assert.equal(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF');
  assert.equal(v.getUint32(24, true), 16000);
  assert.deepEqual([v.getInt16(46, true), v.getInt16(48, true)], [32767, -32768]);
});
