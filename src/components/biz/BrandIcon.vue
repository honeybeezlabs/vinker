<script setup lang="ts">
// Instagram, Facebook and TikTok marks, drawn in the icon set's stroke style (lucide ships no brand marks).
withDefaults(defineProps<{ name: 'instagram' | 'facebook' | 'tiktok'; size?: number }>(), { size: 16 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'instagram'">
      <rect x="2" y="2" width="20" height="20" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5h.01" />
    </template>
    <path v-else-if="name === 'facebook'" d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    <path v-else d="M9 12a4 4 0 1 0 4 4V2c.4 2.6 2.4 4.6 5 5" />
  </svg>
</template>
