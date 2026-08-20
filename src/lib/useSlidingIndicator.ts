import { type RefObject, useLayoutEffect, useRef, useState } from 'react'

interface IndicatorStyle {
  left: number
  top: number
  width: number
  height: number
  ready: boolean
}

const INITIAL: IndicatorStyle = { left: 0, top: 0, width: 0, height: 0, ready: false }

const SLIDE_CURVE = 'cubic-bezier(0.25, 1, 0.5, 1)'

export const SLIDE_TRANSITION = [
  `left 450ms ${SLIDE_CURVE}`,
  `top 450ms ${SLIDE_CURVE}`,
  `width 450ms ${SLIDE_CURVE}`,
  `height 450ms ${SLIDE_CURVE}`,
].join(', ')

export function useSlidingIndicator(
  containerRef: RefObject<HTMLElement | null>,
  deps: unknown[],
): IndicatorStyle {
  const [style, setStyle] = useState(INITIAL)
  const mounted = useRef(false)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const el = container.querySelector<HTMLElement>('[data-active]')
    if (!el) return
    setStyle({
      left: el.offsetLeft,
      top: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
      ready: mounted.current,
    })
    mounted.current = true
  }, deps)

  return style
}
