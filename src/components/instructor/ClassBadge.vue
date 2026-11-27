<script setup lang="ts">
// The licence class as a little stamped plate: "A2", "C+E", "1". The class is what a vehicle
// is for, so it reads before anything else.
import { computed } from 'vue'
import { t } from '@/i18n'
import { CATEGORY_NAMES } from '@/lib/domain'
import { classCode } from '@/lib/fleet'

const props = withDefaults(defineProps<{ category: string; size?: 'sm' | 'md' | 'lg'; tone?: 'ink' | 'light' | 'plate' }>(), { size: 'md', tone: 'ink' })
const code = computed(() => classCode(props.category))
const label = computed(() => t('vehicles.classAria', { code: code.value, name: CATEGORY_NAMES[props.category] ?? '' }))
</script>

<template>
  <span class="badge num" :class="[`badge-${size}`, `badge-${tone}`]" dir="ltr" role="img" :aria-label="label">
    <span class="badge-cap" aria-hidden="true">{{ t('vehicles.classShort') }}</span>
    <span class="badge-code" aria-hidden="true">{{ code }}</span>
  </span>
</template>

<style scoped>
.badge {
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center; flex-shrink: 0;
  border-radius: 0.6rem; font-weight: 800; line-height: 1; letter-spacing: -0.02em;
}
.badge-cap { font-size: 0.5rem; font-weight: 700; letter-spacing: 0.04em; opacity: 0.6; margin-bottom: 0.15rem; }
.badge-sm { min-width: 2.1rem; height: 2.1rem; padding-inline: 0.3rem; font-size: 0.875rem; }
.badge-sm .badge-cap { display: none; }
.badge-md { min-width: 2.75rem; height: 2.75rem; padding-inline: 0.4rem; font-size: 1.125rem; }
.badge-lg { min-width: 4rem; height: 4rem; padding-inline: 0.6rem; font-size: 1.75rem; border-radius: 0.9rem; }
.badge-lg .badge-cap { font-size: 0.5625rem; }
.badge-ink { background: var(--color-surface); color: var(--color-ink); box-shadow: inset 0 0 0 1.5px var(--color-ink); }
.badge-light { background: rgb(255 255 255 / 0.08); color: #fff; box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.35); }
.badge-plate { background: var(--color-plate); color: var(--color-ink); box-shadow: inset 0 0 0 1.5px var(--color-ink), 0 10px 22px -12px rgb(245 194 17 / 0.9); }
</style>
