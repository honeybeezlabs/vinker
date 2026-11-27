import { onMounted, onUnmounted, ref } from 'vue'

const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
let bound = false

export function useOnline() {
  const on = () => (online.value = true)
  const off = () => (online.value = false)
  onMounted(() => {
    if (bound) return
    bound = true
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
  })
  onUnmounted(() => {
    // Listeners stay for the app lifetime; the flag keeps them single.
  })
  return { online }
}
