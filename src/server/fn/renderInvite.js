// Fills the invite email template. Placeholders are replaced everywhere they
// appear, and every value is HTML-escaped since name comes from an admin
// form and ends up in someone's inbox.
const fs = require('fs')
const path = require('path')

const TEMPLATE = fs.readFileSync(path.join(__dirname, 'inviteEmail.html'), 'utf8')

const escapeHtml = s =>
  String(s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

const renderInvite = ({ name, url, headerUrl }) =>
  TEMPLATE.replaceAll('__NAME__', () => escapeHtml(name))
    .replaceAll('__URL__', () => escapeHtml(url))
    .replaceAll('__HEADER_URL__', () => escapeHtml(headerUrl))

module.exports = renderInvite
