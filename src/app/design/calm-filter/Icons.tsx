// One icon set: 24 grid, 1.75 stroke, round joins, no fill. X's own action
// icons are redrawn in the same hand so the mock stays one family.
type P = { size?: number }
const svg = (size: number, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

export const Reply = ({ size = 18 }: P) => svg(size, <path d="M4 11.5a7.5 7 0 0 1 7.5-7h1a7.5 7 0 0 1 0 14H10l-4.5 3v-4.2A7 7 0 0 1 4 11.5z" />)
export const Repost = ({ size = 18 }: P) => svg(size, <><path d="M7 4 4 7l3 3" /><path d="M4 7h11a4 4 0 0 1 4 4v1" /><path d="m17 20 3-3-3-3" /><path d="M20 17H9a4 4 0 0 1-4-4v-1" /></>)
export const Like = ({ size = 18 }: P) => svg(size, <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />)
export const Views = ({ size = 18 }: P) => svg(size, <><path d="M5 20v-6" /><path d="M10 20V8" /><path d="M15 20v-9" /><path d="M20 20V4" /></>)
export const Bookmark = ({ size = 18 }: P) => svg(size, <path d="M6 4h12v17l-6-4.5L6 21z" />)
export const Share = ({ size = 18 }: P) => svg(size, <><path d="M12 15V4" /><path d="m7.5 8.5 4.5-4.5 4.5 4.5" /><path d="M5 14v5h14v-5" /></>)

export const Clock = ({ size = 16 }: P) => svg(size, <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>)
export const Cross = ({ size = 16 }: P) => svg(size, <><circle cx="12" cy="12" r="8.5" /><path d="m9 9 6 6M15 9l-6 6" /></>)
export const Info = ({ size = 16 }: P) => svg(size, <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5" /><path d="M12 8h.01" /></>)
export const EyeOff = ({ size = 16 }: P) => svg(size, <><path d="M3 3l18 18" /><path d="M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 8.5 4.5 9.5 6a15 15 0 0 1-2.9 3.4M6.3 7.6C4.4 8.9 3.1 10.7 2.5 12c1 1.5 4.5 6 9.5 6a9 9 0 0 0 4-.9" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>)
export const Eye = ({ size = 16 }: P) => svg(size, <><path d="M2.5 12c1-1.5 4.5-6 9.5-6s8.5 4.5 9.5 6c-1 1.5-4.5 6-9.5 6s-8.5-4.5-9.5-6z" /><circle cx="12" cy="12" r="3" /></>)
export const UserCheck = ({ size = 16 }: P) => svg(size, <><circle cx="9.5" cy="8" r="3.5" /><path d="M3 20a6.5 6.5 0 0 1 13 0" /><path d="m16 11 2 2 4-4" /></>)
export const Mute = ({ size = 16 }: P) => svg(size, <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>)
export const Chevron = ({ size = 16 }: P) => svg(size, <path d="m9 6 6 6-6 6" />)
export const ChevronUp = ({ size = 16 }: P) => svg(size, <path d="m6 15 6-6 6 6" />)
export const X = ({ size = 14 }: P) => svg(size, <path d="m7 7 10 10M17 7 7 17" />)
export const Plus = ({ size = 14 }: P) => svg(size, <path d="M12 5v14M5 12h14" />)
export const External = ({ size = 14 }: P) => svg(size, <><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v5H5V6h5" /></>)
export const More = ({ size = 18 }: P) => svg(size, <><circle cx="5.5" cy="12" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="18.5" cy="12" r=".6" /></>)

// The extension's own mark: a level line in a circle. Used only in the browser toolbar.
export const Mark = ({ size = 18 }: P) => svg(size, <><circle cx="12" cy="12" r="8.5" /><path d="M7.5 12h9" /></>)
