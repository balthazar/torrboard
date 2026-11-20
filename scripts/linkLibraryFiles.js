// Link extracted files to the MediaInfo record of the torrent they came from,
// for torrents that were removed from Deluge after extraction. The file then
// shows as a library entry with its old poster and rating, with no new
// OMDb/TMDB lookup.
//
// For each pair, the file's library id is first pulled from any record the
// metadata refresh may already have (mis)attached it to, then added to the
// record that holds the old torrent id, and marked fetched in Config.
//
// Usage:
//   node scripts/linkLibraryFiles.js <oldTorrentId>=<absolutePath> ...
require('dotenv').config()
const mongoose = require('mongoose')

const MediaInfo = require('../src/server/models/MediaInfo')
const Config = require('../src/server/models/Config')
const { libraryId } = require('../src/server/fn/matchFiles')

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27018/torrboard'

const pairs = process.argv
  .slice(2)
  .map(arg => {
    const i = arg.indexOf('=')
    return i > 0 ? { torrentId: arg.slice(0, i), path: arg.slice(i + 1) } : null
  })
  .filter(Boolean)

const run = async () => {
  if (!pairs.length) {
    console.log('usage: node scripts/linkLibraryFiles.js <oldTorrentId>=<absolutePath> ...')
    return
  }

  await mongoose.connect(MONGO_URL, { directConnection: true })

  let matched = 0
  let modified = 0
  for (const { torrentId, path } of pairs) {
    const id = libraryId(path)
    await MediaInfo.updateMany({ torrents: id }, { $pull: { torrents: id } })
    const res = await MediaInfo.updateOne({ torrents: torrentId }, { $addToSet: { torrents: id } })
    await Config.updateOne({}, { $set: { [`fetchedMedias.${id}`]: true } })
    matched += res.matchedCount
    modified += res.modifiedCount
    console.log(`${res.matchedCount ? 'linked' : 'NO RECORD'}  ${torrentId} -> ${id}  ${path}`)
  }
  console.log(`matched ${matched}, modified ${modified} of ${pairs.length}`)
}

run()
  .catch(err => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
