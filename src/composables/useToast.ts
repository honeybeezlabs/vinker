import { ref } from 'vue'

export interface Toast { id: number; text: string; kind: 'success' | 'error' | 'info' }
const toasts = ref<Toast[]>([])
let seq = 0

export function useToast() {
  function show(text: string, kind: Toast['kind'] = 'info', ms = 3200) {
    const id = ++seq
    toasts.value.push({ id, text, kind })
    setTimeout(() => dismiss(id), ms)
  }
  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }
  return {
    toasts,
    dismiss,
    success: (t: string) => show(t, 'success'),
    error: (t: string) => show(t, 'error', 4500),
    info: (t: string) => show(t, 'info'),
  }
}
