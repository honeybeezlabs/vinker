// Counts a number up on first paint. Reduced motion lands on the value at once.
import { onMounted, ref, watch, type Ref } from 'vue'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function useCountUp(target: Ref<number> | (() => number), ms = 900) {
  const get = typeof target === 'function' ? target : () => target.value
  const shown = ref(0)
  let frame = 0

  function run(from: number, to: number) {
    cancelAnimationFrame(frame)
    if (reduced() || from === to) { shown.value = to; return }
    const start = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms)
      const eased = 1 - Math.pow(1 - p, 3)
      shown.value = Math.round(from + (to - from) * eased)
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }

  onMounted(() => run(0, get()))
  watch(get, (to, from) => run(from ?? 0, to))
  return shown
}
