// Example words for kanji cards, shared by build-level.mjs and reassign-examples.mjs.
//
// The rule: every word shown on a kanji's card is one the learner already knows or
// learns in that same unit. A card never previews a word from a later unit.
//
//   1. A kanji's examples are words that contain it and are taught in its unit or
//      earlier (this level's first, then earlier levels'), at most four.
//   2. If no such word exists, the kanji would be taught on its own with nothing to
//      read it in. The nearest later word that contains it is then moved up into the
//      kanji's unit and marked furiganaException, so its not-yet-taught kanji carry
//      furigana. The word keeps its id; only its unit and order change.
//
// `kanji` and `vocab` are this level's items (mutated in place); `priorVocab` is the
// vocabulary of earlier levels. Returns { moved: [{ id, jp, from, to, for }], problems: [] }.

export const VOCAB_KEYS = ['id', 'jp', 'kana', 'romaji', 'level', 'unit', 'order', 'meanings', 'pos', 'kanji', 'furiganaException', 'verified', 'common'];

export function assignExamples({ level, kanji, vocab, priorVocab }) {
  const moved = [], problems = [];
  const allVocab = [...vocab, ...priorVocab];
  const unitOf = (v) => (v.level === level ? v.unit : 0);
  for (const k of kanji) {
    const cands = allVocab.filter((v) => v.jp.includes(k.char))
      .sort((a, b) => unitOf(a) - unitOf(b) || (b.common ? 1 : 0) - (a.common ? 1 : 0) || a.jp.length - b.jp.length);
    let early = cands.filter((v) => unitOf(v) <= k.unit).slice(0, 4);
    if (!early.length) {
      const v = cands[0];   // every candidate is later, and they are sorted nearest first
      if (v) {
        // order is unit * 100 + 20 + a per-word fraction; keep the fraction.
        const frac = Math.round((v.order - v.unit * 100 - 20) * 100) / 100;
        moved.push({ id: v.id, jp: v.jp, from: v.unit, to: k.unit, for: k.char });
        v.unit = k.unit;
        v.order = k.unit * 100 + 20 + frac;
        v.furiganaException = true;
        early = [v];
      }
    }
    k.examples = early.map((v) => v.id);
    if (!k.examples.length) problems.push(`no example word for ${k.char}`);
  }
  return { moved, problems };
}

/** The vocabulary list of each unit, in file order (what build-level.mjs writes to units.json). */
export function unitVocab(vocab, unitNo) { return vocab.filter((v) => v.unit === unitNo).map((v) => v.id); }
