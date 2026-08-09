import { afterEach, describe, expect, it, vi } from 'vitest'
import { scrollPageToTop } from './motion'

describe('reduced motion scrolling', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('uses instant scrolling when reduced motion is requested', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }), scrollTo })
    scrollPageToTop()
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })
})
