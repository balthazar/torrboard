const crypto = require('crypto')
const ptn = require('parse-torrent-name')

// Title keys shorter than this (ignoring dots) are too generic to match on:
// an empty key used to make one torrent claim every file in the library.
const MIN_KEY_LENGTH = 4

const EXT_RE = /\.(mkv|mp4|avi|m4v|rar)$/i

const isRar = f => f.toLowerCase().endsWith('.rar')

const normalize = s =>
  s
    .toLowerCase()
    .replace(EXT_RE, '')
    .replace(/[\s_.]+/g, '.')
    .replace(/^\.+|\.+$/g, '')

const basename = f => f.split('/').pop()

const titleKey = name => {
  const title = (ptn(name) || {}).title || ''
  const key = normalize(
    title
      .toLowerCase()
      .replace(/\s\s+/g, ' ')
      .replace(/ /g, '.')
      .replace('trilogy', '')
      .replace(/.s[0-9]+.*/, ''),
  )
  return key.replace(/\./g, '').length >= MIN_KEY_LENGTH ? key : null
}

// `base` starts with `prefix` as a whole dotted segment run, so "monk" does
// not match "monkey" and "the.gift" does not match "exit.through.the.gift".
const startsWithSegment = (base, prefix) =>
  base === prefix || base.startsWith(`${prefix}.`) || base.startsWith(`${prefix}-`)

const libraryId = path => `file-${crypto.createHash('sha1').update(path).digest('hex')}`

const matchFiles = (torrents, files, dlDir) => {
  const byTorrent = {}
  const owned = new Set()
  const inOwnFolder = new Set()

  const prepared = torrents.map(t => ({
    id: t.id,
    folder: `${dlDir}/${t.name}`,
    norm: normalize(t.name),
    key: titleKey(t.name),
  }))

  prepared.forEach(t => {
    byTorrent[t.id] = []
  })

  // Rule 1: a torrent's own folder (or its single file) belongs to it alone.
  files.forEach(f => {
    prepared.forEach(t => {
      if (f === t.folder || f.startsWith(`${t.folder}/`)) {
        byTorrent[t.id].push(f)
        owned.add(f)
        inOwnFolder.add(f)
      }
    })
  })

  // Rules 2 and 3: files outside any torrent folder (extracted output) match
  // by release name, then by a title key that is specific enough.
  files.forEach(f => {
    if (inOwnFolder.has(f)) return
    const base = normalize(basename(f))
    prepared.forEach(t => {
      if (startsWithSegment(base, t.norm) || (t.key && startsWithSegment(base, t.key))) {
        byTorrent[t.id].push(f)
        owned.add(f)
      }
    })
  })

  const orphans = files.filter(f => !isRar(f) && !owned.has(f))

  return { byTorrent, orphans }
}

module.exports = { matchFiles, libraryId }
