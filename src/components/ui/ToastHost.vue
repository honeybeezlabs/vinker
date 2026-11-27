<script setup lang="ts">
import { CheckCircle2, AlertCircle, Info } from '@lucide/vue'
import { useToast } from '@/composables/useToast'
const { toasts, dismiss } = useToast()
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4" style="bottom: calc(5.25rem + env(safe-area-inset-bottom))" aria-live="polite">
    <TransitionGroup name="toast">
      <button
        v-for="t in toasts" :key="t.id" type="button"
        class="pointer-events-auto flex max-w-sm items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-card"
        :class="t.kind === 'success' ? 'bg-ink text-white' : t.kind === 'error' ? 'bg-danger text-white' : 'bg-ink text-white'"
        @click="dismiss(t.id)"
      >
        <CheckCircle2 v-if="t.kind === 'success'" :size="18" />
        <AlertCircle v-else-if="t.kind === 'error'" :size="18" />
        <Info v-else :size="18" />
        <span class="text-start">{{ t.text }}</span>
      </button>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active, .toast-leave-active { transition: transform 260ms var(--ease-out-soft), opacity 260ms; }
.toast-enter-from, .toast-leave-to { transform: translateY(12px) scale(0.96); opacity: 0; }
</style>
