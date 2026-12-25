const { test } = require('node:test')
const assert = require('node:assert')

const renderInvite = require('./renderInvite')

const render = (over = {}) =>
  renderInvite({ name: 'Alex', url: 'https://x.test/invite/abc', headerUrl: 'https://x.test/brand/h.png', ...over })

test('fills every placeholder', () => {
  const html = render()
  assert.doesNotMatch(html, /__[A-Z_]+__/)
  assert.match(html, /You're in, Alex\./)
  assert.match(html, /club of bFlix \(also known by some as Natflix\)/)
  assert.match(html, /src="https:\/\/x\.test\/brand\/h\.png"/)
})

test('uses the invite link for the button only', () => {
  const html = render()
  assert.strictEqual(html.split('https://x.test/invite/abc').length - 1, 1)
  assert.doesNotMatch(html, /Button not working/)
})

test('escapes user-provided values', () => {
  const html = render({ name: '<script>alert(1)</script>' })
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /&lt;script&gt;/)
})

test('keeps $ sequences in values literal', () => {
  assert.match(render({ name: "$& $' $1" }), /\$&amp; \$&#39; \$1/)
})

test('has no external images other than the header, and no crude fine print', () => {
  const html = render()
  const imgs = html.match(/<img\b[^>]*>/g)
  assert.strictEqual(imgs.length, 1)
  assert.doesNotMatch(html, /fonts\.googleapis|gracenote|fukboi|fukgurl/i)
})
