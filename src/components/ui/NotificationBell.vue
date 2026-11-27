<script setup lang="ts">
// The bell in a screen header. Shows the unread count and rings once when a new one lands.
import { onMounted, onUnmounted, ref } from 'vue'
import { Bell } from '@lucide/vue'
import { onNotifications, unreadCount } from '@/lib/api'
import { useAsync, invalidate } from '@/composables/useAsync'
import { t } from '@/i18n'

defineProps<{ to: string; tone?: 'ink' | 'light' }>()
const count = useAsync(() => 'notifications:unread', unreadCount)
const ringing = ref(false)

let unsub: (() => void) | null = null
onMounted(() => {
  unsub = onNotifications(() => {
    invalidate('notifications:')
    ringing.value = true
    window.setTimeout(() => (ringing.value = false), 900)
  })
})
onUnmounted(() => unsub?.())
</script>

<template>
  <RouterLink :to="to" class="relative grid h-11 w-11 place-items-center rounded-full transition-colors" :class="tone === 'light' ? 'text-white hover:bg-white/10' : 'text-ink-2 hover:bg-paper-2'" :aria-label="count.data.value ? t('notifications.bellUnread', { count: count.data.value }) : t('notifications.title')">
    <Bell :size="22" :class="{ ring: ringing }" />
    <span v-if="count.data.value" class="num pop absolute end-1 top-1 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-danger px-1 text-[0.625rem] font-bold leading-none text-white">{{ count.data.value > 9 ? '9+' : count.data.value }}</span>
  </RouterLink>
</template>

<style scoped>
.ring { animation: ring 0.9s var(--ease-out-soft); transform-origin: 50% 10%; }
@keyframes ring { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(-18deg); } 30% { transform: rotate(14deg); } 45% { transform: rotate(-10deg); } 60% { transform: rotate(6deg); } 75% { transform: rotate(-3deg); } }
@media (prefers-reduced-motion: reduce) { .ring { animation: none; } }
</style>
