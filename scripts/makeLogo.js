#!/usr/bin/env node
// Renders the bFlix mark and the invite email header to PNG, since the email
// cannot use SVG: Gmail and Outlook both strip it. The .svg files in
// src/statics stay the source of truth; this only rasterises them.
//
//   node scripts/makeLogo.js
//
// Requires rsvg-convert (brew install librsvg).
const { execFileSync } = require('child_process')
const path = require('path')

const statics = path.join(__dirname, '..', 'src', 'statics')

const render = (name, width, height) => {
  const out = path.join(statics, `${name}.png`)
  execFileSync('rsvg-convert', [path.join(statics, `${name}.svg`), '-w', width, '-h', height, '-o', out], {
    stdio: 'inherit',
  })
  console.log(`Wrote ${out}`)
}

render('bflix', '256', '256')
// 2x the 560x180 slot it fills in the email, so it stays sharp on retina.
render('invite-header', '1120', '360')
