# Library entries for media files without a torrent

Date: 2026-11-20. Status: approved.

## Why

Finished torrents get removed from Deluge after their rars are extracted to
`dl/__extracted` (or when the user just wants to stop seeding). The media
viewer is built from Deluge's torrent list, so a removed torrent's files vanish
from it even though they are still on disk. The user wants those files to stay
browsable and playable, and removing a torrent must never cause it to be
re-added or re-downloaded.

## Current behaviour (what this changes)

- `getDeluge` (`src/server/fn/deluge.js`) maps each Deluge torrent to the media
  files whose path contains the torrent name, or a title key parsed from the
  name with `parse-torrent-name`.
- Bug: a torrent whose parsed title is empty (today
  `(REQ)Pinball.The.Man.Who.Saved.The.Game...`) gets key `""`, and every path
  contains `""`, so it claims all 766 media files. Short or generic titles also
  over-match ("The Gift" claims "Exit Through the Gift Shop").
- Metadata (`MediaInfo`) is linked only by torrent id (`MediaInfo.torrents`);
  `refreshMediaInfos` only looks at torrents.
- `downloadRSS` decides "already have it" from Deluge torrents only.

## Goals

1. Fix file-to-torrent matching so a torrent only claims its own files: files
   under its own folder in `dl`, or extracted files whose name matches the
   release name. Empty or very short parsed titles never match.
2. Media files claimed by no torrent become library entries, served alongside
   torrents and rendered with the same card UI. They group by IMDb id like
   torrents do, so a stray episode joins its series card.
3. Library entries get ids `file-<sha1 of absolute path>` and are linked to
   `MediaInfo` through the existing `torrents` array, so `getMediaInfo`, the
   `setImdb` override and the `byTorrentId` lookup work unchanged. (Planning
   change from the first draft's separate `files` field: the id doubles as a
   `Config.fetchedMedias.<id>` key, which cannot contain the dots a raw path
   has.) `refreshMediaInfos` also resolves library entries, with the same
   rate limits and attempt tracking.
4. One-off: the five films extracted on 2026-11-20 (The Animatrix, Exit Through
   the Gift Shop, To Catch a Killer, TT3D Closer to the Edge, Robot Carnival)
   get their existing `mediainfos` records linked to their new paths, so they
   need no new lookup.
5. `downloadRSS` also treats library entries as owned.

## Non-goals

- No delete or other actions on library-only cards (may come later).
- No change to the Torrents management page; it stays Deluge-only.
- No automatic torrent removal after extraction.

## Anti-goals

- Anything that re-adds a torrent or starts a download for a removed torrent.
- Library entries flooding the grid with samples, subtitles or non-media files
  (reuse the existing `isMedia` filter and sample exclusion).

## Approaches considered

- **Server-side library entries (chosen):** fixes the root cause, keeps
  metadata and RSS dedup on the server where they already live.
- Re-add removed torrents from magnet links, paused: rejected. Risks
  re-downloading, leaves errored torrents in Deluge, and would still not match
  renamed files like `h-animatrix1080-x264.mkv`.
- Client-only grouping of unmatched files: rejected. Metadata refresh and RSS
  dedup run on the server and would not see them.

## Left to the builder

- Exact matching rule and minimum key length; how a library entry's display
  name and id are derived (e.g. `file:<path>`); whether library entries extend
  the existing `deluge.torrents` GraphQL list or come from a sibling field.
- Tests for the matching rule using the real problem names above.
