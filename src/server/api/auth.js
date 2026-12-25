const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const randomstring = require('randomstring')
const cache = require('memory-cache')

const User = require('../models/User')
const sendEmail = require('../fn/sendEmail')
const renderInvite = require('../fn/renderInvite')

const { BASE_URL, INVITE_HEADER_URL } = require('../../config')

const createUser = async (parent, { name, email, expires }) => {
  const inviteCode = randomstring.generate()

  await User.create({
    name,
    email,
    inviteCode,
    expires: new Date(expires),
  })

  const url = `${BASE_URL}/invite/${inviteCode}`

  const html = renderInvite({ name, url, headerUrl: INVITE_HEADER_URL })

  try {
    await sendEmail({ to: email, subject: '[bFlix] Welcome!', html })
  } catch (err) {
    // The user already exists at this point, so surface the invite link to the
    // admin rather than failing silently; they can share it manually.
    console.error('[createUser] invite email failed', err)
    throw new Error(`User created, but the invite email failed (${err.message}). Invite link: ${url}`)
  }

  return true
}

const makeToken = payload => {
  const { _id, name, email, expires } = payload
  return jwt.sign({ _id, name, email, expires }, process.env.JWT_SECRET)
}

const login = async (parent, { name, password }) => {
  if (password === process.env.MASTER_PWD) {
    return makeToken({ name: 'master' })
  }

  const user = await User.findOne({ name }).lean()
  if (!user) {
    throw new Error('Invalid user.')
  }

  const match = await bcrypt.compare(password, user.password)
  if (!match) {
    throw new Error('Invalid password.')
  }

  return makeToken(user)
}

const setPassword = async (parent, { inviteCode, password }) => {
  if (!password || !inviteCode) {
    throw new Error('Invalid invite code or password.')
  }

  if (password.trim().length < 5) {
    throw new Error('Password needs at least 5 chars.')
  }

  const user = await User.findOne({ inviteCode }).lean()
  if (!user || user.password) {
    throw new Error('Invalid user.')
  }

  const hashed = await bcrypt.hash(password, 10)

  await User.updateOne(
    { _id: user._id },
    {
      password: hashed,
      inviteCode: null,
    },
  )

  return makeToken(user)
}

const getUsers = async name => {
  const cached = cache.get('users')

  if (cached && cached[name]) {
    return cached
  }

  const users = await User.find()

  const reduced = users.reduce((acc, user) => ((acc[user.name] = user), acc), {
    [name]: {},
  })

  cache.put('users', reduced, 1e3 * 60 * 5)

  return reduced
}

const bumpSeen = async name => {
  if (!name) return
  const key = `seen:${name}`
  if (cache.get(key)) return
  cache.put(key, 1, 60e3)
  try {
    await User.updateOne({ name }, { $set: { lastSeenAt: new Date() } })
  } catch (err) {
    // best-effort, ignore
  }
}

const context = async ({ req }) => {
  try {
    const token = req.headers.authorization || ''
    const payload = jwt.verify(token.split(' ')[1], process.env.JWT_SECRET)

    const { name } = payload
    const users = await getUsers(name)
    const user = users[name]

    if (!user.name) {
      throw new Error('Unknown or expired user.')
    }

    bumpSeen(name).catch(() => {})

    return { user }
  } catch (e) {
    return {}
  }
}

module.exports = {
  createUser,
  login,
  setPassword,
  context,
}
