// Sends a transactional email through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).
// Uses Node's built-in fetch so no SDK dependency is needed. Throws on any
// non-2xx response so callers can't silently lose emails.
const { SYSTEM_EMAIL } = require('../../config')

const RESEND_URL = 'https://api.resend.com/emails'

const sendEmail = async ({ to, subject, html }, { fetchImpl = fetch, apiKey = process.env.RESEND_API_KEY } = {}) => {
  if (!apiKey) throw new Error('RESEND_API_KEY is not set')

  const res = await fetchImpl(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `bFlix <${SYSTEM_EMAIL}>`,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
    }),
  })

  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(`Resend ${res.status}: ${body.message || body.name || 'unknown error'}`)
  }
  return body.id
}

module.exports = sendEmail
