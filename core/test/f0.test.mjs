import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackF0, yinFrame, quality, downsample, cleanTrack } from '../speech/f0.js';
import { speakerRange, voicedRuns, segmentUnits, unitContour, shape, unitLevel, innerGaps, hzToSemitones } from '../speech/contour.js';
import { synth, st } from '../speech/synth.js';

const voicedValues = (track) => Array.from(track.f0).filter((x) => x > 0);
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));

test('yinFrame finds the pitch of a steady tone within 10 cents', () => {
  for (const f of [90, 120, 185, 220, 310, 440]) {
    const s = synth([{ ms: 60, from: f, to: f }], 16000);
    const r = yinFrame(s.subarray(160, 160 + 640), 16000);
    assert.ok(cents(r.f0, f) < 10, `${f} Hz came out as ${r.f0}`);
    assert.ok(r.clarity > 0.9);
  }
});

test('trackF0 follows a rising sine sweep (100 -> 200 Hz)', () => {
  const s = synth([{ ms: 200, silence: true }, { ms: 600, from: 100, to: 200 }, { ms: 200, silence: true }], 16000);
  const track = trackF0(s, 16000);
  const v = voicedValues(track);
  assert.ok(v.length > 40, `only ${v.length} voiced frames`);
  for (let k = 0; k < track.f0.length; k++) {
    if (!track.f0[k]) continue;
    const tMid = k * track.hop + 0.02 - 0.2;              // centre of the frame, relative to the sweep start
    if (tMid < 0.03 || tMid > 0.57) continue;
    const expected = 100 + (100 * tMid) / 0.6;
    assert.ok(cents(track.f0[k], expected) < 60, `frame ${k}: ${track.f0[k].toFixed(1)} vs ${expected.toFixed(1)}`);
  }
  assert.ok(v[v.length - 3] > v[2] * 1.7, 'the track should end nearly an octave above its start');
});

test('trackF0 follows a falling sweep and resamples 48 kHz input', () => {
  const s = synth([{ ms: 100, silence: true }, { ms: 400, from: 260, to: 130 }, { ms: 100, silence: true }], 48000);
  const track = trackF0(s, 48000);
  assert.equal(track.sampleRate, 16000);
  const v = voicedValues(track);
  assert.ok(cents(v[2], 255) < 80 && cents(v[v.length - 3], 135) < 80, `${v[2]} .. ${v[v.length - 3]}`);
});

test('silence and white noise give no pitch, and quality() says why', () => {
  const silent = trackF0(new Float32Array(16000), 16000);
  assert.equal(voicedValues(silent).length, 0);
  assert.deepEqual([quality(silent).ok, quality(silent).reason], [false, 'silent']);
  const noise = trackF0(synth([{ ms: 800, silence: true }], 16000, { noise: 0.3 }), 16000);
  assert.ok(voicedValues(noise).length < 8, `${voicedValues(noise).length} frames of noise were called voiced`);
  assert.equal(quality(noise).ok, false);
  assert.equal(quality(noise).reason, 'noisy');
});

test('quality() accepts clean speech-like audio and rejects a blip or a clipped take', () => {
  const clean = synth([{ ms: 150, silence: true }, { ms: 500, from: 180, to: 150 }, { ms: 150, silence: true }], 16000, { noise: 0.002 });
  const q = quality(trackF0(clean, 16000), clean);
  assert.equal(q.ok, true, JSON.stringify(q));
  const blip = synth([{ ms: 300, silence: true }, { ms: 70, from: 200, to: 200 }, { ms: 300, silence: true }], 16000);
  assert.equal(quality(trackF0(blip, 16000)).reason, 'short');
  const hot = clean.map((x) => Math.max(-1, Math.min(1, x * 6)));
  assert.equal(quality(trackF0(hot, 16000), hot).reason, 'clipped');
});

test('speech buried in noise is reported as noisy, not scored', () => {
  const s = synth([{ ms: 150, silence: true }, { ms: 500, from: 180, to: 150, amp: 0.05 }, { ms: 150, silence: true }], 16000, { noise: 0.2 });
  const q = quality(trackF0(s, 16000), s);
  assert.equal(q.ok, false);
});

test('cleanTrack repairs an octave jump and removes a stray frame', () => {
  const f0 = new Float32Array([0, 0, 200, 201, 202, 404, 203, 204, 205, 0, 0, 0, 190, 0, 0]);
  cleanTrack(f0);
  assert.ok(Math.abs(f0[5] - 202) < 1);
  assert.equal(f0[12], 0);
});

