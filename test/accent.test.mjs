import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pitchPattern, heardAccent, judgeAccent, moraKinds } from '../js/engine/accent.js';
import { toMora, align, compare, bestOf } from '../js/engine/mora.js';
import { readingDict, toKanaReading, particleFix } from '../js/engine/speech-text.js';
import { trackF0 } from '../core/speech/f0.js';
import { speakerRange, segmentUnits, unitLevel } from '../core/speech/contour.js';
import { synth, st } from '../core/speech/synth.js';

const HL = (count, accent) => pitchPattern(count, accent).map((x) => (x ? 'H' : 'L')).join('');

test('pitchPattern: heiban, atamadaka, nakadaka, odaka', () => {
  assert.equal(HL(3, 0), 'LHH');     // さかな
  assert.equal(HL(2, 1), 'HL');      // ねこ
  assert.equal(HL(4, 3), 'LHHL');    // せんせい
  assert.equal(HL(3, 2), 'LHL');     // たべる
  assert.equal(HL(2, 2), 'LH');      // いぬ (odaka: the drop falls on the particle)
  assert.equal(HL(1, 1), 'H');       // め
});

test('heardAccent finds the drop and ignores gentle drift', () => {
  assert.equal(heardAccent([3, -2, -2.5]).accent, 1);
  assert.equal(heardAccent([-2, 3, 3, -2]).accent, 3);
  assert.equal(heardAccent([-2, 2, 1.7, 1.4]).accent, 0, 'declination is not an accent');
  assert.equal(heardAccent([-1, 2, null, -3]).accent, 2, 'a silent mora (っ) is skipped over');
});

test('judgeAccent: right, one mora off, wrong, and not judged', () => {
  assert.equal(judgeAccent([3, -2], 1).ok, true);
  assert.equal(judgeAccent([-2, 3], 1).ok, false);
  assert.equal(judgeAccent([-2, 2.5, 2.2], 0).ok, true);
  assert.equal(judgeAccent([-2, 2], 2).ok, true, 'odaka alone sounds like heiban');
  const off = judgeAccent([-2, 3, -2, -2.5], 3);
  assert.deepEqual([off.ok, off.close, off.heard], [false, true, 2]);
  assert.equal(judgeAccent([2], 1).judged, false);
  assert.equal(judgeAccent([null, null, 2], 0).judged, false);
});

test('moraKinds marks long vowels, small っ, ん, yōon and r', () => {
  assert.deepEqual(moraKinds('がっこう'), [null, 'sokuon', null, 'long']);
  assert.deepEqual(moraKinds('せんせい'), [null, 'n', null, 'long']);
  assert.deepEqual(moraKinds('おかあさん'), [null, null, 'long', null, 'n']);
  assert.deepEqual(moraKinds('コーヒー'), [null, 'long', null, 'long']);
  assert.deepEqual(moraKinds('りょこう'), ['yoon', null, 'long']);
  assert.deepEqual(moraKinds('あい'), [null, null], 'あい is two different vowels, not a long one');
  assert.deepEqual(moraKinds('くるま'), [null, 'r', null]);
});

test('mora segmentation', () => {
  assert.deepEqual(toMora('きょうは がっこう'), ['きょ', 'う', 'は', 'が', 'っ', 'こ', 'う']);
  assert.deepEqual(toMora('コーヒー'), ['こ', 'ー', 'ひ', 'ー']);
  assert.deepEqual(toMora('しんぶん。'), ['し', 'ん', 'ぶ', 'ん']);
});

test('mora alignment: match, substitution, missing and extra beats', () => {
  const ops = (t, s) => align(toMora(t), toMora(s)).ops.map((o) => o.type).join(' ');
  assert.equal(ops('がっこう', 'がっこう'), 'match match match match');
  assert.equal(ops('がっこう', 'がこう'), 'match del match match');          // small っ dropped
  assert.equal(ops('おばあさん', 'おばさん'), 'match match del match match');   // long vowel cut short
  assert.equal(ops('かさ', 'かざ'), 'match sub');
  assert.equal(ops('ほん', 'ほんん').split(' ').sort().join(' '), 'ins match match');
  const r = align(toMora('がっこう'), toMora('がこう'));
  assert.deepEqual([r.matched, r.total], [3, 4]);
});

test('mora alignment: a [slot] in the target matches any run of beats', () => {
  const r = compare('わたしは[name]です', 'わたしはたなかです');
  assert.equal(r.score, 100);
  assert.ok(r.ops.some((o) => o.type === 'wild'));
});

test('compare gives targeted tips for the special beats', () => {
  assert.match(compare('がっこう', 'がこう').tips.join(' '), /Small っ/);
  assert.match(compare('ほん', 'ほ').tips.join(' '), /ん is a full beat/);
  assert.match(compare('おばあさん', 'おばさん').tips.join(' '), /Long vowel/);
  assert.equal(compare('こんにちは', 'こんにちは').score, 100);
});

test('bestOf picks the closest recogniser alternative after kanji is read back to kana', () => {
  const dict = readingDict([{ kanji: ['学校に行きます'], kana: 'がっこうにいきます' }]);
  assert.equal(toKanaReading('学校に行きます', dict), 'がっこうにいきます');
  const best = bestOf('がっこうにいきます', ['楽器に行きます', '学校に行きます'].map((a) => toKanaReading(a, dict)));
  assert.equal(best.score, 100);
  assert.equal(particleFix('わたしはがくせいです', 'watashi wa gakusei desu'), 'わたしわがくせいです');
});

/* End to end: a three-mora "word" with real pitch movement, tracked and cut into mora. */
function accentOf(levels, expected, ms = 150) {
  const B = 170;
  const audio = synth([{ ms: 200, silence: true }, ...levels.map((l) => ({ ms, from: st(B, l), to: st(B, l) })), { ms: 200, silence: true }], 16000, { noise: 0.002 });
  const track = trackF0(audio, 16000);
  const seg = segmentUnits(track, levels.length, { mode: 'even' });
  const ref = speakerRange(track).median;
  return judgeAccent(seg.units.map((u) => unitLevel(track, u, ref)), expected);
}

test('synthetic audio: pitch accent is read from a tracked recording', () => {
  assert.equal(accentOf([3, -2], 1).ok, true);                // ねこ said HL
  assert.equal(accentOf([-2, 3], 1).ok, false);               // ねこ said LH
  assert.equal(accentOf([-2, 3], 1).heard, 0);
  assert.equal(accentOf([-2, 2.5, 2.5], 0).ok, true);         // さかな heiban
  assert.equal(accentOf([-2, 3, -2], 2).ok, true);            // たべる
  assert.equal(accentOf([3, -1.5, -2], 2).heard, 1);          // たべる said with the drop too early
  assert.equal(accentOf([-2, 3, 3, -2], 3).ok, true);         // せんせい
});
