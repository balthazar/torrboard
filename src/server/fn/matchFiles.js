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
    .replace(/[\s_.()[\]{}]+/g, '.')
    .replace(/^\.+|\.+$/g, '')

const basename = f => f.split('/').pop()

const titleKey = name => {
  const meta = ptn(name) || {}
  const key = normalize(
    (meta.title || '')
      .toLowerCase()
      .replace(/\s\s+/g, ' ')
      .replace(/ /g, '.')
      .replace('trilogy', '')
      .replace(/.s[0-9]+.*/, ''),
  )
  if (key.replace(/\./g, '').length < MIN_KEY_LENGTH) return null
  const series = meta.season != null || /[._ -]s[0-9]+/i.test(name)
  return { key, year: meta.year ? String(meta.year) : null, series }
}

// The title key alone is too loose ("The Gift" 2015 vs 2000, "Dark" vs
// "Dark Matter"), so what follows it must be the torrent's year for a film,
// or an episode/season marker for a series.
const matchesTitleKey = (base, tk) => {
  if (!tk || !startsWithSegment(base, tk.key)) return false
  const rest = base.slice(tk.key.length)
  if (tk.year) return rest.startsWith(`.${tk.year}`)
  if (tk.series) return rest === '' || /^[.-](s[0-9]|e[0-9]|[0-9])/.test(rest)
  return true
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
      if (startsWithSegment(base, t.norm) || matchesTitleKey(base, t.key)) {
        byTorrent[t.id].push(f)
        owned.add(f)
      }
    })
  })

  const orphans = files.filter(f => !isRar(f) && !owned.has(f))

  return { byTorrent, orphans }
}

// Display name and parsed meta for a library file. A file left inside a
// torrent's folder (torrent removed, data kept) is named after that folder,
// keeping the season/episode its own file name carries.
const describeOrphan = (path, dlDir) => {
  const parts = path.slice(dlDir.length + 1).split('/')
  const fileName = parts[parts.length - 1].replace(/\.[^.]+$/, '')
  if (parts.length > 1 && parts[0] !== '__extracted') {
    const folder = parts[0]
    const meta = { ...ptn(folder) }
    // ptn leaves a bare season marker in the title for season packs
    // ("Show S01"); split it out the way the title key does.
    const packMatch = (meta.title || '').match(/^(.*?)\s+S([0-9]+)\b/i)
    if (packMatch) {
      meta.title = packMatch[1]
      if (meta.season == null) meta.season = Number(packMatch[2])
    }
    const fileMeta = ptn(fileName) || {}
    if (fileMeta.season != null) meta.season = fileMeta.season
    if (fileMeta.episode != null) meta.episode = fileMeta.episode
    return { name: folder, meta }
  }
  return { name: fileName, meta: ptn(fileName) }
}

// Case- and separator-insensitive identity of a release, used to decide
// whether an RSS item is something already owned.
const metaKey = meta => `${normalize((meta && meta.title) || '')}-${meta && meta.season}-${meta && meta.episode}`
const ownedKey = name => metaKey(ptn(name.replace(/[\s_]+/g, '.').replace(/\.\.+/g, '.')))

module.exports = { matchFiles, libraryId, describeOrphan, metaKey, ownedKey }
