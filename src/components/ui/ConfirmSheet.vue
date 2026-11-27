<script setup lang="ts">
import BottomSheet from './BottomSheet.vue'
import Spinner from './Spinner.vue'
import { t } from '@/i18n'
defineProps<{ open: boolean; title: string; text?: string; confirmLabel: string; danger?: boolean; busy?: boolean }>()
const emit = defineEmits<{ close: []; confirm: [] }>()
</script>

<template>
  <BottomSheet :open="open" :title="title" @close="emit('close')">
    <p v-if="text" class="mb-5 text-sm text-ink-2">{{ text }}</p>
    <div class="grid gap-2">
      <button type="button" class="btn btn-block btn-lg" :class="danger ? 'btn-danger' : 'btn-primary'" :disabled="busy" @click="emit('confirm')">
        <Spinner v-if="busy" />
        <template v-else>{{ confirmLabel }}</template>
      </button>
      <button type="button" class="btn btn-ghost btn-block" :disabled="busy" @click="emit('close')">{{ t('common.actions.cancel') }}</button>
    </div>
  </BottomSheet>
</template>
