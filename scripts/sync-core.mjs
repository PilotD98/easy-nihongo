#!/usr/bin/env node
/* Copy the shared engine from this checkout to a sibling checkout.

   The workflow for any change to core/:
     1. edit core/ in ONE repo (either one)
     2. node scripts/check-core.mjs --write       regenerate the manifest
     3. node scripts/sync-core.mjs ../easy-chinese   (or ../easy-nihongo)
     4. run the tests in both repos, bump VERSION in each sw.js, commit both

   Copies core/ (files that no longer exist here are deleted there) and the two
   core scripts, so both repos stay byte-identical. Nothing else is touched.
   Use --dry-run to see what would change. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const targetArg = args.find((a) => !a.startsWith('--'));
if (!targetArg) { console.error('Usage: node scripts/sync-core.mjs <path to the sibling repo> [--dry-run]'); process.exit(2); }
const TARGET = path.resolve(targetArg);

if (TARGET === ROOT) { console.error('The target is this repo.'); process.exit(2); }
for (const need of ['index.html', 'sw.js', 'js']) {
  if (!fs.existsSync(path.join(TARGET, need))) { console.error(`${TARGET} does not look like a sibling app (no ${need}).`); process.exit(2); }
}

// Refuse to spread a core that does not match its own manifest.
const check = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'check-core.mjs'), '--hash'], { encoding: 'utf8' });
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'core', 'MANIFEST.json'), 'utf8'));
if (check.status !== 0 || !check.stdout.includes(manifest.hash)) {
  console.error('core/ here does not match core/MANIFEST.json. Run "node scripts/check-core.mjs --write" first.');
  process.exit(1);
}

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p));
  }
  return out;
}

const pairs = walk(path.join(ROOT, 'core')).map((f) => path.join('core', f));
pairs.push(path.join('scripts', 'check-core.mjs'), path.join('scripts', 'sync-core.mjs'));
let copied = 0, removed = 0, same = 0;
for (const rel of pairs) {
  const from = path.join(ROOT, rel), to = path.join(TARGET, rel);
  const a = fs.readFileSync(from);
  if (fs.existsSync(to) && a.equals(fs.readFileSync(to))) { same++; continue; }
  console.log(`${dry ? 'would copy' : 'copy'}  ${rel}`);
  if (!dry) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, a); }
  copied++;
}
const here = new Set(pairs);
for (const f of walk(path.join(TARGET, 'core'))) {
  const rel = path.join('core', f);
  if (here.has(rel)) continue;
  console.log(`${dry ? 'would delete' : 'delete'}  ${rel}`);
  if (!dry) fs.rmSync(path.join(TARGET, rel));
  removed++;
}
console.log(`${dry ? 'Dry run. ' : ''}core ${manifest.version} ${manifest.hash.slice(0, 12)} -> ${TARGET}: ${copied} copied, ${removed} deleted, ${same} unchanged.`);
if (!dry) console.log('Now run "node scripts/check-core.mjs" and "npm test" in the target, and commit both repos.');
