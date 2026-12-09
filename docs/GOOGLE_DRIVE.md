# Google Drive

Everything Lattice shares goes through one interface, `DriveAdapter` in `src/io/drive.ts`:
`available`, `read`, `write` (with create-only), `list`, `lock`/`unlock`, `location`. There are two
implementations, chosen once at startup (`src/io/pickDrive.ts`):

| Where Lattice runs | Adapter | Files |
|---|---|---|
| The hosted site (GitHub Pages) | `GoogleDrive` (`src/io/googleDrive.ts`) | the **Lattice** folder in your Google Drive |
| `npm run dev` / `npm start` on your computer | `LocalDrive` | a local folder ([LOCAL_DRIVE.md](LOCAL_DRIVE.md)) |

The local folder is used whenever its file server answers; otherwise Google Drive. `VITE_DRIVE=google`
(or `local`) forces one, e.g. `VITE_DRIVE=google npm run dev` to try Google Drive locally. Nothing in
`core/`, the store, the daily loop or the pages depends on which one is in use.

## In your Drive

```
My Drive/Lattice/
  Language Hub/*.csv                 your progress, one CSV per tab (io/hub.ts)
  Speaking/CURRENT.json              which Muse sessions are ready (Muse reads this)
  Speaking/RULES-v3.md, TODAY.md
  Speaking/packets/<plan>/slots/<n>/prompt.md, response.json
  Reports/this-week.md, tutor-handoff.md, week-YYYY-MM-DD.md
  .locks/                            advisory sync locks (ignore)
```

The layout is the same as the local folder's. If you used the earlier version of Lattice, its files
(the "Lattice — Language Hub" sheet, Audio/, Sets/, Game/, Speaking/RULES.md and Speaking/tasks/)
stay where they are and are no longer used; delete them whenever you like.

## Signing in

- **Scope** `drive.file` only: Lattice can see and change only files it created. The client ID in
  `src/config.ts` is public by design; there is no client secret, and none may ever ship in the
  build or a prompt.
- **Connect** from the sync pill, the Muse card on Today, or Settings › Google Drive. The sign-in
  is saved on the device until Google expires it (about an hour); after that the pill says
  **Tap to reconnect**, and one tap signs in again without the consent screen.
- **Signed out, nothing stops.** Study continues on the device; the loop shows "not connected"
  and publishes, imports and syncs as soon as you reconnect.

## How files are found

- Every file and folder carries a hidden tag (`appProperties.latticePath`, a hash of its logical
  path), so any browser finds the same file again, and renaming or moving it in Drive breaks
  nothing. The Lattice folder itself is tagged `latticeFolder=root`.
- A folder of the same name that the app made earlier (such as the earlier version's `Speaking/`)
  is adopted rather than duplicated, so Muse never sees two `Speaking` folders.
- Path → ID lookups are cached in IndexedDB. A file deleted in Drive is looked up again; a
  missing prompt or stub for an unused session is published again by the loop.
- `response.json` is created **create-only**: if it exists (on any device), it is never
  overwritten.
- `lock`/`unlock` write `.locks/<name>.json` (owner and expiry). Drive has no real locks; this is
  advisory, like the local folder's, and keeps two open windows from publishing at once.

## Muse's access

Muse reaches the same files through its own Google Drive access on your account. It must **edit
`response.json` in place**. Because of the `drive.file` scope, a file Muse *creates* (for example
a new `response.json` next to a deleted one) is invisible to Lattice. If Muse's Drive connector
can't edit files, use **Copy prompt** / **Paste result** on the Speak page: same checks, same
result.

Run the smoke test in [MUSE_SETUP.md](MUSE_SETUP.md) once before relying on it.

## Progress from the earlier version

On each device that ran the earlier version, the first launch carries over its flashcards
(schedule, ease, lapses) and review log by item ID (`src/io/legacy.ts`): the newest review of each
card wins and the log is unioned, so doing it on two devices double-counts nothing. It then syncs
to the Language Hub like any other progress. Earlier quest, speaking-task and island data are not
carried over.

## Google Cloud (one time; done for this site)

1. A Google Cloud project with the **Google Drive API** enabled.
2. OAuth consent screen: External, Testing, with yourself as a test user.
3. Scope: `https://www.googleapis.com/auth/drive.file` only.
4. An OAuth client ID (Web) whose authorized JavaScript origins are `http://localhost:5173` and the
   GitHub Pages origin. The dev server runs on port 5173 on `localhost` for this reason.
5. The client ID goes in `src/config.ts` (or the `GOOGLE_CLIENT_ID` repository variable, which the
   Pages workflow passes in as `VITE_GOOGLE_CLIENT_ID`).

## Release checklist

- [ ] Connect, open Today: the Lattice folder gets Language Hub/, Speaking/ and Reports/.
- [ ] Muse reads `CURRENT.json`, the prompt and the stub; writes a final result; Lattice imports
      it once; a second check is a no-op.
- [ ] Token expiry mid-day: local study continues; one tap reconnects and resumes publishing and
      import.
- [ ] Two devices: evidence unions, no duplicate receipt or review credit.
- [ ] Paste fallback still imports identically.
- [ ] Phone layout.

## Later options

- **A Google Sheet instead of CSVs.** Implement `syncHub`/`writeHub` in `io/orchestrator.ts`
  against one spreadsheet with a tab per CSV (same headers: `io/hub.ts` `H`), using
  `values.batchGet` and `values.batchUpdate`, and keep `merge()` exactly as is. Only worth it if
  you want to read your progress as a sheet.
- **An always-on worker.** If you regularly run out of prepared sessions or need new ones while
  no browser is open, run the same pure `core/` functions in a small scheduled job. It must then be
  the **only** writer of the hub and session files (the browser reads), use the same adapter and
  receipts, and stop while the browser is active. Don't build it until there's a real need.
