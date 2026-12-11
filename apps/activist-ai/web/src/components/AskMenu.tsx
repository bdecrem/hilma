// "Ask another model" under a finished Ola reply (Bart, Dec 4: "use the ask instead button for this - make
// sure it just has all 3 options in a pulldown style ui - for all users"). One small button opens a menu
// with the second model on this machine, the hosted model and Claude, always all three, in that order.
// One that cannot be used here is shown disabled with a short reason on its row. Picking one runs the same
// request again on it. A menu button as the ARIA pattern has it: Enter, Space or Down opens it on the
// first usable row, Up on the last; arrows, Home and End move; Escape and Tab close it; focus returns to
// the button.
import { createSignal, For, onCleanup } from 'solid-js'
import type { JSX } from 'solid-js'
import type { AskTarget } from '../lib/types.ts'

export interface AskOption {
  target: AskTarget
  /** "Qwen4", "Inkling 2 Small", "Claude". */
  label: string
  /** "on Ola’s computer", "hosted", or empty. */
  where: string
  /** Why it cannot be used here ("off for this project"), or null. */
  why: string | null
  /** A longer sentence for the disabled row's description (who can turn it on). */
  hint?: string
}

let menus = 0

/** A row of a MenuButton: its words, optionally where it runs or why it cannot be used, or a "/word" on the right; or a divider. */
export type MenuRow =
  | { label: string; where?: string; why?: string | null; hint?: string; word?: string; act: () => void }
  | 'divider'

/**
 * A button that opens a menu, the ARIA menu-button pattern: Enter, Space or Down opens it on the
 * first usable row, Up on the last; arrows, Home and End move; Escape and Tab close it; focus returns
 * to the button. It opens above the button when it fits there, else below, and is never taller than
 * the room it has in the drawer (or the window).
 */
export function MenuButton(props: { name: string; rows: MenuRow[]; button: JSX.Element; buttonLabel?: string; buttonClass?: string; class?: string }) {
  const id = `ask-menu-${++menus}`
  const [open, setOpen] = createSignal(false)
  const [place, setPlace] = createSignal<{ down: boolean; max: number } | null>(null)
  let button: HTMLButtonElement | undefined
  let list: HTMLUListElement | undefined
  const items = () => [...(list?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
  const usable = () => items().filter((b) => b.getAttribute('aria-disabled') !== 'true')
  const focusAt = (i: number) => {
    const all = items()
    if (all.length) all[(i + all.length) % all.length].focus()
  }
  /** Above when the whole menu fits there, else on the side with more room, capped to that room. */
  const measure = () => {
    if (!button || !list) return
    const room = button.closest('.drawer')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight }
    const b = button.getBoundingClientRect()
    const gap = 8
    const above = b.top - Math.max(room.top, 0) - gap
    const below = Math.min(room.bottom, window.innerHeight) - b.bottom - gap
    const need = list.scrollHeight + 2
    const down = need > above && below > above
    setPlace({ down, max: Math.floor(down ? below : above) })
  }
  const show = (where: 'first' | 'last') => {
    setPlace(null)
    setOpen(true)
    measure()
    queueMicrotask(() => {
      const u = usable()
      const target = (where === 'first' ? u[0] : u[u.length - 1]) ?? items()[0]
      target?.focus()
    })
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) button?.focus()
  }
  const onDocDown = (e: PointerEvent) => {
    if (open() && !button?.contains(e.target as Node) && !list?.contains(e.target as Node)) close(false)
  }
  document.addEventListener('pointerdown', onDocDown)
  onCleanup(() => document.removeEventListener('pointerdown', onDocDown))

  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), show('first'))
    else if (e.key === 'ArrowUp') (e.preventDefault(), show('last'))
  }
  const onMenuKey = (e: KeyboardEvent) => {
    const all = items()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') (e.preventDefault(), focusAt(at + 1))
    else if (e.key === 'ArrowUp') (e.preventDefault(), focusAt(at - 1))
    else if (e.key === 'Home') (e.preventDefault(), focusAt(0))
    else if (e.key === 'End') (e.preventDefault(), focusAt(all.length - 1))
    // Escape closes the menu only, not the drawer around it.
    else if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), close(true))
    else if (e.key === 'Tab') close(false)
  }
  const pick = (r: Exclude<MenuRow, 'divider'>) => {
    if (r.why) return
    close(true)
    r.act()
  }

  return (
    <div class={`ask-menu ${props.class ?? ''}`}>
      <button
        ref={button}
        type="button"
        class={props.buttonClass ?? 'ask-menu-button'}
        aria-label={props.buttonLabel}
        aria-haspopup="menu"
        aria-expanded={open()}
        aria-controls={id}
        onClick={() => (open() ? close(false) : show('first'))}
        onKeyDown={onButtonKey}
      >
        {props.button}
      </button>
      <ul
        ref={list}
        id={id}
        class="ask-menu-list"
        classList={{ down: !!place()?.down }}
        style={place() ? { 'max-height': `${place()!.max}px` } : undefined}
        role="menu"
        aria-label={props.name}
        hidden={!open()}
        onKeyDown={onMenuKey}
      >
        <For each={props.rows}>
          {(r) =>
            r === 'divider' ? (
              <li role="separator" class="ask-menu-divider" />
            ) : (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabindex="-1"
                  class="ask-menu-item"
                  classList={{ 'has-word': !!r.word }}
                  aria-disabled={r.why ? 'true' : undefined}
                  title={r.why ? r.hint ?? r.why : undefined}
                  onClick={() => pick(r)}
                >
                  <span class="ask-menu-name">
                    {r.label}
                    {r.where ? <span class="ask-menu-where"> · {r.where}</span> : null}
                  </span>
                  {r.why ? <span class="ask-menu-why">{r.why}</span> : null}
                  {r.word ? <span class="ask-menu-word">/{r.word}</span> : null}
                </button>
              </li>
            )
          }
        </For>
      </ul>
    </div>
  )
}

/** "Ask another model" under a finished reply. */
export function AskMenu(props: { options: AskOption[]; onAsk: (t: AskTarget) => void }) {
  return (
    <MenuButton
      name="Ask another model"
      rows={props.options.map((o) => ({ label: o.label, where: o.where, why: o.why, hint: o.hint, act: () => props.onAsk(o.target) }))}
      button={
        <>
          Ask another model
          <span class="ask-menu-chev" aria-hidden="true" />
        </>
      }
    />
  )
}
