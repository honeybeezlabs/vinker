<script setup lang="ts">
// The day as a road. Lessons are stops along it; blocks are road works; a "you are here"
// puck marks now and creeps down the road as the day goes by. The puck is not a car on purpose:
// the same road carries motorcycle, truck, bus and tractor lessons.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { t } from '@/i18n'
import { formatTime, minutesBetween, timeRange } from '@/lib/time'

export interface Stop {
  id: string
  startsAt: string
  endsAt: string
  title: string
  subtitle?: string
  kind?: 'lesson' | 'block'
  status?: 'scheduled' | 'cancelled' | 'no_show'
  tag?: string
  highlight?: boolean
}
const props = defineProps<{ stops: Stop[]; showNow?: boolean; dayStart?: Date; dayEnd?: Date }>()
const emit = defineEmits<{ select: [stop: Stop] }>()

const now = ref(new Date())
let timer: number | undefined
onMounted(() => { timer = window.setInterval(() => (now.value = new Date()), 30_000) })
onUnmounted(() => window.clearInterval(timer))

const sorted = computed(() => [...props.stops].sort((a, b) => a.startsAt.localeCompare(b.startsAt)))
const isPast = (s: Stop) => new Date(s.endsAt) < now.value
const isLive = (s: Stop) => new Date(s.startsAt) <= now.value && new Date(s.endsAt) > now.value
// Where "now" sits: after the last stop that already started.
const nowIndex = computed(() => {
  if (!props.showNow) return -1
  let i = 0
  for (const s of sorted.value) if (new Date(s.startsAt) <= now.value) i++
  return i
})
</script>

<template>
  <div class="relative ps-9">
    <!-- the road -->
    <div class="absolute bottom-2 top-2 w-3 rounded-full bg-asphalt" style="inset-inline-start: 0.75rem">
      <div class="lane-v absolute inset-x-0 top-0 bottom-0 mx-auto w-0.5" />
    </div>

    <template v-for="(s, i) in sorted" :key="s.id">
      <!-- now marker, between stops -->
      <div v-if="nowIndex === i" class="now relative my-1 flex items-center gap-2 py-1" :aria-label="t('calendar.now')">
        <svg class="absolute" style="inset-inline-start: -1.95rem" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <circle cx="11" cy="11" r="10" fill="#ffffff" />
          <circle cx="11" cy="11" r="6" fill="#ffd43b" stroke="#14201c" stroke-width="1.5" />
        </svg>
        <span class="h-0.5 flex-1 rounded-full bg-danger" />
        <span class="num text-[0.6875rem] font-bold text-danger">{{ formatTime(now) }}</span>
      </div>

      <button
        type="button"
        class="stop relative mb-2 block w-full text-start"
        :class="[s.kind === 'block' ? '' : 'card card-press', isPast(s) && 'is-past']"
        :disabled="s.kind === 'block'"
        @click="s.kind !== 'block' && emit('select', s)"
      >
        <!-- the stop marker on the road -->
        <span class="absolute top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center" style="inset-inline-start: -2.05rem">
          <span v-if="s.kind === 'block'" class="h-2.5 w-2.5 rotate-45 bg-amber" />
          <span v-else-if="s.status === 'cancelled' || s.status === 'no_show'" class="h-2.5 w-2.5 rounded-full border-2 border-line-2 bg-paper" />
          <span v-else class="h-3 w-3 rounded-full border-[3px] border-asphalt transition-colors" :class="isLive(s) ? 'bg-plate' : isPast(s) ? 'bg-line-2' : s.highlight ? 'bg-plate' : 'bg-white'" />
        </span>

        <div v-if="s.kind === 'block'" class="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm" style="background: repeating-linear-gradient(135deg, var(--color-paper-2) 0 6px, var(--color-paper) 6px 12px)">
          <span class="num font-bold text-ink-2">{{ timeRange(formatTime(s.startsAt), formatTime(s.endsAt)) }}</span>
          <span class="text-muted">{{ s.title }}</span>
        </div>
        <div v-else class="flex items-center gap-3 px-4 py-3">
          <div class="w-14 shrink-0">
            <div class="num text-lg font-bold leading-none" :class="s.highlight || isLive(s) ? 'text-brand' : isPast(s) ? 'text-muted' : ''">{{ formatTime(s.startsAt) }}</div>
            <div class="mt-1 text-[0.6875rem] font-semibold text-muted">{{ t('common.minutesShort', { n: minutesBetween(s.startsAt, s.endsAt) }) }}</div>
          </div>
          <div class="min-w-0 flex-1">
            <p class="clamp-2 font-semibold leading-snug" :class="s.status === 'cancelled' ? 'text-muted line-through decoration-1' : isPast(s) ? 'text-ink-2' : ''">{{ s.title }}</p>
            <p v-if="s.subtitle" class="clamp-2 mt-0.5 text-sm leading-snug text-muted">{{ s.subtitle }}</p>
          </div>
          <span v-if="s.status === 'cancelled'" class="tag tag-muted">{{ t('calendar.status.cancelled') }}</span>
          <span v-else-if="s.status === 'no_show'" class="tag tag-danger">{{ t('calendar.status.noShow') }}</span>
          <span v-else-if="isLive(s)" class="tag tag-plate">{{ t('calendar.now') }}</span>
          <span v-else-if="s.tag" class="tag tag-plate">{{ s.tag }}</span>
          <span v-else-if="isPast(s)" class="tag tag-brand">{{ t('calendar.status.done') }}</span>
          <slot name="end" :stop="s" />
        </div>
      </button>
    </template>

    <div v-if="nowIndex === sorted.length && sorted.length" class="relative flex items-center gap-2 py-1">
      <svg class="absolute" style="inset-inline-start: -1.95rem" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="10" fill="#ffffff" />
        <circle cx="11" cy="11" r="6" fill="#ffd43b" stroke="#14201c" stroke-width="1.5" />
      </svg>
      <span class="h-0.5 flex-1 rounded-full bg-danger" />
      <span class="num text-[0.6875rem] font-bold text-danger">{{ formatTime(now) }}</span>
    </div>
  </div>
</template>

<style scoped>
.lane-v { background: repeating-linear-gradient(180deg, #ffd43b 0 10px, transparent 10px 20px); opacity: 0.9; }
.stop { animation: fade-up var(--dur-slow) var(--ease-out-soft) both; }
.stop:nth-child(2) { animation-delay: 50ms; }
.stop:nth-child(3) { animation-delay: 100ms; }
.stop:nth-child(4) { animation-delay: 150ms; }
.stop:nth-child(n + 5) { animation-delay: 200ms; }
.now { animation: fade-up var(--dur-slow) var(--ease-out-soft) 200ms both; }
@media (prefers-reduced-motion: reduce) { .stop, .now { animation: none; } }
</style>
