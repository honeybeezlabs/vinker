// Stale-while-revalidate for screen data. A screen shows what it showed last time
// the instant it mounts, then refreshes behind. First visit shows the skeleton once.
import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

const cache = new Map<string, unknown>()
const listeners = new Map<string, Set<() => void>>()

/** Drop cached entries under a prefix and make every live screen on them reload. */
export function invalidate(prefix: string) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key)
  for (const [key, fns] of listeners) if (key.startsWith(prefix)) fns.forEach((fn) => fn())
}

export function useAsync<T>(key: () => string, fetcher: () => Promise<T>) {
  const data = ref(cache.get(key()) as T | undefined) as Ref<T | undefined>
  const error = ref<unknown>(null)
  const loading = ref(data.value === undefined)
  const refreshing = ref(false)
  let active = true
  let seq = 0
  let currentKey = key()

  async function load() {
    const k = key()
    if (cache.has(k)) data.value = cache.get(k) as T
    loading.value = data.value === undefined
    refreshing.value = !loading.value
    const my = ++seq
    try {
      const value = await fetcher()
      if (!active || my !== seq) return
      cache.set(k, value)
      data.value = value
      error.value = null
    } catch (e) {
      if (my === seq) error.value = e
    } finally {
      if (my === seq) { loading.value = false; refreshing.value = false }
    }
  }

  function listen(k: string) {
    if (!listeners.has(k)) listeners.set(k, new Set())
    listeners.get(k)!.add(load)
  }
  const unlisten = (k: string) => listeners.get(k)?.delete(load)

  listen(currentKey)
  onMounted(load)
  onUnmounted(() => { active = false; unlisten(currentKey) })

  // The key changed (a new day was picked): swap subscriptions and reload.
  watch(key, (k) => {
    if (k === currentKey) return
    unlisten(currentKey)
    currentKey = k
    listen(k)
    if (!cache.has(k)) data.value = undefined
    void load()
  })

  const ready = computed(() => data.value !== undefined)
  return { data, error, loading, refreshing, ready, reload: load }
}
