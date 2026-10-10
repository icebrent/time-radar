import { useEffect, useState } from 'react'
import { prefersReducedMotion } from '../utils/motion'

// Match --motion-overlay; reduced motion removes both the animation and its wait.
export function useOverlayPresence(open: boolean) {
  const [retained, setRetained] = useState(open)
  useEffect(() => {
    if (open) { setRetained(true); return }
    if (prefersReducedMotion()) { setRetained(false); return }
    const timer = window.setTimeout(() => setRetained(false), 220)
    return () => window.clearTimeout(timer)
  }, [open])
  return { present: open || retained, exiting: !open }
}
