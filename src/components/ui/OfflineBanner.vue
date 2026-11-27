<script setup lang="ts">
import { WifiOff } from '@lucide/vue'
import { useOnline } from '@/composables/useOnline'
import { t } from '@/i18n'
const { online } = useOnline()
</script>

<template>
  <Transition name="slide">
    <div v-if="!online" class="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm font-semibold text-white" style="padding-top: max(0.5rem, env(safe-area-inset-top))" role="status">
      <WifiOff :size="16" class="shrink-0" />
      <span class="text-center">{{ t('notifications.offline') }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.slide-enter-active, .slide-leave-active { transition: transform 240ms var(--ease-out-soft), opacity 240ms; }
.slide-enter-from, .slide-leave-to { transform: translateY(-100%); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .slide-enter-active, .slide-leave-active { transition: opacity 120ms; } .slide-enter-from, .slide-leave-to { transform: none; } }
</style>
