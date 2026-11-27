<script setup lang="ts">
// "Show me around again": a settings row that replays the welcome tour from this screen and comes
// back here when it ends.
import { useRoute } from 'vue-router'
import { ChevronLeft, Compass } from '@lucide/vue'
import { t } from '@/i18n'
import { startTour, type TourRole } from '@/lib/tour'

const props = defineProps<{ role: TourRole }>()
const route = useRoute()
</script>

<template>
  <button type="button" class="card card-press flex w-full items-center gap-4 p-4 text-start" data-testid="tour-entry" @click="startTour(props.role, route.fullPath)">
    <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-asphalt text-plate"><Compass :size="21" /></span>
    <span class="min-w-0 flex-1">
      <span class="clamp-2 font-bold leading-tight">{{ t('tour.entry.title') }}</span>
      <span class="clamp-2 text-sm text-muted">{{ t('tour.entry.text') }}</span>
    </span>
    <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
  </button>
</template>
