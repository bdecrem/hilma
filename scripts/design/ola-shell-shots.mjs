import { chromium } from 'playwright'
const [dir, base = 'http://127.0.0.1:4620/'] = process.argv.slice(2)
const b = await chromium.launch()
const errs = []
const shot = async (name, { w = 1440, h = 900, url = '', signedOut = false, theme, pre, wait = 1800 } = {}) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 })
  if (theme) await ctx.addInitScript((t) => localStorage.setItem('ola.appearance', t), theme)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(name + ': ' + e.message))
  if (signedOut) await p.route('**/api/me', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"signed_out"}' }))
  await p.goto(base + url); await p.waitForTimeout(wait)
  if (pre) await pre(p)
  await p.screenshot({ path: `${dir}/${name}.png` })
  await ctx.close()
}
const only = process.env.ONLY?.split(',')
const all = {
  'signin': { signedOut: true },
  'signin-dark': { signedOut: true, theme: 'dark' },
  'signin-blue': { signedOut: true, theme: 'blue' },
  'signin-phone': { signedOut: true, w: 390, h: 844 },
  'projects': { url: '#/projects' },
  'project': { url: '?w=dev#/' },
  'project-blue': { url: '?w=dev#/', theme: 'blue' },
  'project-blue-settings': { url: '?w=dev#/settings', theme: 'blue' },
  'project-phone': { url: '?w=dev#/', w: 390, h: 844 },
  'project-phone-blue': { url: '?w=dev#/', w: 390, h: 844, theme: 'blue' },
  'project-mid': { url: '?w=dev#/', w: 1000, h: 800 },
  'account': { url: '?w=dev#/account' },
  'account-phone': { url: '?w=dev#/account', w: 390, h: 844 },
  'admin': { url: '#/admin' },
}
for (const [n, o] of Object.entries(all)) if (!only || only.includes(n)) await shot(n, o)
console.log('errors', errs)
await b.close()
