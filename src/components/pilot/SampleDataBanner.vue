<script setup lang="ts">
// While any sample student is in the account, say so plainly, with a one-tap way out.
// Clearing removes only the sample rows (students, their lessons, money and notes, sample vehicles).
import { computed, ref } from 'vue'
import { FlaskConical, Trash2 } from '@lucide/vue'
import { t } from '@/i18n'
import { clearDemoData, demoCount } from '@/lib/startData'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'

const emit = defineEmits<{ cleared: [] }>()
const auth = useAuthStore()
const toast = useToast()
const demo = useAsync(() => `i:start:demo:${auth.instructorId}`, () => (auth.instructorId ? demoCount(auth.instructorId) : Promise.resolve(0)))
const count = computed(() => demo.data.value ?? 0)
const confirm = ref(false)
const busy = ref(false)

async function clear() {
  busy.value = true
  try {
    await clearDemoData()
    confirm.value = false
    toast.success(t('start.demo.cleared'))
    invalidate('i:')
    emit('cleared')
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="count > 0" class="banner card fade-up flex items-center gap-3 p-3.5" role="status" data-testid="demo-banner">
    <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-plate text-ink"><FlaskConical :size="19" /></span>
    <span class="min-w-0 flex-1">
      <span class="block font-bold leading-snug">{{ t('start.demo.bannerTitle') }}</span>
      <span class="block text-sm leading-snug text-muted">{{ t('start.demo.bannerText', { count }) }}</span>
    </span>
    <button type="button" class="btn btn-secondary btn-sm shrink-0" :aria-label="t('start.demo.clearAria')" data-testid="demo-clear" @click="confirm = true">
      <Trash2 :size="15" />{{ t('start.demo.clear') }}
    </button>
    <ConfirmSheet
      :open="confirm" :title="t('start.demo.confirmTitle')" :text="t('start.demo.confirmText')" :confirm-label="t('start.demo.confirm')"
      danger :busy="busy" @close="confirm = false" @confirm="clear"
    />
  </section>
</template>

<style scoped>
/* A strip of plate yellow on the start edge, like the hazard tape on a training vehicle. */
.banner { position: relative; overflow: hidden; padding-inline-start: 1.25rem; }
.banner::before {
  content: ''; position: absolute; inset-block: 0; inset-inline-start: 0; width: 5px;
  background: repeating-linear-gradient(-45deg, var(--color-plate) 0 6px, var(--color-ink) 6px 12px);
}
</style>
