<script setup lang="ts">
// Every screen's header: back, title (with an optional line under it), actions.
// Actions and the back button share one 44px row so they line up with the title's first line.
import { ChevronRight } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
defineProps<{ title?: string; subtitle?: string; back?: boolean | string }>()
const router = useRouter()
function goBack(to: boolean | string | undefined) {
  if (typeof to === 'string') router.push(to)
  else if (window.history.length > 1) router.back()
  else router.push('/')
}
</script>

<template>
  <header class="mb-5">
    <div class="flex min-h-11 items-center gap-2">
      <button v-if="back" type="button" class="btn btn-secondary btn-icon shrink-0" :aria-label="t('common.actions.back')" @click="goBack(back)">
        <ChevronRight :size="22" class="dir-icon" />
      </button>
      <h1 v-if="title" class="h1 min-w-0 flex-1">{{ title }}</h1>
      <div v-else class="min-w-0 flex-1"><slot name="start" /></div>
      <div class="flex shrink-0 items-center gap-2"><slot name="end" /></div>
    </div>
    <p v-if="subtitle" class="mt-1 text-sm text-muted">{{ subtitle }}</p>
  </header>
</template>
