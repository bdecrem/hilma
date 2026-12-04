// "Ask another model" under a finished Ola reply (Bart, Dec 4: "use the ask instead button for this - make
// sure it just has all 3 options in a pulldown style ui - for all users"). One small button opens a menu
// with the second model on this machine, the hosted model and Claude, always all three, in that order.
// One that cannot be used here is shown disabled with a short reason on its row. Picking one runs the same
// request again on it. A menu button as the ARIA pattern has it: Enter, Space or Down opens it on the
// first usable row, Up on the last; arrows, Home and End move; Escape and Tab close it; focus returns to
// the button.
import { createSignal, For, onCleanup } from 'solid-js'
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

export function AskMenu(props: { options: AskOption[]; onAsk: (t: AskTarget) => void }) {
  const id = `ask-menu-${++menus}`
  const [open, setOpen] = createSignal(false)
  let button: HTMLButtonElement | undefined
  let list: HTMLUListElement | undefined
  const items = () => [...(list?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
  const usable = () => items().filter((b) => b.getAttribute('aria-disabled') !== 'true')
  const focusAt = (i: number) => {
    const all = items()
    if (all.length) all[(i + all.length) % all.length].focus()
  }
  const show = (where: 'first' | 'last') => {
    setOpen(true)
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
    else if (e.key === 'Escape') (e.preventDefault(), close(true))
    else if (e.key === 'Tab') close(false)
  }
  const pick = (o: AskOption) => {
    if (o.why) return
    close(true)
    props.onAsk(o.target)
  }

  return (
    <div class="ask-menu">
      <button
        ref={button}
        type="button"
        class="ask-menu-button"
        aria-haspopup="menu"
        aria-expanded={open()}
        aria-controls={id}
        onClick={() => (open() ? close(false) : show('first'))}
        onKeyDown={onButtonKey}
      >
        Ask another model
        <span class="ask-menu-chev" aria-hidden="true" />
      </button>
      <ul ref={list} id={id} class="ask-menu-list" role="menu" aria-label="Ask another model" hidden={!open()} onKeyDown={onMenuKey}>
        <For each={props.options}>
          {(o) => (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                tabindex="-1"
                class="ask-menu-item"
                aria-disabled={o.why ? 'true' : undefined}
                title={o.why ? o.hint ?? o.why : undefined}
                onClick={() => pick(o)}
              >
                <span class="ask-menu-name">
                  {o.label}
                  {o.where ? <span class="ask-menu-where"> · {o.where}</span> : null}
                </span>
                {o.why ? <span class="ask-menu-why">{o.why}</span> : null}
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}
