/* One version number, three places: package.json, the service worker (which decides when
   installed apps update) and the language pack (shown on the About page). They must agree. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('package.json, sw.js and the language pack carry the same version', () => {
  const pkg = JSON.parse(read('package.json')).version;
  const sw = (read('sw.js').match(/const VERSION = '([^']+)'/) || [])[1];
  const pack = (read('js/lang/pack.js').match(/appVersion: '([^']+)'/) || [])[1];
  assert.match(pkg, /^\d+\.\d+\.\d+$/);
  assert.equal(sw, pkg, 'sw.js VERSION differs from package.json');
  assert.equal(pack, pkg, 'appVersion in js/lang/pack.js differs from package.json');
});
