<script setup lang="ts">
// Time chips for one day, grouped by part of day. Each group reveals in a short cascade.
import { computed } from 'vue'
import { formatInTimeZone } from 'date-fns-tz'
import { t } from '@/i18n'
import { formatTime, TZ } from '@/lib/time'
import { haptics } from '@/composables/useHaptics'

const props = defineProps<{ slots: Array<{ starts_at: string; ends_at: string }>; loading?: boolean }>()
const model = defineModel<string | null>({ default: null })

const groups = computed(() => {
  const g: Record<'morning' | 'noon' | 'afternoon' | 'evening', typeof props.slots> = { morning: [], noon: [], afternoon: [], evening: [] }
  for (const s of props.slots) {
    const h = Number(formatInTimeZone(new Date(s.starts_at), TZ, 'H'))
    g[h < 12 ? 'morning' : h < 15 ? 'noon' : h < 18 ? 'afternoon' : 'evening'].push(s)
  }
  return Object.entries(g).filter(([, v]) => v.length)
})

function pick(iso: string) {
  haptics.tap()
  model.value = model.value === iso ? null : iso
}
</script>

<template>
  <div v-if="loading" class="grid gap-5" aria-busy="true">
    <div v-for="g in 2" :key="g">
      <div class="skeleton mb-2 h-3 w-12" />
      <div class="grid grid-cols-4 gap-2"><div v-for="n in 4" :key="n" class="skeleton h-[2.875rem]" /></div>
    </div>
  </div>
  <div v-else class="grid gap-5">
    <section v-for="[part, items] in groups" :key="part" class="fade-up">
      <p class="eyebrow mb-2">{{ t(`student.slots.${part}`) }}</p>
      <div class="stagger grid grid-cols-4 gap-2">
        <button
          v-for="s in items" :key="s.starts_at" type="button" class="chip" data-slot
          :aria-pressed="model === s.starts_at"
          @click="pick(s.starts_at)"
        >
          {{ formatTime(s.starts_at) }}
        </button>
      </div>
    </section>
  </div>
</template>
