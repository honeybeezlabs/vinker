<script setup lang="ts">
// One row of a settings hub: an icon, a title, a line of what is inside (or what needs attention).
import type { Component } from 'vue'
import { ChevronLeft } from '@lucide/vue'
defineProps<{ to: string; icon: Component; title: string; text?: string; tone?: 'muted' | 'danger'; testid?: string }>()
</script>

<template>
  <RouterLink :to="to" class="tile" :data-testid="testid">
    <span class="tile-icon" :class="{ danger: tone === 'danger' }"><component :is="icon" :size="20" aria-hidden="true" /></span>
    <span class="min-w-0 flex-1">
      <span class="block font-bold leading-tight">{{ title }}</span>
      <span v-if="text" class="clamp-2 mt-0.5 block text-sm" :class="tone === 'danger' ? 'font-semibold text-danger' : 'text-muted'">{{ text }}</span>
    </span>
    <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" aria-hidden="true" />
  </RouterLink>
</template>

<style scoped>
.tile { display: flex; align-items: center; gap: 0.875rem; min-height: 4.25rem; padding: 0.75rem 1rem; transition: background-color var(--dur-fast); }
.tile:hover { background: var(--color-paper); }
.tile + .tile { border-top: 1px solid var(--color-line); }
.tile-icon { display: grid; place-items: center; flex-shrink: 0; width: 2.5rem; height: 2.5rem; border-radius: 0.875rem; background: var(--color-asphalt); color: var(--color-plate); }
.tile-icon.danger { background: var(--color-danger-100); color: var(--color-danger); }
@media (prefers-reduced-motion: reduce) { .tile { transition: none; } }
</style>
