import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installDom } from '../core/test/helpers.mjs';

const dom = installDom();
const { pack } = await import('../js/lang/pack.js');
const { validatePack } = await import('../core/pack.js');
const pron = await import('../js/lang/pron.js');
const { trackF0 } = await import('../core/speech/f0.js');
const { synth, st } = await import('../core/speech/synth.js');

test('the Easy Nihongo pack is valid', () => { assert.deepEqual(validatePack(pack), []); });

/* These names are where existing learners' data lives ("kotoba-path" was the
   app's first name). A change here orphans progress, settings, profiles,
   backups or friend links. */
test('storage names are exactly what installed apps already use', async () => {
  assert.equal(pack.id, 'ja');
  assert.deepEqual({ ...pack.storage, lsPrefix: undefined }, { ns: 'kp', baseDb: 'kotoba-path', lsPrefix: undefined, backupMarker: 'kotoba-path', backupFilePrefix: 'easy-nihongo-backup' });
  assert.equal(pack.storage.lsPrefix('kotoba-path'), 'kp:db:', 'the default profile has no database segment (legacy)');
  assert.equal(pack.storage.lsPrefix('kotoba-path--p-abc'), 'kp:db:kotoba-path--p-abc:');
  const p = await import('../core/store/profiles.js');
  assert.equal(p.dbNameFor('default'), 'kotoba-path');
  assert.equal(p.dbNameFor('p-abc'), 'kotoba-path--p-abc');
  assert.equal(p.appearanceKeyFor('default'), 'kp:appearance');
  assert.equal(p.appearanceKeyFor('p-abc'), 'kp:appearance:p-abc');
  assert.match(fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /prefix: 'kp'/);
});

test('settings keys and defaults are unchanged from 1.5.0', () => {
  assert.deepEqual(pack.settings.defaults, { theme: 'system', fontSize: 'medium', jpFont: 'sans', motion: 'system', romaji: 'auto', furigana: 'auto', dailyNew: 10, dailyReviewCap: 100, audioRate: 1.0, voice: '', autoplayAudio: true, onboarded: false });
  assert.deepEqual(pack.settings.mirrorKeys, ['theme', 'fontSize', 'jpFont', 'motion']);
  assert.deepEqual(pack.progress.itemTypes, ['kana', 'kanji', 'vocab', 'grammar', 'sentence', 'reading']);
  assert.deepEqual([pack.progress.defaultDisplay('kanji'), pack.progress.defaultDisplay('grammar'), pack.progress.defaultDisplay('kana'), pack.progress.defaultDisplay('vocab')], [3, 3, 1, 1]);
});

test('a backup written by 1.5.0 still validates and imports; fallback keys keep their legacy shape', async () => {
  const backup = await import('../core/store/backup.js');
  const { progress } = await import('../core/store/progress.js');
  const { settings } = await import('../core/store/settings.js');
  const old = { app: 'kotoba-path', schema: 1, appVersion: '1.5.0', exportedAt: '2026-12-01T10:00:00.000Z',
    settings: { furigana: 'never', dailyNew: 15, voice: 'Kyoko' },
    progress: [{ id: 'kana:h:a', type: 'kana', state: 2, due: '2026-12-05T00:00:00.000Z', stability: 12, difficulty: 5, reps: 4, lapses: 0, lastReview: '2026-12-01T00:00:00.000Z', stage: 'familiar', display: 2, streak: 4, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }],
    days: [{ id: '2026-12-01', seconds: 300, reviews: 12, newItems: 5, answered: 12, correct: 10 }],
    meta: [{ id: 'kana:passed', value: ['h-a'] }, { id: 'orientation:done', value: true }] };
  assert.equal(backup.validateImport(old).ok, true);
  await settings.load();
  await backup.applyImport(old, { mode: 'replace' });
  assert.equal((await progress.get('kana:h:a')).display, 2);
  assert.equal(settings.get('furigana'), 'never');
  assert.equal(settings.get('voice'), 'Kyoko');
  assert.ok(dom.store.has('kp:db:progress:kana:h:a'), [...dom.store.keys()].join(' '));
  assert.equal((await backup.buildExport()).app, 'kotoba-path');
  assert.equal(backup.validateImport({ ...old, app: 'easy-chinese' }).ok, false, 'an Easy Chinese backup is refused');
  assert.match(backup.validateImport({ ...old, app: 'easy-chinese' }).errors[0], /not an Easy Nihongo backup/);
});

test('speech hooks: Japanese voices, particle-aware text', () => {
  assert.equal(pack.speech.isVoice({ lang: 'ja-JP' }), true);
  assert.equal(pack.speech.isVoice({ lang: 'zh-CN' }), false);
  assert.equal(pack.speech.prepareText('わたしはがくせいです', { romaji: 'watashi wa gakusei desu' }), 'わたしわがくせいです');
  assert.equal(pack.speech.prepareText('わたしは[name]です', { kanji: '私は[name]です' }), '私はです');
  assert.equal(pack.levels.name('n5'), 'N5');
});