test('downsample keeps the pitch', () => {
  const s = synth([{ ms: 100, from: 220, to: 220 }], 44100);
  const d = downsample(s, 44100);
  assert.equal(d.sampleRate, 22050);
  assert.ok(cents(yinFrame(d.samples.subarray(200, 200 + 882), d.sampleRate).f0, 220) < 10);
});

test('segmentUnits uses the voiced runs when they match the unit count', () => {
  const s = synth([{ ms: 150, silence: true }, { ms: 250, from: 200, to: 200 }, { ms: 120, silence: true }, { ms: 250, from: 150, to: 150 }, { ms: 120, silence: true }, { ms: 250, from: 200, to: 150 }, { ms: 150, silence: true }], 16000);
  const track = trackF0(s, 16000);
  assert.equal(voicedRuns(track).length, 3);
  const seg = segmentUnits(track, 3);
  assert.equal(seg.method, 'runs');
  const range = speakerRange(track);
  const levels = seg.units.map((u) => unitLevel(track, u, range.median));
  assert.ok(levels[0] > levels[1] + 3, `first unit should be about 5 semitones above the second: ${levels}`);
  assert.equal(innerGaps(track).length, 2);
});

test('segmentUnits shares one voiced stretch between two units and says it is an estimate', () => {
  const s = synth([{ ms: 100, silence: true }, { ms: 300, from: 220, to: 220 }, { ms: 300, from: 220, to: 165 }, { ms: 100, silence: true }], 16000);
  const track = trackF0(s, 16000);
  const seg = segmentUnits(track, 2);
  assert.equal(seg.method, 'mixed');
  assert.equal(segmentUnits(track, 2, { mode: 'even' }).method, 'even');
  const ref = speakerRange(track).median;
  const a = shape(unitContour(track, seg.units[0], ref).values), b = shape(unitContour(track, seg.units[1], ref).values);
  assert.ok(Math.abs(a.rise) < 1.2, `first half should be level, rise ${a.rise}`);
  assert.ok(b.rise < -3, `second half should fall about 5 semitones, rise ${b.rise}`);
});

test('unitContour and shape describe a dip', () => {
  const s = synth([{ ms: 100, silence: true }, { ms: 500, from: 160, via: 120, to: 190 }, { ms: 100, silence: true }], 16000);
  const track = trackF0(s, 16000);
  const seg = segmentUnits(track, 1);
  const c = unitContour(track, seg.units[0], 160);
  const sh = shape(c.values);
  assert.ok(sh.minPos > 0.25 && sh.minPos < 0.75, `lowest point at ${sh.minPos}`);
  assert.ok(sh.start - sh.min > 2 && sh.end - sh.min > 3);
  assert.ok(Math.abs(hzToSemitones(st(100, 7), 100) - 7) < 1e-9);
});

test('a unit with no voiced frames has no contour', () => {
  const track = trackF0(synth([{ ms: 300, from: 200, to: 200 }, { ms: 300, silence: true }], 16000), 16000);
  assert.equal(unitContour(track, { start: 40, end: 55 }, 200), null);
  assert.equal(segmentUnits(trackF0(new Float32Array(8000), 16000), 2), null);
});

test('segmentUnits: three units over two stretches, and two units over three', () => {
  const s = synth([{ ms: 100, silence: true }, { ms: 500, from: 200, to: 200 }, { ms: 120, silence: true }, { ms: 250, from: 160, to: 160 }, { ms: 100, silence: true }], 16000);
  const track = trackF0(s, 16000);
  const three = segmentUnits(track, 3);
  assert.equal(three.method, 'mixed');
  assert.equal(three.units.length, 3);
  assert.ok(three.units[1].end <= three.units[2].start, 'units stay in order');
  assert.ok(Math.abs((three.units[0].end - three.units[0].start) - (three.units[1].end - three.units[1].start)) <= 1, 'the long stretch is halved');
  const s2 = synth([{ ms: 100, silence: true }, { ms: 200, from: 200, to: 200 }, { ms: 60, silence: true }, { ms: 200, from: 200, to: 200 }, { ms: 200, silence: true }, { ms: 250, from: 160, to: 160 }, { ms: 100, silence: true }], 16000);
  const two = segmentUnits(trackF0(s2, 16000), 2);
  assert.equal(two.method, 'merged');
  assert.equal(two.units.length, 2);
});
