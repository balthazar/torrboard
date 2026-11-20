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
