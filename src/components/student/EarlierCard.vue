<script setup lang="ts">
// "Want an earlier lesson?" One switch: when someone cancels, this student hears about the freed
// time first-come-first-served, with booking opened on that slot.
import { ref } from 'vue'
import { Zap } from '@lucide/vue'
import { t } from '@/i18n'
import { setWantsEarlier } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'

const auth = useAuthStore()
const toast = useToast()
const on = ref(!!auth.student?.wants_earlier)
const busy = ref(false)
async function flip() {
  busy.value = true
  try {
    on.value = await setWantsEarlier(!on.value)
    if (auth.student) auth.student.wants_earlier = on.value
    toast.success(on.value ? t('earlier.onToast') : t('earlier.offToast'))
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
</script>

<template>
  <section class="card flex items-center gap-4 p-4" data-testid="earlier-card">
    <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" :class="on ? 'bg-plate text-ink' : 'bg-paper-2 text-ink-2'"><Zap :size="21" /></span>
    <span id="earlier-label" class="min-w-0 flex-1">
      <span class="block font-bold leading-tight">{{ t('earlier.title') }}</span>
      <span class="block text-sm text-muted">{{ on ? t('earlier.onText') : t('earlier.text') }}</span>
    </span>
    <button type="button" role="switch" class="switch shrink-0" :aria-checked="on" aria-labelledby="earlier-label" :disabled="busy" data-testid="earlier-toggle" @click="flip"><span class="knob" /></button>
  </section>
</template>

<style scoped>
.switch { position: relative; width: 3.25rem; height: 2rem; border-radius: 999px; background: var(--color-line-2); transition: background-color var(--dur); }
.switch[aria-checked='true'] { background: var(--color-brand); }
.switch:disabled { opacity: 0.6; }
.knob { position: absolute; top: 0.25rem; inset-inline-start: 0.25rem; width: 1.5rem; height: 1.5rem; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(11 13 18 / 0.25); transition: inset-inline-start var(--dur) var(--ease-spring); }
.switch[aria-checked='true'] .knob { inset-inline-start: 1.5rem; }
@media (prefers-reduced-motion: reduce) { .switch, .knob { transition: none; } }
</style>
