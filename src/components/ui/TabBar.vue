<script setup lang="ts">
// The dock: a dark instrument strip floating over the page. The active tab lifts on a yellow pill.
import { computed, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { haptics } from '@/composables/useHaptics'
import { isRtl, t } from '@/i18n'

const props = defineProps<{ tabs: Array<{ to: string; label: string; icon: Component; exact?: boolean; match?: string[]; tour?: string }> }>()
const route = useRoute()
const router = useRouter()

// A match is a whole path segment: '/s/me' covers '/s/me' and '/s/me/…', never '/s/messages'.
const under = (path: string, m: string) => path === m || path.startsWith(m.endsWith('/') ? m : `${m}/`)
const activeIndex = computed(() => {
  const i = props.tabs.findIndex((t) => (t.exact
    ? route.path === t.to || (t.match ?? []).some((m) => under(route.path, m))
    : (t.match ?? [t.to]).some((m) => under(route.path, m))))
  return i < 0 ? 0 : i
})
// The pill is exactly one tab wide and parked at the inline start (the dock's 0.375rem padding);
// it slides by whole tab widths with a transform. translateX is physical, so the step is negated
// right-to-left: tab i sits i widths toward the inline end in either direction.
const pillStyle = computed(() => ({
  width: `calc((100% - 0.75rem) / ${props.tabs.length})`,
  transform: `translateX(${(isRtl.value ? -100 : 100) * activeIndex.value}%)`,
}))

function go(to: string) {
  if (route.path !== to) { haptics.tap(); router.push(to) }
}
</script>

<template>
  <nav class="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3" style="padding-bottom: max(0.75rem, env(safe-area-inset-bottom))" :aria-label="t('ui.mainNav')">
    <div class="dock pointer-events-auto relative mx-auto flex max-w-md rounded-[1.6rem] p-1.5">
      <span class="pill absolute start-1.5 top-1.5 bottom-1.5 rounded-[1.2rem] bg-plate" :style="pillStyle" aria-hidden="true" />
      <button
        v-for="(tab, i) in tabs" :key="tab.to" type="button"
        class="relative z-10 flex min-h-[3.4rem] flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] font-semibold transition-colors duration-200"
        :class="i === activeIndex ? 'text-ink' : 'text-white/55 hover:text-white'"
        :aria-current="i === activeIndex ? 'page' : undefined"
        :data-tour="tab.tour"
        @click="go(tab.to)"
      >
        <span class="icon grid place-items-center" :class="{ active: i === activeIndex }">
          <component :is="tab.icon" :size="21" :stroke-width="i === activeIndex ? 2.4 : 1.9" />
        </span>
        <span class="leading-none">{{ tab.label }}</span>
      </button>
    </div>
  </nav>
</template>

<style scoped>
.dock {
  background: rgb(15 18 24 / 0.94);
  backdrop-filter: blur(18px) saturate(1.4);
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: var(--shadow-dock), inset 0 1px 0 rgb(255 255 255 / 0.08);
}
.pill { transition: transform 340ms var(--ease-spring), width 340ms var(--ease-spring); box-shadow: 0 6px 16px -6px rgb(255 212 59 / 0.6); }
.icon { transition: transform 320ms var(--ease-spring); }
.icon.active { transform: translateY(-1px) scale(1.06); }
@media (prefers-reduced-motion: reduce) { .pill, .icon { transition: none; } }
</style>
