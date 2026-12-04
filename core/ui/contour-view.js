/* Draws pitch on the five-level scale used in tone teaching (1 low … 5 high):
   the target shape of each unit as a soft dashed line and, over it, what the
   learner's voice did. Units are syllables (Chinese tones) or mora (Japanese
   pitch accent); the language pack decides the levels, this only draws.

   contourView([{ label, sub?, target: [levels] | null, heard: [levels] | null, state: 'ok' | 'bad' | 'unknown' }],
               { continuous: false, ariaLabel })
   `continuous` joins the units into one line (pitch accent across a word). */
const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

export function contourView(units, { continuous = false, ariaLabel = '', unitWidth = null } = {}) {
  const n = Math.max(1, units.length);
  const uw = unitWidth || (continuous ? 34 : 60);
  const gap = continuous ? 0 : 8;
  const top = 8, plot = 64, labelH = units.some((u) => u.sub) ? 34 : 20;
  const w = n * uw + (n - 1) * gap + 8, hgt = top + plot + labelH;
  const svg = el('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'pron-contour', role: 'img', 'aria-label': ariaLabel });
  const y = (level) => top + plot - ((Math.max(0.6, Math.min(5.4, level)) - 0.6) / 4.8) * plot;
  const x0 = (i) => 4 + i * (uw + gap);
  const pointsFor = (levels, i) => {
    const pad = continuous ? 0 : uw * 0.12;
    const span = uw - 2 * pad;
    if (levels.length === 1) return [[x0(i) + uw / 2, y(levels[0])]];
    return levels.map((lv, k) => [x0(i) + pad + (span * k) / (levels.length - 1), y(lv)]);
  };
  const path = (pts) => pts.map(([px, py], k) => `${k ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');

  units.forEach((u, i) => {
    if (!continuous || i === 0) {
      const gw = continuous ? n * uw : uw;
      for (const lv of [1, 3, 5]) svg.append(el('line', { x1: x0(i), x2: x0(i) + gw, y1: y(lv), y2: y(lv), class: 'pron-grid' }));
    }
    if (u.state && u.state !== 'unknown') svg.append(el('rect', { x: x0(i) + 1, y: top + plot + 3, width: uw - 2, height: 3, rx: 1.5, class: `pron-mark is-${u.state}` }));
    const label = el('text', { x: x0(i) + uw / 2, y: top + plot + 18, 'text-anchor': 'middle', class: 'pron-label' });
    label.textContent = u.label;
    svg.append(label);
    if (u.sub) {
      const sub = el('text', { x: x0(i) + uw / 2, y: top + plot + 31, 'text-anchor': 'middle', class: `pron-sub is-${u.state || 'unknown'}` });
      sub.textContent = u.sub;
      svg.append(sub);
    }
  });

  if (continuous) {
    const tp = [], hp = [];
    units.forEach((u, i) => { if (u.target) tp.push(...pointsFor(u.target, i)); });
    if (tp.length > 1) svg.append(el('path', { d: path(tp), class: 'pron-target' }));
    // The learner's line breaks where a unit had no pitch (a devoiced mora, small っ).
    let run = [];
    const flush = () => { if (run.length > 1) svg.append(el('path', { d: path(run), class: 'pron-heard' })); run.forEach(([px, py]) => svg.append(el('circle', { cx: px, cy: py, r: 3, class: 'pron-dot' }))); run = []; };
    units.forEach((u, i) => { if (u.heard) run.push(...pointsFor(u.heard, i)); else flush(); });
    flush();
    void hp;
  } else {
    units.forEach((u, i) => {
      if (u.target) svg.append(el('path', { d: path(pointsFor(u.target, i)), class: 'pron-target' }));
      if (u.heard) svg.append(el('path', { d: path(pointsFor(u.heard, i)), class: `pron-heard is-${u.state || 'unknown'}` }));
    });
  }
  return svg;
}
