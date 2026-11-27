// Guards against CSS that compiles to something other than what it says.
import { describe, expect, it } from 'vitest'

const sources = import.meta.glob('/src/**/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('scoped styles', () => {
  it('never select on the document direction through :global() or :dir() in a scoped style', () => {
    // A scoped `:global([dir=rtl]) .x { transform: scaleX(-1) }` compiled to a bare
    // `[dir=rtl]{transform:scaleX(-1)}` and mirrored every Hebrew screen after sign-in; `:dir(rtl)`
    // compiled the same way. A plain `[dir='ltr'] .x` compiles correctly. Otherwise flip from the
    // template (`isRtl`) or with the global `.dir-icon` class in style.css.
    const offenders = Object.entries(sources)
      .filter(([, src]) => [...src.matchAll(/<style[^>]*scoped[^>]*>([\s\S]*?)<\/style>/g)].some((m) => /:global\(\s*\[dir|:dir\(/.test(m[1]!)))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})