const track = (levels, ms = 150) => trackF0(synth([{ ms: 200, silence: true }, ...levels.map((l) => (l == null ? { ms, silence: true } : { ms, from: st(170, l), to: st(170, l) })), { ms: 200, silence: true }], 16000, { noise: 0.002 }), 16000);

test('adapter: pitch accent of a word with accent data', () => {
  const neko = pron.targetFor({ id: 'vocab:kana:neko-ねこ', jp: 'ねこ', romaji: 'neko', meaning: 'cat', pitch: 1 });
  assert.deepEqual([neko.mora.length, neko.pitch], [2, 1]);
  const good = pron.scoreProsody(neko, track([3, -2]));
  assert.deepEqual([good.kind, good.confident, good.score], ['pitch', true, 100]);
  assert.deepEqual(good.units.map((u) => u.target[0]), [4, 2]);
  assert.deepEqual(good.sounds, [{ key: 'pitch', ok: true }]);
  const bad = pron.scoreProsody(neko, track([-2, 3]));
  assert.equal(bad.score, 25);
  assert.match(bad.tips[0], /drop after beat 1 \(ね\); yours had no drop/);
  const sakana = pron.targetFor({ id: 's', jp: 'さかな', romaji: 'sakana', pitch: 0 });
  assert.equal(pron.scoreProsody(sakana, track([-2, 2.5, 2.5])).score, 100);
  assert.equal(pron.scoreProsody(sakana, track([3, -2, -2.5])).score, 25);
});

test('adapter: a phrase without accent data gets its pitch drawn but never a pitch score', () => {
  const t = pron.targetFor({ id: 'p', jp: 'おはようございます', romaji: 'ohayou gozaimasu', en: 'Good morning' });
  assert.equal(t.pitch, null);
  const res = pron.scoreProsody(t, track([0, 2, 2, 2, 1, 1, 0, 0, -1]));
  assert.deepEqual([res.confident, res.score], [false, null]);
  assert.match(res.reason, /no pitch-accent data/);
  assert.equal(res.units.length, 9);
  assert.ok(res.units.every((u) => u.target === null));
});

test('adapter: small っ with no pause is flagged from the audio', () => {
  const kitte = pron.targetFor({ id: 'k', jp: 'きって', romaji: 'kitte', pitch: 0 });
  assert.deepEqual(kitte.kinds, [null, 'sokuon', null]);
  const noStop = pron.scoreProsody(kitte, track([-2, 2, 2]));
  assert.match(noStop.tips.join(' '), /Small っ: no pause was heard/);
  assert.ok(noStop.sounds.some((s) => s.key === 'sokuon' && s.ok === false));
  const withStop = pron.scoreProsody(kitte, track([-2, null, 2]));
  assert.doesNotMatch(withStop.tips.join(' '), /Small っ/);
});

test('adapter: beats from the recogniser, with long vowels, っ and ん tallied', () => {
  const t = pron.targetFor({ id: 'g', jp: 'がっこうにいきます', romaji: 'gakkou ni ikimasu', alt: ['学校に行きます'] });
  const right = pron.scoreTranscript(t, ['楽器に行きます', '学校に行きます']);
  assert.equal(right.score, 100);
  const wrong = pron.scoreTranscript(t, ['がこうにいきます']);
  assert.ok(wrong.score < 100);
  assert.deepEqual(wrong.chips[1], { text: 'っ', state: 'missing', title: 'missing' });
  assert.deepEqual(wrong.sounds.find((s) => s.key === 'sokuon'), { key: 'sokuon', ok: false });
  assert.deepEqual(wrong.sounds.find((s) => s.key === 'long'), { key: 'long', ok: true });
  assert.match(wrong.note, /small っ 0\/1/);
  assert.match(wrong.tips.join(' '), /Small っ/);
  assert.equal(pron.soundLabel('sokuon'), 'Small っ (the one-beat stop)');
});

test('the restored pitch-accent numbers are in the kana data and fit the words', () => {
  let n = 0;
  for (const f of ['kana.json', 'katakana.json']) {
    const data = JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
    for (const g of data.groups) for (const w of g.words) if (w.pitch !== undefined) {
      n++;
      const mora = pron.targetFor(w).mora.length;
      assert.ok(Number.isInteger(w.pitch) && w.pitch >= 0 && w.pitch <= mora, `${w.jp}: accent ${w.pitch} on ${mora} beats`);
    }
  }
  assert.equal(n, 125);
});
