#!/usr/bin/env node
/* Run the node tests: core/test/*.test.mjs (the shared engine; identical in
   both repos) and test/*.test.mjs (this app's language modules).
   Lists the files itself so it behaves the same on Node 18, 20 and 22. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
for (const dir of ['core/test', 'test']) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).sort()) if (f.endsWith('.test.mjs')) files.push(path.join(dir, f));
}
if (!files.length) { console.error('No test files found.'); process.exit(1); }
const res = spawnSync(process.execPath, ['--test', ...files], { cwd: ROOT, stdio: 'inherit' });
process.exit(res.status ?? 1);
