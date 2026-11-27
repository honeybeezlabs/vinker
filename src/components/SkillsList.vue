<script setup lang="ts">
// Learning goals by area. Each one is a four-step gauge: not yet → practising → good → confident.
// The instructor taps a step; the student sees the same gauges, read-only. Titles and areas come
// from the instructor's curriculum in the database and are shown as written.
import { computed } from 'vue'
import { t } from '@/i18n'
import { SKILL_LEVELS } from '@/lib/domain'
import { haptics } from '@/composables/useHaptics'

const props = defineProps<{ skills: Array<{ id: string; area: string; title: string; level: number }>; editable?: boolean }>()
const emit = defineEmits<{ set: [skillId: string, level: number] }>()

const areas = computed(() => {
  const map = new Map<string, typeof props.skills>()
  for (const s of props.skills) map.set(s.area, [...(map.get(s.area) ?? []), s])
  return [...map.entries()].map(([area, items]) => ({ area, items, done: items.filter((i) => i.level === 3).length }))
})
function set(id: string, current: number, level: number) {
  if (!props.editable) return
  haptics.tap()
  emit('set', id, current === level ? level - 1 : level) // tapping the current step steps back
}
</script>

<template>
  <div class="grid gap-5">
    <section v-for="a in areas" :key="a.area">
      <div class="mb-2 flex items-baseline justify-between">
        <h3 class="font-bold">{{ a.area }}</h3>
        <span class="num text-xs font-bold text-muted" dir="ltr">{{ a.done }}/{{ a.items.length }}</span>
      </div>
      <ul class="card overflow-hidden">
        <li v-for="s in a.items" :key="s.id" class="row gap-3">
          <span class="min-w-0 flex-1">
            <span class="clamp-2 font-bold" :class="s.level === 0 ? 'text-ink-2' : ''">{{ s.title }}</span>
            <span class="block text-xs font-semibold" :class="s.level === 3 ? 'text-brand' : 'text-muted'">{{ SKILL_LEVELS[s.level] }}</span>
          </span>
          <span class="flex shrink-0 items-center gap-1" role="group" :aria-label="t('studentFile.skills.levelOf', { title: s.title })">
            <component
              :is="editable ? 'button' : 'span'" v-for="n in 3" :key="n" :type="editable ? 'button' : undefined"
              class="seg h-7 rounded-md" :class="[editable ? 'w-9' : 'w-6', n <= s.level ? (s.level === 3 ? 'bg-brand' : 'bg-plate') : 'bg-paper-2']"
              :aria-label="editable ? SKILL_LEVELS[n] : undefined" :aria-pressed="editable ? n <= s.level : undefined"
              @click="set(s.id, s.level, n)"
            />
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.seg { transition: background-color var(--dur), transform var(--dur-fast) var(--ease-spring); }
button.seg:active { transform: scale(0.9); }
@media (prefers-reduced-motion: reduce) { .seg { transition: none; } }
</style>
