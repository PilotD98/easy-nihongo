# core: the shared engine

This directory is the same code in two repositories:

- [easy-nihongo](https://github.com/PilotD98/easy-nihongo) (Japanese, JLPT N5 to N1)
- [easy-chinese](https://github.com/PilotD98/easy-chinese) (Mandarin, HSK 1 to 6)

Each app deploys on its own to GitHub Pages, so each carries its own copy of
`core/`. The copies must stay byte-identical. `core/MANIFEST.json` records a
hash of every file and of the whole tree; `node scripts/check-core.mjs` verifies
it (in CI, before every deploy) and never needs the other repository.

## Changing core

1. Edit `core/` in **one** repo.
2. `node scripts/check-core.mjs --write` (regenerates `MANIFEST.json` and `sw-files.js`).
3. `node scripts/sync-core.mjs ../easy-chinese` (or `../easy-nihongo`): copies `core/` and the core scripts to the sibling checkout.
4. In **both** repos: `npm test`, `npm run validate`, bump `VERSION` in `sw.js`, commit.

`node scripts/check-core.mjs --hash` prints the tree hash; the two repos must print the same one.
Bump `core/VERSION` when the pack interface changes.

## What lives here

| Path | What |
|---|---|
| `pack.js` | The language-pack interface: `definePack()`, `pack()`, validation |
| `boot.js`, `router.js`, `i18n.js` | Start-up, hash router, interface strings (`t()`), content localisation (`tr()`) |
| `engine/` | FSRS-5 scheduling (`fsrs.js`), daily plan and review queue (`scheduler.js`) |
| `store/` | IndexedDB with localStorage fallback, profiles, settings, progress, study days, backup, friend streaks, pronunciation tallies |
| `ui/` | DOM helpers, toast, dialog, quick lookup, shortcuts, text-to-speech, recorder, recogniser, pitch contour drawing |
| `speech/` | Pitch tracking (YIN) in plain JS, contour utilities, microphone capture |
| `views/` | Friends, friend card for Home, not-found, pronunciation coach, practice drill, Speak-screen card |
| `css/` | Tokens, base, layout, components, speaking and pronunciation styles |
| `strings/` | Core's own UI strings (English, Japanese) |
| `sw-core.js`, `sw-files.js` | Service worker logic and the generated list of core files to precache |
| `friends-config.js` | URL of the Friend Streak service (one value for both apps) |
| `test/` | `node --test` suites for the pure parts |

## What does not live here

Anything that knows about a particular language: kana, mora, furigana, pitch
accent (Easy Nihongo); pinyin, syllables, tones and sandhi (Easy Chinese);
content loaders, quizzes, stroke diagrams and the learning views. Those stay
in each app's `js/` and reach core only through the language pack.

## The language pack

Each app registers one object in `js/lang/pack.js` before anything else runs
(`js/app.js` imports it first). `pack.js` documents every field; in short:

- identity and storage names (`id`, `appName`, `storage`): database name,
  localStorage prefix, backup marker. **Never change these**: installed apps
  keep their data under them.
- `settings` (keys, defaults, option lists), `progress` (item types, script
  scaffolding hooks), `i18n` (string tables), `script`, `levels`
- `speech` (locale, voice choice, text preparation), `routes`, `search`
- `pron`: the pronunciation adapter used by `views/pron-coach.js`

Rule for core code: call `pack()` inside functions, never while a module is
loading. `test/core.test.mjs` imports every core module with no pack
registered to enforce it.

## Friend streaks

`store/friends.js` is the only client of the Friend Streak service, used
unchanged by both apps; `pack().id` (`ja` or `zh`) is the app code sent with a
nickname. The service itself (a Cloudflare Worker) is not in either
repository. The contract the client relies on:

| Call | Body | Answer |
|---|---|---|
| `POST /v1/register` | `{ name, app }` | `{ id, secret }` |
| `POST /v1/profile` | `{ name, app }` | |
| `DELETE /v1/me` | | |
| `POST /v1/checkin` | `{ days: ['YYYY-MM-DD', …] }` (idempotent) | |
| `GET /v1/friends?today=YYYY-MM-DD` | | `{ friends: [{ id, name, app, streak, best, meToday, themToday, week: [{ day, me, them }] }] }` |
| `POST /v1/invite` | | `{ code }` (8 characters) |
| `POST /v1/accept` | `{ code, today }` | `{ friend, already }` |
| `DELETE /v1/friends/:id` | | |

Requests after registration carry `Authorization: Bearer <id>.<secret>`.
Errors are `{ error: code }`; the client knows `code_not_found`, `bad_code`,
`own_code`, `too_many_friends`, `name_required`, `unauthorized`, `bad_today`.
A 401 makes the client forget its identity.

## Pronunciation feedback and its limits

`views/pron-coach.js` records the learner, plays the recording back next to the
model voice and combines two checks:

- what the browser's speech recogniser heard, compared with the target by the pack (mora or syllables);
- the pitch of the recording, tracked on the device (`speech/f0.js`) and compared by the pack with the target tones or pitch accent.

It is honest about what it could not do. No recogniser (usual for apps on the
iPhone home screen): only pitch is judged and the card says so. Audio too
quiet, noisy, short or distorted: "couldn't hear clearly", no score,
self-rating instead. Unit boundaries that had to be estimated are flagged.
Pitch tracking handles one voice in a quiet room; it cannot judge consonants
or vowels and it can be wrong.
