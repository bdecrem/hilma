// Your account, Appearance (OLA-570): Light, Dark, or Match this device (the default), kept in this
// browser only. public/theme.js applies it before the first paint; this changes it afterwards.
export type Appearance = 'light' | 'dark' | 'device'
const KEY = 'ola.appearance'

export function appearance(): Appearance {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'device'
  } catch {
    return 'device'
  }
}

export function applyAppearance(choice: Appearance = appearance()): void {
  const mode = choice === 'device' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : choice
  document.documentElement.setAttribute('data-theme', mode)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#1e1e1e' : '#fbfaf8')
}

export function setAppearance(choice: Appearance): void {
  try {
    if (choice === 'device') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {}
  applyAppearance(choice)
}
