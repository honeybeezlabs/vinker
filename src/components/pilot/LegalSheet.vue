<script setup lang="ts">
// The terms or the privacy policy in a sheet: read them without leaving a half-filled form.
import { ExternalLink } from '@lucide/vue'
import { t } from '@/i18n'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import LegalDocument from '@/components/pilot/LegalDocument.vue'

defineProps<{ open: boolean; doc: 'privacy' | 'terms' }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <BottomSheet :open="open" :title="t(`legal.${doc}.title`)" @close="emit('close')">
    <div class="legal-scroll -mx-5 px-5" tabindex="0" :aria-label="t(`legal.${doc}.title`)">
      <LegalDocument :doc="doc" compact />
    </div>
    <div class="mt-3 grid gap-1">
      <button type="button" class="btn btn-primary btn-block" @click="emit('close')">{{ t('common.actions.close') }}</button>
      <a :href="`/${doc}`" target="_blank" rel="noopener" class="btn btn-ghost btn-sm mx-auto"><ExternalLink :size="15" />{{ t('legal.openFull') }}</a>
    </div>
  </BottomSheet>
</template>

<style scoped>
.legal-scroll { max-height: min(68dvh, 40rem); overflow-y: auto; overscroll-behavior: contain; }
</style>
