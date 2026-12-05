# Telugu Isle (Lattice)

A language-learning game, starting with Telugu. Every lesson is an island:
- its words come to the market to be sorted;
- you defend its shore from monster raids (word reviews);
- its sentences grow as trees you water (sentence reviews);
- you shadow at the lumber camp for timber;
- its quest line opens the route to the next island.

Underneath is a spaced-repetition engine (SM-2), in both directions:
- recognize: తెలుగు → English;
- produce: English → తెలుగు.

**Live site:** https://joshparker11.github.io/lattice/

## Where things live

| What | Where | Why |
|---|---|---|
| **Lessons:** words, sentences, lesson books, quests | This repository, `content/sets/` ([docs/CONTENT.md](docs/CONTENT.md)) | Versioned, reviewed by pull request, the same on every device, no API calls to load |
| **Your progress:** review schedule, every review, the learning path, quests done, speaking tasks | Your Google Drive: the **Lattice — Language Hub** sheet, plus `Game/save.json` (timber, unlocks) | Private to you, and readable by agents you allow, such as the speaking agent |
| **This device's copy** | IndexedDB in the browser | Works offline; syncs with Drive |

This repository is public, and so is everything the site loads. Keep personal
details out of lessons.

## Docs

- [docs/CONTENT.md](docs/CONTENT.md): adding and correcting lessons (`npm run content`).
- [docs/IMPORT_FORMAT.md](docs/IMPORT_FORMAT.md): the study-set workbook (`.xlsx`) a lesson is converted from.
- [docs/ISLAND_FORMAT.md](docs/ISLAND_FORMAT.md): island files (lesson book, quests, species, pictures).
- [docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md): how the conversation agent picks up speaking quests and reports back.
- [docs/game/DESIGN.md](docs/game/DESIGN.md) and [docs/game/VERTICAL_SLICE.md](docs/game/VERTICAL_SLICE.md): the game's design, and the plan for the first playable version.

## The progress sheet

The app creates the sheet the first time you connect, in a **Lattice** folder in
your Drive, and finds it again from any browser by a hidden tag.

| Tab | Contents | Agents may |
|---|---|---|
| `README` | Schema and rules, for humans and agents | read |
| `items` | Every word and sentence in your lessons, with its status (new / learning / review / mature = known / suspended) | read; set `suspended` (with `updated`) |
| `cards` | SRS state: two cards per item, with `due`, `interval_days`, `ease`, `reps`, `lapses` | read |
| `log` | Every review (grade 1–4, timing, `srs` or `drill`) | read |
| `history` | The learning path: added, revisited, and every status change | read |
| `quests` | The quest log: each quest started and done, per island | read |
| `agent` | Speaking tasks: the game's request, the agent's result | per [docs/AGENT_PROTOCOL.md](docs/AGENT_PROTOCOL.md) |

How sync merges:
- `cards`: the newest review wins.
- `log`, `history` and `quests`: the union of both copies.
- `agent`: rows merge by id, and the newer `updated` wins.
- `items`: rewritten by the app; only `suspended` is read back.

Sync runs on sign-in, after study sessions, a minute after any change, and from
**Ledger › Sync**.

### Google sign-in (security)

- Uses Google Identity Services in the browser with the narrowest scope,
  `drive.file`. The app can only see files it created, not the rest of your
  Drive.
- There is no client secret (a static site can't keep one). The OAuth client ID
  is public by design, and Google only issues tokens to the authorized origins
  configured on it.
- The access token lives only in memory, expires after about an hour, and is
  revoked when you disconnect.
- The production build ships a strict Content-Security-Policy that only allows
  Google's sign-in script and the Sheets and Drive APIs.

### One-time Google Cloud setup

1. In [Google Cloud Console](https://console.cloud.google.com/projectcreate), create a project.
2. Enable the **Google Sheets API** and the **Google Drive API**.
3. Configure **Google Auth Platform** (the consent screen): choose External, keep it in *Testing*, and add yourself as a test user.
4. Under **Data access**, add the scope `https://www.googleapis.com/auth/drive.file`.
5. Under **Clients**, create an OAuth client ID of type *Web application*. Add these authorized JavaScript origins: `http://localhost:5173` and `https://joshparker11.github.io`.
6. Put the client ID in [`src/config.ts`](src/config.ts) (`GOOGLE_CLIENT_ID`). It's public by design, so committing it is safe.

## Development

```bash
npm install
npm run dev                  # http://localhost:5173/lattice/
npm test                     # Vitest, including a check of every lesson in content/
npm run build                # type-check + production build into dist/
npm run content -- check     # check the lessons only
```

Stack: Vite, React and TypeScript for the app; plain-JavaScript WebGL2 for the
world; no backend. Hash routes mean GitHub Pages needs no rewrite rules.

```
content/sets/   lessons (set.json, island.json)
src/
  lib/          the study engine: types, srs, store (IndexedDB), content loader, Sheets/Drive sync
  game/         rules on top of it: islands, trees, villagers, quests, game save, agent tasks, audio
  isle/         the parchment screens (island view, market, raid, watering, shadowing, book, quests, ledger)
  scene/        the 3D island: one region (WebGL context) per island
  engine/       WebGL renderer, shaders, water
  world/        procedural island, flora, buildings, villagers
  views/        the classic Lattice pages (#/today, #/review, …), kept for now
  proto/        the original prototype's code, for reference
scripts/        content.ts: workbook → lesson, island files, checks
```

Personal working files (source workbooks, notes) go in `local-data/`, which is
git-ignored.

## Deployment

Pushes to `main` run the tests and deploy via [`.github/workflows/pages.yml`](.github/workflows/pages.yml).
