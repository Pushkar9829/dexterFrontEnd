import { useEffect, useRef, type RefObject } from 'react'

/**
 * 19.12.2026: side-menu scroll spy, same rules as Company settings / Security policy: the menu follows the section at
 * the top of the detail pane (wide screens) or page (narrow ones); at the bottom the last section wins; while a menu
 * click is scrolling, the spy waits so the highlight does not run through every section on the way.
 * Returns `jump(key)` to call from the menu click before scrolling.
 */
export function useScrollSpy(
  detailRef: RefObject<HTMLElement | null>,
  keys: readonly string[],
  idOf: (key: string) => string,
  onChange: (key: string) => void,
) {
  const jumping = useRef<string | null>(null)
  const latest = useRef({ keys, idOf, onChange })
  latest.current = { keys, idOf, onChange }
  useEffect(() => {
    let settle: ReturnType<typeof setTimeout> | undefined
    const onScroll = (e: Event) => {
      const el = detailRef.current
      const scroller = e.target instanceof HTMLElement ? e.target : document.scrollingElement
      if (!el || !scroller || !(scroller === el || scroller.contains(el))) return
      if (jumping.current) {
        clearTimeout(settle)
        settle = setTimeout(() => (jumping.current = null), 150)
        return
      }
      const { keys: all, idOf: id, onChange: set } = latest.current
      const top = Math.max(scroller.getBoundingClientRect().top, 0)
      const list = all.filter((k) => el.querySelector(`#${id(k)}`))
      let next = list[0] ?? all[0]
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) next = list[list.length - 1] ?? next
      else
        for (const k of list) {
          const node = el.querySelector(`#${id(k)}`)
          if (node && node.getBoundingClientRect().top - top <= 96) next = k
        }
      if (next) set(next)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      clearTimeout(settle)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [detailRef])
  return (key: string) => {
    jumping.current = key
  }
}
