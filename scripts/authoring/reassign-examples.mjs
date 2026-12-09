#!/usr/bin/env node
// Re-applies the kanji example rule (see examples.mjs) to the built data in data/<level>/,
// without the dictionary caches that a full build-level.mjs run needs.
//   node scripts/authoring/reassign-examples.mjs            all levels
//   node scripts/authoring/reassign-examples.mjs n3 --dry   one level, report only
// Rewrites kanji.json (examples), vocab.json (moved words) and units.json (vocab lists).
// Safe to run again: a second run changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignExamples, unitVocab, VOCAB_KEYS } from './examples.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LEVEL_ORDER = ['n5', 'n4', 'n3', 'n2', 'n1'];
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const only = args.filter((a) => /^n[1-5]$/.test(a));
const file = (lv, name) => path.join(ROOT, 'data', lv, `${name}.json`);
const read = (lv, name) => JSON.parse(fs.readFileSync(file(lv, name), 'utf8'));
const write = (lv, name, data) => fs.writeFileSync(file(lv, name), JSON.stringify(data, null, 1), 'utf8');
const ordered = (v) => { const o = {}; for (const key of VOCAB_KEYS) if (v[key] !== undefined) o[key] = v[key]; for (const key of Object.keys(v)) if (!(key in o)) o[key] = v[key]; return o; };

let failed = false;
const priorVocab = [];
for (const level of LEVEL_ORDER) {
  let vocab = read(level, 'vocab');
  if (!only.length || only.includes(level)) {
    const kanji = read(level, 'kanji');
    const before = new Map(kanji.map((k) => [k.char, k.examples.join(' ')]));
    const { moved, problems } = assignExamples({ level, kanji, vocab, priorVocab: [...priorVocab] });
    const changed = kanji.filter((k) => before.get(k.char) !== k.examples.join(' ')).length;
    console.log(`${level}: ${changed} kanji card(s) changed, ${moved.length} word(s) moved earlier`);
    for (const m of moved) console.log(`   ${m.jp}  unit ${m.from} -> ${m.to}  (first word for ${m.for})`);
    for (const p of problems) { console.log(`   PROBLEM ${p}`); failed = true; }
    if (!dry) {
      vocab = vocab.map(ordered);
      const units = read(level, 'units').map((u) => ({ ...u, vocab: unitVocab(vocab, u.no) }));
      write(level, 'kanji', kanji); write(level, 'vocab', vocab); write(level, 'units', units);
    }
  }
  priorVocab.push(...vocab);
}
process.exit(failed ? 1 : 0);
