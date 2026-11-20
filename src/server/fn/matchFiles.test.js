const { test } = require('node:test')
const assert = require('node:assert')

const { matchFiles, libraryId } = require('./matchFiles')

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

test('rars are never orphans', () => {
  const r = matchFiles([], [`${DL}/__extracted/x.rar`, `${DL}/Lost/movie.mkv`], DL)
  assert.deepEqual(r.orphans, [`${DL}/Lost/movie.mkv`])
})

test('libraryId is file- plus sha1 hex, no dots', () => {
  const id = libraryId(`${DL}/__extracted/h-animatrix1080-x264.mkv`)
  assert.match(id, /^file-[0-9a-f]{40}$/)
})

const { describeOrphan, ownedKey, metaKey } = require('./matchFiles')

test('title key with a year does not claim the same title from another year', () => {
  const f = `${DL}/__extracted/The.Gift.2000.1080p.BluRay.x264-OTHER.mkv`
  const r = matchFiles([t('g', 'The.Gift.2015.1080p.BluRay.x264-nikt0')], [f], DL)
  assert.deepEqual(r.byTorrent.g, [])
  assert.deepEqual(r.orphans, [f])
})

test('series title key does not claim a longer series title', () => {
  const f = `${DL}/__extracted/Dark.Matter.S01E01.1080p.WEB.H264-GRP.mkv`
  const r = matchFiles([t('d', 'Dark.S01.1080p.WEB.H264-GRP')], [f], DL)
  assert.deepEqual(r.byTorrent.d, [])
})

test('series title key still claims its own episodes, with or without season', () => {
  const a = `${DL}/__extracted/Dark.S01E03.1080p.WEB.H264-GRP.mkv`
  const b = `${DL}/__extracted/Tengoku.Daimakyou.E05.MULTi.1080p.WEB.H264-AMB3R.mkv`
  const r = matchFiles(
    [t('d', 'Dark.S01.1080p.WEB.H264-GRP'), t('k', 'Tengoku.Daimakyou.S01.MULTi.1080p.WEB.H264-AMB3R')],
    [a, b],
    DL,
  )
  assert.deepEqual(r.byTorrent.d, [a])
  assert.deepEqual(r.byTorrent.k, [b])
})

test('describeOrphan names a file in a leftover torrent folder after the folder', () => {
  const d = describeOrphan(`${DL}/Show.S01.1080p-GRP/e01.mkv`, DL)
  assert.equal(d.name, 'Show.S01.1080p-GRP')
  assert.equal(d.meta.title, 'Show')
  assert.equal(d.meta.season, 1)
})

test('describeOrphan keeps the episode from the file name inside a season folder', () => {
  const d = describeOrphan(`${DL}/Show.S01.1080p-GRP/Show.S01E05.1080p-GRP.mkv`, DL)
  assert.equal(d.meta.season, 1)
  assert.equal(d.meta.episode, 5)
})

test('describeOrphan names extracted and top-level files after the file', () => {
  assert.equal(describeOrphan(`${DL}/__extracted/h-animatrix1080-x264.mkv`, DL).name, 'h-animatrix1080-x264')
  assert.equal(describeOrphan(`${DL}/rings.mp4`, DL).name, 'rings')
})

test('ownedKey ignores case and separators', () => {
  const k = ownedKey('Show.S01E05.1080p.WEB.H264-GRP')
  assert.equal(ownedKey('show.s01e05.1080p.web.h264-grp'), k)
  assert.equal(ownedKey('Show S01E05 1080p WEB H264-GRP'), k)
  assert.notEqual(ownedKey('Show.S01E06.1080p.WEB.H264-GRP'), k)
})

test('a lowercase extracted library file is owned under the feed title of its release', () => {
  const lib = describeOrphan(`${DL}/__extracted/show.s01e05.1080p.web.h264-grp.mkv`, DL)
  assert.equal(metaKey(lib.meta), ownedKey('Show S01E05 1080p WEB H264-GRP'))
})

test('a leftover season folder episode is owned under the feed title of that episode', () => {
  const lib = describeOrphan(`${DL}/Show.S01.1080p-GRP/Show.S01E05.1080p-GRP.mkv`, DL)
  assert.equal(metaKey(lib.meta), ownedKey('Show S01E05 1080p WEB H264-GRP'))
})

test('brackets and parentheses count as separators when matching', () => {
  const f = `${DL}/__extracted/Movie Title (2016) [1080p].mkv`
  const r = matchFiles([t('m', 'Movie.Title.2016.1080p.BluRay-GRP')], [f], DL)
  assert.deepEqual(r.byTorrent.m, [f])
})
