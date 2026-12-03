# Lattice

A calm, focused hub for language study, starting with Telugu.

**Live site:** https://joshparker11.github.io/lattice/

- **Today:** what's due, streak and progress by status.
- **Review:** spaced-repetition reviews of every word and sentence in both directions
  (తెలుగు → English to recognize, English → తెలుగు to produce). Keyboard: <kbd>Space</kbd> shows the answer, <kbd>1</kbd>–<kbd>4</kbd> grade it.
- **Notebook:** an interactive view of the verb seed trees. Pick a branch in each bracket and a seed ending
  to build a sentence. Also shows the pronoun grids, extra lines and conversations, with a practice mode
  where you play A or B.
- **Library:** search every item and see its status and review history; suspend items.
- **Settings:** import a study set, connect Google Sheets, adjust study settings.

New material comes in as one study-set workbook per lesson. The format, and how overlap with words you
already have is handled, is in [docs/IMPORT_FORMAT.md](docs/IMPORT_FORMAT.md). Point agents there.

## How data is stored

Lattice is local-first. Everything is cached in the browser, and the durable shared copy lives in a
Google Sheet called **Lattice — Language Hub** in your Drive. The app creates it the first time you connect.

The sheet lives in a **Lattice** folder that the app creates in your Drive:

```
Lattice/
  Lattice — Language Hub   the sheet (tabs below)
  Audio/                   text-to-speech clips (planned)
  Sets/                    copies of imported study-set files (planned)
  Game/                    quests, NPCs and player state as JSON (planned)
```

The folders are found by a hidden tag (`appProperties.latticeFolder`), so you can rename or move them.

| Tab | Contents | Agents may |
|---|---|---|
| `README` | Schema and rules, written for humans and agents | read |
| `items` | One row per word or sentence: `target` (script), `romanized`, `english`, `hint`, `group`, `form`, notes, `added` (date first met), `first_set`, `sets`, `status`, `suspended`, `updated` | add rows (blank `id` is fine); edit rows and set `updated` to now; set `suspended` |
| `cards` | SRS state: two cards per item (`recognize`, `produce`), with `due`, `interval_days`, `ease`, `reps`, `lapses` | read |
| `pages` | Notebook pages (seed trees, grids, sets, conversations) as JSON | add or replace rows |
| `log` | Every review (grade 1–4, timing) | read |
| `sets` | One row per imported study set: title, import time, file, counts, how many items were new | read |
| `history` | The learning path: `added`, `revisited` (back in a later set), and every `status` change (e.g. `review → mature`) | read |

How sync merges: the app pulls the sheet, merges it with the local copy and writes the result back.
For `items` the newest `updated` wins, for `cards` the newest `last_review` wins, `pages` from the sheet win,
`sets` are merged by id, and `log` and `history` are the union of both. Sync runs on sign-in, at the end of each review session, a minute after any
change, and from **Settings → Sync now**.

### Google sign-in (security)

- Uses Google Identity Services in the browser with the narrowest scope, `drive.file`. The app can only
  see spreadsheets it created, not the rest of your Drive.
- There is no client secret (a static site can't keep one). The OAuth client ID is public by design, and Google
  only issues tokens to the authorized JavaScript origins configured on it.
- The access token lives only in memory, never in localStorage. It expires after about an hour and is
  revoked when you disconnect.
- The production build ships a strict Content-Security-Policy that only allows Google's sign-in script
  and the Sheets and Drive APIs.

### One-time Google Cloud setup

1. In [Google Cloud Console](https://console.cloud.google.com/projectcreate), create a project.
2. Enable the **Google Sheets API** and the **Google Drive API**.
3. Configure **Google Auth Platform** (the consent screen): choose External, keep it in *Testing*, and add yourself as a test user.
4. Under **Data access**, add the scope `https://www.googleapis.com/auth/drive.file`.
5. Under **Clients**, create an OAuth client ID of type *Web application*. Add these authorized JavaScript origins:
   `http://localhost:5173` and `https://joshparker11.github.io`.
6. Put the client ID in [`src/config.ts`](src/config.ts) (`GOOGLE_CLIENT_ID`), then commit and push. It's public by
   design, so committing it is safe. From then on the site just shows a normal **Sign in with Google** button.

### One sheet, every browser

The app tags its sheet with a hidden Drive property (`appProperties.latticeHub = 1`). When you sign in from any
browser it looks for that tag, so you always get the same sheet, even after renaming it. It never creates a sheet
on its own: if none exists you get a **Create my Lattice sheet** button once. Agents can work on the sheet through
your Google account like any other file in your Drive.

## Development

```bash
npm install
npm run dev        # http://localhost:5173/lattice/
npm run build      # type-check + production build into dist/
```

Stack: Vite, React and TypeScript, with no backend. Hash routes (`#/notebook/v11`) mean GitHub Pages needs no
rewrite rules. Personal study data is not committed. Put exports in `local-data/` (gitignored) and import
them from Settings.

```
src/
  lib/types.ts      data model (mirrors the sheet tabs)
  lib/srs.ts        SM-2 style scheduler
  lib/queue.ts      builds review sessions
  lib/store.ts      local-first store (localStorage)
  lib/importer.ts   notebook export → items/pages
  lib/google.ts     Google Identity Services sign-in
  lib/sheets.ts     Sheets schema + pull/merge/push sync
  views/            Home, Review, Notebook, Library, Settings
```

## Deployment

Pushes to `main` build and deploy via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

## Roadmap

- Gamified layer on top of `log` (XP, streak goals, levels). `todayStats()` in `store.ts` is the starting point.
- More languages: items and pages already carry a `lang` code.
