<script setup lang="ts">
// An Israeli number plate: yellow, black digits, the blue band on the start edge.
import { t } from '@/i18n'
import { formatPlate } from '@/lib/domain'
defineProps<{ plate: string | null; size?: 'sm' | 'md' }>()
</script>

<template>
  <span v-if="plate" class="inline-flex items-stretch overflow-hidden rounded-[0.35rem] border-[1.5px] border-ink bg-plate font-bold leading-none text-ink" dir="ltr" :class="size === 'sm' ? 'text-[0.6875rem]' : 'text-base'" :aria-label="t('vehicles.plateAria', { plate: formatPlate(plate) })">
    <span class="grid place-items-center bg-[#1f4fa3] px-[0.2em] text-[0.5em] font-bold text-white">IL</span>
    <span class="num px-[0.45em] py-[0.3em] tracking-wider">{{ formatPlate(plate) }}</span>
  </span>
</template>
