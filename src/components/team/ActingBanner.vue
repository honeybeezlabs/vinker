<script setup lang="ts">
// While the owner runs an employee's diary, every instructor screen says so at the top:
// whose diary, and one tap back to mine. It sits in the flow (sticky), so it never covers content.
import { ref } from 'vue'
import { Redo2 } from '@lucide/vue'
import { t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import Spinner from '@/components/ui/Spinner.vue'

const auth = useAuthStore()
const toast = useToast()
const busy = ref(false)

async function back() {
  if (busy.value) return
  busy.value = true
  try { await auth.stopActing(); toast.success(t('team.acting.stopped')) } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
</script>

<template>
  <div v-if="auth.acting" class="acting" role="status" data-testid="acting-banner">
    <div class="mx-auto flex max-w-[32rem] items-center gap-3 px-4 pb-2.5 pt-2">
      <span class="relative shrink-0">
        <PlateAvatar :name="auth.actingName || '?'" :size="34" joined />
        <span class="live" aria-hidden="true" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-[0.6875rem] font-bold leading-tight text-plate">{{ t('team.acting.eyebrow') }}</span>
        <span class="clamp-2 text-[0.9375rem] font-bold leading-tight">{{ t('team.acting.title', { name: auth.actingName }) }}</span>
      </span>
      <button type="button" class="btn btn-plate btn-sm shrink-0" :disabled="busy" :aria-label="t('team.acting.back')" data-testid="acting-back" @click="back">
        <Spinner v-if="busy" /><template v-else><Redo2 :size="16" class="dir-icon" /><span>{{ t('team.acting.backShort') }}</span></template>
      </button>
    </div>
    <div class="tape" aria-hidden="true" />
  </div>
</template>

<style scoped>
.acting {
  position: sticky; top: 0; z-index: 40;
  background: var(--color-asphalt); color: #fff;
  padding-top: env(safe-area-inset-top);
  box-shadow: 0 10px 24px -18px rgb(11 13 18 / 0.9);
}
/* Caution tape along the bottom edge: this is someone else's diary. */
.tape { height: 4px; background: repeating-linear-gradient(-45deg, var(--color-plate) 0 8px, var(--color-asphalt-2) 8px 16px); }
.live {
  position: absolute; inset-block-end: -2px; inset-inline-end: -2px; width: 0.75rem; height: 0.75rem;
  border-radius: 999px; background: var(--color-plate); border: 2px solid var(--color-asphalt);
  animation: blink 1.6s ease-in-out infinite;
}
@keyframes blink { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .live { animation: none; } }
</style>
