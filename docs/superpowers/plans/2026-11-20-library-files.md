# Library Entries for Torrent-less Media Files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Media files on disk that no Deluge torrent owns show up in the media grid as library entries with posters, without ever re-adding or re-downloading anything.

**Architecture:** A new pure module `matchFiles.js` decides which files belong to which torrent (fixing today's over-matching) and returns the leftovers. `getDeluge` exposes those leftovers as `library` entries shaped like torrents, with ids `file-<sha1(path)>` that link to `MediaInfo` through the existing `torrents` array. Home renders torrents and library together; the RSS job and metadata refresh treat library entries like torrents.

**Tech Stack:** Node (CommonJS server), Apollo GraphQL, mongoose, React + Apollo client, `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-20-library-files-design.md`

## Global Constraints

- Nothing in this change may call Deluge's add/download methods or otherwise re-add a removed torrent.
- Library ids are `file-` + 40-char hex sha1 of the absolute path; they must contain no `.` (used as a Mongo field-name segment in `Config.fetchedMedias`).
- The Torrents management page (`src/components/Torrents.jsx`) keeps showing Deluge torrents only.
- Library entries are media files only: same `isMedia` rule as `getFiles` (`.mkv .avi .mp4`, no `sample` in path); `.rar` files never become library entries.
- Library-only cards get no actions (no remove/delete) in this change.
- Tests run with `npm test` (`node --test "src/**/*.test.js"`).

## Review Focus

1. Deluge unreachable or not connected (`update_ui` returns no torrents): every file would look torrent-less. Expected: `library` is `[]`, not 766 entries, and the refresh job does nothing. Owned by Task 2.
2. A torrent whose parsed title is empty or short (`(REQ)Pinball.The.Man.Who.Saved.The.Game.2022...` parses to `""`): it must own only files under its own folder, never every file. Owned by Task 1.
3. Single-file torrents whose name is the file (`Kaamelott.Deuxieme.volet.partie.1.2025...H265-Slay3R.mkv` saved as `dl/<name>`): the file belongs to the torrent, not the library. Owned by Task 1.
4. Extracted names differing only in case or separators from the torrent (`to.catch.a.killer.2023.1080p.web.h264-slot.mkv` vs torrent `To.Catch.A.Killer.2023.1080p.WEB.H264-SLOT`): still owned by the torrent. Owned by Task 1.
5. Title prefix collisions (`The.Gift.2015...` must not claim `Exit.Through.the.Gift.Shop...mkv`). Owned by Task 1.

---

### Task 1: File-to-torrent matching module

**Files:**
- Create: `src/server/fn/matchFiles.js`
- Test: `src/server/fn/matchFiles.test.js`

**Interfaces:**
- Produces: `matchFiles(torrents: Array<{id: string, name: string}>, files: string[], dlDir: string) -> { byTorrent: { [id]: string[] }, orphans: string[] }` and `libraryId(path: string) -> string`, both exported from `matchFiles.js`. `files` is `getFiles().files` (absolute paths, may include `.rar`). `byTorrent[id]` includes `.rar` files (callers pick `rar`/`videos` from it as today). `orphans` excludes `.rar`.

Matching rules, applied per file (normalize = lowercase, collapse runs of space/underscore/dot to a single `.`, strip extension when comparing names):
1. **Own folder:** a file at `${dlDir}/${name}` or under `${dlDir}/${name}/` belongs to that torrent only. Files claimed this way are not eligible for rules 2 and 3.
2. **Release name:** otherwise, a file whose normalized basename equals or starts with the torrent's normalized name belongs to it.
3. **Title key:** otherwise, a file whose normalized basename starts with the torrent's title key belongs to it. Title key = the existing derivation in `deluge.js` (ptn title, lowercased, spaces to dots, drop `trilogy`, drop `.sNN...`), and is skipped when shorter than 4 characters after removing dots.
- Several torrents may own the same file via rules 2 and 3 (season packs and single episodes overlap today; keep that).
- `orphans` = non-`.rar` files owned by no torrent.

- [ ] **Step 1: Write the failing tests**

```js
const DL = '/home/media/dl'
const t = (id, name) => ({ id, name })

test('own folder: a torrent owns files under dl/<name>/', () => {
  const r = matchFiles([t('a', 'Show.S01.1080p-GRP')], [`${DL}/Show.S01.1080p-GRP/e01.mkv`], DL)
  assert.deepEqual(r.byTorrent.a, [`${DL}/Show.S01.1080p-GRP/e01.mkv`])
  assert.deepEqual(r.orphans, [])
})

test('single-file torrent owns dl/<name>', () => {
  const name = 'Kaamelott.Deuxieme.volet.partie.1.2025.FRENCH.2160p.HDR.DV.WEB-DL.H265-Slay3R.mkv'
  const r = matchFiles([t('k', name)], [`${DL}/${name}`], DL)
  assert.deepEqual(r.byTorrent.k, [`${DL}/${name}`])
  assert.deepEqual(r.orphans, [])
})

test('empty parsed title owns only its own folder', () => {
  const name = '(REQ)Pinball.The.Man.Who.Saved.The.Game.2022.1080p.WEBRip.x264.AAC5'
  const other = `${DL}/__extracted/Robot.Carnival.1987.1080p.BluRay.x264-SADPANDA.mkv`
  const r = matchFiles([t('p', name)], [`${DL}/${name}/pinball.mp4`, other], DL)
  assert.deepEqual(r.byTorrent.p, [`${DL}/${name}/pinball.mp4`])
  assert.deepEqual(r.orphans, [other])
})

test('extracted file matches release name across case and separators', () => {
  const f = `${DL}/__extracted/to.catch.a.killer.2023.1080p.web.h264-slot.mkv`
  const r = matchFiles([t('c', 'To.Catch.A.Killer.2023.1080p.WEB.H264-SLOT')], [f], DL)
  assert.deepEqual(r.byTorrent.c, [f])
})

test('title key must prefix the basename', () => {
  const f = `${DL}/__extracted/Exit.Through.the.Gift.Shop.2010.PROPER.1080p.BluRay.x264-PHOBOS.mkv`
  const r = matchFiles([t('g', 'The.Gift.2015.1080p.BluRay.x264-nikt0')], [f], DL)
  assert.deepEqual(r.byTorrent.g, [])
  assert.deepEqual(r.orphans, [f])
})

test('a file inside one torrent folder is not claimed by another torrent', () => {
  const f = `${DL}/Monk.S01-S08/Monk.S01E01.mkv`
  const r = matchFiles([t('m', 'Monk.S01-S08'), t('x', 'Monk.S01E01.1080p-GRP')], [f], DL)
  assert.deepEqual(r.byTorrent.x, [])
})

test('rar and sample-free inputs: rars are never orphans', () => {
  const r = matchFiles([], [`${DL}/__extracted/x.rar`, `${DL}/Lost/movie.mkv`], DL)
  assert.deepEqual(r.orphans, [`${DL}/Lost/movie.mkv`])
})

test('libraryId is file- plus sha1 hex, no dots', () => {
  const id = libraryId(`${DL}/__extracted/h-animatrix1080-x264.mkv`)
  assert.match(id, /^file-[0-9a-f]{40}$/)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL with `Cannot find module './matchFiles'`

- [ ] **Step 3: Implement `matchFiles` and `libraryId` in `src/server/fn/matchFiles.js`**

`libraryId` uses `crypto.createHash('sha1')`. Every torrent id appears as a key of `byTorrent` (empty array when it owns nothing).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests PASS, including existing suites

- [ ] **Step 5: Commit**

```bash
git add src/server/fn/matchFiles.js src/server/fn/matchFiles.test.js
git commit -m "add matchFiles: assign media files to torrents by own folder, release name, or a prefix title key, and report the rest"
```

### Task 2: Serve library entries from getDeluge and GraphQL

**Files:**
- Modify: `src/server/fn/deluge.js:95-140` (`getDeluge`)
- Modify: `src/server/graphql.js` (`type Deluge`)

**Interfaces:**
- Consumes: `matchFiles`, `libraryId` (Task 1).
- Produces: `getDeluge()` resolves to `{ stats, torrents, library, filesUnavailable }`. Each library entry: `{ id: libraryId(path), name: <basename without extension>, videos: [path], rar: null, state: 'Library', time_added: <file mtime in seconds>, meta: ptn(name), mediaInfo: byTorrentId[id] }`. GraphQL: `type Deluge { ... library: [DelugeTorrent] }`.

- [ ] **Step 1: Replace the inline `related` filter in `getDeluge` with `matchFiles(torrentList, files, \`${DOWNLOAD_DIR}/dl\`)`**

`rar` and `videos` for each torrent come from `byTorrent[id]` with the existing selection rules (first non-`.partN` `.rar`; videos = non-`.rar`).

- [ ] **Step 2: Build `library` from `orphans`**

`time_added` from `fs.promises.stat(path).mtimeMs / 1000`; a stat failure (file removed mid-request) drops that entry. Both early-return paths (no `data.torrents`) return `library: []`.

- [ ] **Step 3: Add `library: [DelugeTorrent]` to `type Deluge` in `graphql.js`**

- [ ] **Step 4: Verify against production data**

Run inside the running pod (the same harness used during design):
`kubectl --context dadonew -n apps exec deploy/torrboard -c torrboard -- sh -c 'cd /app && NODE_ENV=production node -e "<connect mongoose to MONGO_URL; call getDeluge; print torrents.length, library.length, library names, and the videos count of the Pinball torrent>"'` with the modified files copied in via `kubectl cp` to a temp dir (not over `/app`).
Expected: Pinball torrent videos count is small (its own folder only), and library includes `h-animatrix1080-x264`, `Exit.Through.the.Gift.Shop...`, `to.catch.a.killer...`, `TT3D.Closer.to.the.Edge...`, `Robot.Carnival...`. Record the full library count in the commit message.

- [ ] **Step 5: Commit**

```bash
git add src/server/fn/deluge.js src/server/graphql.js
git commit -m "serve media files no torrent owns as library entries next to torrents"
```

### Task 3: Show library entries in the media grid

**Files:**
- Modify: `src/components/Home.jsx:20-52` (`GET_MEDIAS`), and the list building near `:390-445`

**Interfaces:**
- Consumes: `deluge.library` (Task 2), same fields as `deluge.torrents` in `GET_MEDIAS`.

- [ ] **Step 1: Request `library { ...same fields as torrents }` in `GET_MEDIAS`**

- [ ] **Step 2: Build the grid from `torrents.concat(library)`**

Grouping by `mediaInfo.imdbID || meta.title || name` stays as is, so a library file joins its title's card. `MediaModal` hides torrent-only actions when every id in `item.ids` starts with `file-` (check `MediaModal.jsx` for any action that calls `torrentAction`; the IMDb override `setImdb` stays available).

- [ ] **Step 3: Verify in the dev server**

Run: `npm run dev` (or `scripts/dev.sh`, which walks prod files over HTTP) and open the home grid.
Expected: no console errors; a card per library film; torrent cards unchanged; Torrents page list count unchanged.

- [ ] **Step 4: Commit**

```bash
git add src/components/Home.jsx src/components/MediaModal.jsx
git commit -m "show library entries in the media grid alongside torrents"
```

### Task 4: RSS dedup and metadata refresh include library entries

**Files:**
- Modify: `src/server/fn/downloadRSS.js:7-20`
- Modify: `src/server/fn/refreshMediaInfos.js` (start of the exported function)

**Interfaces:**
- Consumes: `getDeluge().library` (Task 2).

- [ ] **Step 1: In `downloadRSS`, build `torrentKeys` from `torrents.concat(library)`**

- [ ] **Step 2: In `refreshMediaInfos`, iterate `torrents.concat(library)`**

No other change: `fetchedMedias.<id>` works because library ids contain no dots, and `getMediaInfo(id, ...)` stores the id in `MediaInfo.torrents`.

- [ ] **Step 3: Run tests**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/server/fn/downloadRSS.js src/server/fn/refreshMediaInfos.js
git commit -m "count library entries as owned for rss auto-grab and resolve their metadata"
```

### Task 5: Link the five extracted films to their existing records, deploy, verify

**Files:**
- Create: `scripts/linkLibraryFiles.js`

**Interfaces:**
- Consumes: `libraryId` (Task 1).
- Usage: `node scripts/linkLibraryFiles.js <oldTorrentId>=<absolutePath> ...` connects with `MONGO_URL`, and for each pair runs `MediaInfo.updateOne({ torrents: oldTorrentId }, { $addToSet: { torrents: libraryId(path) } })` and sets `Config.fetchedMedias.<libraryId(path)> = true`, printing matched/modified counts.

- [ ] **Step 1: Write the script** (follow the connection pattern in `scripts/remapMismatched.js`)

- [ ] **Step 2: Commit the script**

```bash
git add scripts/linkLibraryFiles.js
git commit -m "add one-off script linking extracted files to the media records of their removed torrents"
```

- [ ] **Step 3: Push to master** (the `deploy.yml` workflow builds and rolls out `deployment/torrboard`)

Run: `git push origin master` then `kubectl --context dadonew -n apps rollout status deploy/torrboard --timeout=600s`
Expected: rollout succeeds on the new image

- [ ] **Step 4: Run the script in the deployed pod**

Pairs:
- `486772a6bb5b65c9eef2da11251933e466dc73ce=/home/media/dl/__extracted/h-animatrix1080-x264.mkv`
- `7f11e58c789a698c6dcfb3d2760171466e8d43e2=/home/media/dl/__extracted/Exit.Through.the.Gift.Shop.2010.PROPER.1080p.BluRay.x264-PHOBOS.mkv`
- `2408a636b6dc0b3c4c9c116e8bea497572c5e4a8=/home/media/dl/__extracted/to.catch.a.killer.2023.1080p.web.h264-slot.mkv`
- `28e14c2ab6d9fcfc0d90f76a04c4b5bcfd9020a8=/home/media/dl/__extracted/TT3D.Closer.to.the.Edge.2011.1080p.BluRay.x264-PHOBOS.mkv`
- `2c81d63733d01235cd3ca62e59c607316aaf217b=/home/media/dl/__extracted/Robot.Carnival.1987.1080p.BluRay.x264-SADPANDA.mkv`

Expected: 5 matched, 5 modified

- [ ] **Step 5: Verify on media.natazar.org**

Expected: the five films show as their own cards with posters; the Pinball card shows only Pinball; site returns 200; no new errors in `kubectl -n apps logs deploy/torrboard -c torrboard --since=10m`.
