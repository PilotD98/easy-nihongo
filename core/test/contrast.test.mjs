/* Colour checks for both themes, run against the real stylesheets: core/css/tokens.css plus
   the app's css/theme.css (each app supplies its own accent colours).
   - every text colour meets WCAG AA (4.5:1) on every surface it is used on
   - the dark theme is neutral near-black: no colour cast in the page or its surfaces
   - the "system" dark block is identical to the forced dark block */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const tokens = read('../css/tokens.css');
const theme = read('../../css/theme.css');

/** Every rule's custom properties, in order: [{ sel, vars }]. Rules inside @media are found too. */
function rules(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    sel: m[1].replace(/^[\s\S]*\{/, '').trim(),
    vars: Object.fromEntries([...m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((v) => [v[1], v[2].trim()]))
  }));
}
/** Properties of the rule for `sel` that declares `key` (a file can have several rules per selector). */
function vars(css, sel, key) {
  const hit = rules(css).find((r) => r.sel === sel && key in r.vars);
  assert.ok(hit, `no rule for ${sel} declaring ${key}`);
  return hit.vars;
}
const DARK = ':root[data-theme="dark"]', SYSTEM = ':root[data-theme="system"]';
const light = { ...vars(tokens, ':root', '--bg'), ...vars(theme, ':root', '--accent') };
const dark = { ...vars(tokens, DARK, '--bg'), ...vars(theme, DARK, '--accent') };

const rgb = (hex) => { const h = hex.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (hex) => { const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [text colour, background] pairs the interface actually uses.
const PAIRS = [
  ['--text', '--bg'], ['--text', '--surface'], ['--text', '--surface-2'], ['--text', '--accent-soft'],
  ['--text-2', '--bg'], ['--text-2', '--surface'], ['--text-2', '--surface-2'], ['--text-2', '--accent-soft'],
  ['--text-3', '--bg'], ['--text-3', '--surface'],
  ['--accent', '--bg'], ['--accent', '--surface'], ['--accent', '--accent-soft'], ['--on-accent', '--accent'], ['--on-accent', '--accent-strong'],
  ['--ok', '--surface'], ['--ok', '--ok-soft'], ['--warn', '--surface'], ['--warn', '--warn-soft'], ['--err', '--surface'], ['--err', '--err-soft']
];

for (const [name, pal] of [['light', light], ['dark', dark]]) {
  test(`${name} theme: text meets WCAG AA on every surface`, () => {
    for (const [fg, bg] of PAIRS) {
      const r = ratio(pal[fg], pal[bg]);
      assert.ok(r >= 4.5, `${name}: ${fg} ${pal[fg]} on ${bg} ${pal[bg]} is ${r.toFixed(2)}:1`);
    }
  });
}

test('dark theme is neutral near-black, lightening one step per surface', () => {
  for (const k of ['--bg', '--surface', '--surface-2', '--border']) {
    const [r, g, b] = rgb(dark[k]);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 6, `${k} ${dark[k]} has a colour cast`);
  }
  assert.ok(lum(dark['--bg']) < 0.005, `--bg ${dark['--bg']} is not dark enough`);
  assert.ok(lum(dark['--bg']) < lum(dark['--surface']) && lum(dark['--surface']) < lum(dark['--surface-2']), 'surfaces must step up from the page');
});

test('system dark matches forced dark', () => {
  assert.deepEqual(vars(tokens, SYSTEM, '--bg'), vars(tokens, DARK, '--bg'));
  assert.deepEqual(vars(theme, SYSTEM, '--accent'), vars(theme, DARK, '--accent'));
});
