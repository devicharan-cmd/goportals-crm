'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Spring's settings panels slide vertically when changing sections. */
export function ReferenceTabStage({ active, order, children, mode = 'settings' }: {
  active: string
  order: readonly string[]
  children: ReactNode
  mode?: 'settings' | 'company-view'
}) {
  const [displayed, setDisplayed] = useState(active)
  const stage = useRef<HTMLDivElement>(null)
  const committedContent = useRef(children)
  const switching = useRef(false)
  const previous = useRef(active)
  const initialized = useRef(false)
  const wasLoading = useRef(false)
  const cardAnimations = useRef<Animation[]>([])

  const animateCards = (initial: boolean) => {
    const element = stage.current
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    cardAnimations.current.forEach(animation => animation.cancel())
    const ease = 'linear(0, .3439 10%, .5904 20%, .7599 30%, .8704 40%, .9375 50%, .9744 60%, .9919 70%, .9984 80%, .9999 90%, 1)'
    const cards = Array.from(element.querySelectorAll<HTMLElement>('.content-card'))
      .filter(card => !card.closest('[aria-busy="true"], [role="dialog"]')
        && !card.parentElement?.closest('.content-card')
        && !card.querySelector('[data-spring-directory]'))
    cardAnimations.current = cards.map((card, index) => card.animate(
      initial
        ? [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'translateY(0)' }]
        : [{ transform: 'translateY(14px)' }, { transform: 'translateY(0)' }],
      { duration: 600, delay: index * (initial ? 70 : 50), easing: ease, fill: 'backwards' },
    ))
  }

  useLayoutEffect(() => {
    if (displayed === active) committedContent.current = children
  })

  useLayoutEffect(() => {
    const element = stage.current
    if (!element) return
    cardAnimations.current.forEach(animation => animation.cancel())
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animations: Animation[] = []
    if (displayed !== active) {
      switching.current = true
      if (reduced) {
        setDisplayed(active)
        return
      }
      const direction = order.indexOf(active) > order.indexOf(displayed) ? 1 : -1
      const exit = element.animate(
        [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: `translateY(${mode === 'company-view' ? 8 : -direction * 20}px)` }],
        { duration: 180, easing: 'cubic-bezier(.55,.055,.675,.19)', fill: 'forwards' },
      )
      animations.push(exit)
      exit.onfinish = () => setDisplayed(active)
    } else if (switching.current) {
      const direction = order.indexOf(active) > order.indexOf(previous.current) ? 1 : -1
      previous.current = active
      switching.current = false
      if (mode === 'company-view') {
        element.dataset.springViewChanged = ''
        if (!reduced && active === 'list') {
          animations.push(element.animate(
            [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }],
            { duration: 600, easing: 'linear(0, .3439 10%, .5904 20%, .7599 30%, .8704 40%, .9375 50%, .9744 60%, .9919 70%, .9984 80%, .9999 90%, 1)' },
          ))
        }
      } else
      if (!reduced) {
        const ease = 'linear(0, .3439 10%, .5904 20%, .7599 30%, .8704 40%, .9375 50%, .9744 60%, .9919 70%, .9984 80%, .9999 90%, 1)'
        animations.push(element.animate(
          [{ opacity: 0, transform: `translateY(${direction * 24}px)` }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 500, easing: ease },
        ))
        animateCards(false)
      }
    } else {
      previous.current = active
    }
    return () => animations.forEach(animation => {
      animation.onfinish = null
      animation.cancel()
    })
  }, [active, displayed, order, mode])

  useLayoutEffect(() => {
    if (mode === 'company-view' || displayed !== active || !stage.current) return
    const loading = !!stage.current.querySelector('[aria-busy="true"]')
    if (!initialized.current && !loading) {
      initialized.current = true
      animateCards(true)
    } else if (wasLoading.current && !loading) {
      animateCards(false)
    }
    wasLoading.current = loading
  }, [active, displayed, children, mode])

  useLayoutEffect(() => () => cardAnimations.current.forEach(animation => animation.cancel()), [])

  return <div ref={stage} data-spring-tab-stage className={mode === 'company-view' ? 'flex min-h-0 w-full min-w-0 flex-1 flex-col' : 'w-full min-w-0'}>
    {displayed === active ? children : committedContent.current}
  </div>
}
