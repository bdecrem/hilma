// Appearance (OLA-570): Light, Dark, Match this device (the default), or Ola blue (Dec 4: the
// colors of ola.cx), kept in this browser only. public/theme.js applies it before the first paint;
// this changes it afterwards.
export type Appearance = 'light' | 'dark' | 'device' | 'blue'
const KEY = 'ola.appearance'
export const LOOKS: [Appearance, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['device', 'Match this device'],
  ['blue', 'Ola blue'],
]
/** The browser's own bar takes the page's color. */
const BAR = { light: '#fafaf9', dark: '#111113', blue: '#25407a' }

export function appearance(): Appearance {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' || v === 'blue' ? v : 'device'
  } catch {
    return 'device'
  }
}

export function applyAppearance(choice: Appearance = appearance()): void {
  const mode = choice === 'device' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : choice
  document.documentElement.setAttribute('data-theme', mode)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[mode])
}

export function setAppearance(choice: Appearance): void {
  try {
    if (choice === 'device') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {}
  applyAppearance(choice)
}
