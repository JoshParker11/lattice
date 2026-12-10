# The local data folder

When Lattice runs on your computer (`npm run dev`, `npm start`), its shared files live in one local
folder with the same layout as the Lattice folder in Google Drive ([GOOGLE_DRIVE.md](GOOGLE_DRIVE.md)).
Default `drive/Lattice/` in the project; set `LATTICE_DIR` to put it anywhere (for example
inside a synced folder). It is private and git-ignored.

## API (server/localDrive.ts)

The dev server (`npm run dev`) and `npm start` mount the same tiny API. Paths are relative to the
folder and can't escape it; writes are atomic; file contents are never interpreted.

| Call | Purpose |
|---|---|
| `GET /api/drive/health` | `{ ok, kind: "local", root }` |
| `GET /api/drive/file?path=…` | file text; `204` + `X-Drive-Missing: 1` if absent |
| `PUT /api/drive/file?path=…[&ifAbsent=1]` | write; `ifAbsent` creates only (409 if it exists) |
| `GET /api/drive/list?path=…` | `[{ name, dir, size, modified }]` |
| `POST /api/drive/rename?from=…&to=…` | rename/move |
| `POST`/`DELETE /api/drive/lock?name=…&owner=…&ttl=…` | advisory lock (423 while held by another owner) |

## Files

### `Language Hub/*.csv` (app only)

One CSV per tab of the progress sheet; columns and merge rules are in the folder's `README.md`
(written by the app) and in ARCHITECTURE.md. You may edit only the `suspended` column of
`items.csv`. `mastery_snapshot.csv` is a derived, read-only view for you or other agents.

### `Reports/` (app only)

`this-week.md` (updated daily), `week-YYYY-MM-DD.md` (last week's final report),
`tutor-handoff.md` (last 7 days: completed units, repeated errors with your own quotes, draft forms
to check, can-dos, proposed next).

## Backups and moving

Copy the folder. To move it, stop Lattice, move the folder, start with `LATTICE_DIR` pointing at
the new place. The browser's own copy merges back on the next sync, and unused session files are
republished automatically if they're missing.
