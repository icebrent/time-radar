import { useEffect, useState } from 'react'

export function useVisualViewport(active: boolean) {
  const measure = () => ({ top: window.visualViewport?.offsetTop ?? 0, height: window.visualViewport?.height ?? window.innerHeight })
  const [viewport, setViewport] = useState(measure)
  useEffect(() => {
    if (!active) return
    const update = () => setViewport(measure())
    update()
    const visual = window.visualViewport
    visual?.addEventListener('resize', update)
    visual?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      visual?.removeEventListener('resize', update)
      visual?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [active])
  return viewport
}
