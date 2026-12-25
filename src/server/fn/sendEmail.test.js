const { test } = require('node:test')
const assert = require('node:assert')

const sendEmail = require('./sendEmail')

const fakeFetch = (status, body, calls) => async (url, opts) => {
  calls.push({ url, opts })
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

test('posts to Resend and returns the email id', async () => {
  const calls = []
  const id = await sendEmail(
    { to: 'a@b.c', subject: 'Hi', html: '<p>x</p>' },
    { fetchImpl: fakeFetch(200, { id: 'abc' }, calls), apiKey: 'k' },
  )
  assert.strictEqual(id, 'abc')
  assert.strictEqual(calls[0].url, 'https://api.resend.com/emails')
  assert.strictEqual(calls[0].opts.headers.Authorization, 'Bearer k')
  const payload = JSON.parse(calls[0].opts.body)
  assert.deepStrictEqual(payload.to, ['a@b.c'])
  assert.strictEqual(payload.subject, 'Hi')
  assert.match(payload.from, /^bFlix <.+@.+>$/)
})

test('throws with Resend error message on failure', async () => {
  await assert.rejects(
    sendEmail(
      { to: 'a@b.c', subject: 'Hi', html: 'x' },
      { fetchImpl: fakeFetch(403, { message: 'domain not verified' }, []), apiKey: 'k' },
    ),
    /Resend 403: domain not verified/,
  )
})

test('throws when no api key is configured', async () => {
  await assert.rejects(sendEmail({ to: 'a@b.c', subject: 'Hi', html: 'x' }, { apiKey: '' }), /RESEND_API_KEY/)
})
