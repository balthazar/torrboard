const Config = require('../models/Config')
const getRSS = require('./getRSS')
const { getDeluge, download } = require('./deluge')
const { ownedKey, metaKey } = require('./matchFiles')

module.exports = async () => {
  const config = await Config.findOne({})
  const rss = await getRSS()
  const { torrents, library = [] } = await getDeluge()

  const autoGrabs = config.autoGrabs.reduce(
    (acc, cur) => ((acc[cur.toLowerCase()] = true), acc),
    {},
  )

  // Keys ignore case and separators: extracted files are usually lowercase
  // while feed titles are not. Library entries count as owned too, so removing
  // a torrent after extraction never makes the feed grab the release again.
  const owned = new Set(
    torrents.map(tor => ownedKey(tor.name)).concat(library.map(entry => metaKey(entry.meta))),
  )

  const relevants = {}

  rss.forEach(torrent => {
    const { meta } = torrent
    const key = meta.title.toLowerCase()
    if (autoGrabs[key] && meta.resolution === '1080p') {
      // Only add if there is none or older
      if (!relevants[key] || new Date(torrent.date) < new Date(relevants[key].date)) {
        relevants[key] = torrent
      }
    }
  })

  Object.keys(relevants).forEach(key => {
    const torrent = relevants[key]
    if (
      owned.has(ownedKey(torrent.title)) ||
      torrent.title.toLowerCase().includes('dubbed')
    ) {
      return
    }

    download(null, { link: torrent.link })
  })
}
