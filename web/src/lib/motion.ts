// Small motion helpers shared by the UI primitives.

export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)"

export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Where the last click or key press happened, so a dialog can grow out of the control that opened it.
let origin: DOMRect | null = null
let originAt = 0

function remember(el: Element | null) {
  const control = el?.closest?.('button, a, [role="menuitem"], [role="button"]')
  origin = control ? control.getBoundingClientRect() : null
  originAt = performance.now()
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => remember(e.target as Element | null), true)
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" || e.key === " ") remember(document.activeElement)
    },
    true,
  )
}

/** The control that was activated in the last moment, if any (a dialog may open after a short request). */
export const recentOrigin = () => (origin && performance.now() - originAt < 2000 ? origin : null)
