<script setup lang="ts">
// Pilot feedback: a mood (1–5), a message, and the context we attach on our own (the screen,
// the language, the app version). Nothing else about the device or the account goes with it.
import { computed, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Angry, Frown, Meh, Smile, Laugh, HeartHandshake, Send } from '@lucide/vue'
import { locale, t } from '@/i18n'
import { APP_VERSION } from '@/lib/errorReporting'
import { sendFeedback } from '@/lib/pilot'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const MOODS: Array<{ value: number; icon: Component }> = [
  { value: 1, icon: Angry }, { value: 2, icon: Frown }, { value: 3, icon: Meh }, { value: 4, icon: Smile }, { value: 5, icon: Laugh },
]
const MAX = 4000

const mood = ref<number | null>(null)
const message = ref('')
const busy = ref(false)
const sent = ref(false)

// The screen: this route's name, and the one the person came from (feedback is usually about that one).
function currentScreen(): string {
  const here = String(route.name ?? route.path)
  const back = router.options.history.state.back
  if (typeof back !== 'string') return here
  const from = router.resolve(back.split(/[?#]/)[0] ?? back).name
  return from && from !== route.name ? `${here} < ${String(from)}` : here
}

watch(() => props.open, (open) => {
  if (open && sent.value) { sent.value = false; mood.value = null; message.value = '' }
})

const canSend = computed(() => message.value.trim().length > 0 && !busy.value)

async function send() {
  if (!auth.userId || !canSend.value) return
  busy.value = true
  try {
    await sendFeedback(auth.userId, {
      message: message.value, mood: mood.value, screen: currentScreen(),
      locale: locale.value, appVersion: APP_VERSION, role: auth.role,
    })
    sent.value = true
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = false
  }
}

function again() { sent.value = false; mood.value = null; message.value = '' }
</script>

<template>
  <BottomSheet :open="open" :title="sent ? undefined : t('pilot.feedback.title')" @close="emit('close')">
    <div v-if="sent" class="thanks grid justify-items-center pb-2 pt-3 text-center" role="status" data-testid="feedback-thanks">
      <span class="pop grid h-16 w-16 place-items-center rounded-full bg-plate text-ink" aria-hidden="true"><HeartHandshake :size="30" :stroke-width="2" /></span>
      <p class="h1 mt-4">{{ t('pilot.feedback.thanks.title') }}</p>
      <p class="mt-2 max-w-xs text-pretty text-[0.9375rem] leading-relaxed text-ink-2">{{ t('pilot.feedback.thanks.body') }}</p>
      <div class="mt-6 grid w-full gap-2">
        <button type="button" class="btn btn-primary btn-block" @click="emit('close')">{{ t('pilot.feedback.thanks.close') }}</button>
        <button type="button" class="btn btn-ghost btn-block" @click="again">{{ t('pilot.feedback.thanks.again') }}</button>
      </div>
    </div>

    <form v-else class="grid gap-5" data-testid="feedback-form" @submit.prevent="send">
      <p class="text-pretty text-[0.9375rem] leading-relaxed text-ink-2">{{ t('pilot.feedback.lead') }}</p>

      <fieldset class="min-w-0">
        <legend class="field-label mb-2">{{ t('pilot.feedback.moodLabel') }}</legend>
        <div class="grid grid-cols-5 gap-1.5" role="radiogroup" :aria-label="t('pilot.feedback.moodLabel')">
          <button
            v-for="m in MOODS" :key="m.value" type="button" role="radio" class="mood"
            :aria-checked="mood === m.value" :data-testid="`feedback-mood-${m.value}`"
            @click="mood = mood === m.value ? null : m.value"
          >
            <component :is="m.icon" :size="24" :stroke-width="1.9" aria-hidden="true" />
            <span class="mood-label">{{ t(`pilot.feedback.moods.m${m.value}`) }}</span>
          </button>
        </div>
      </fieldset>

      <div class="field">
        <label for="feedback-message" class="field-label">{{ t('pilot.feedback.messageLabel') }}</label>
        <textarea
          id="feedback-message" v-model="message" class="input message" rows="4" :maxlength="MAX" required
          :placeholder="t('pilot.feedback.messagePlaceholder')" data-testid="feedback-message"
        />
        <p class="field-hint">{{ t('pilot.feedback.attached', { version: APP_VERSION }) }}</p>
      </div>

      <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="!canSend" data-testid="feedback-send">
        <Spinner v-if="busy" /><template v-else><Send :size="18" />{{ t('pilot.feedback.send') }}</template>
      </button>
    </form>
  </BottomSheet>
</template>

<style scoped>
.mood {
  display: grid; justify-items: center; align-content: start; gap: 0.375rem; min-height: 4.5rem; padding: 0.625rem 0.25rem 0.5rem;
  border-radius: 1rem; background: var(--color-surface); color: var(--color-ink-2);
  box-shadow: 0 0 0 1.5px var(--color-line);
  transition: transform var(--dur-fast) var(--ease-spring), background-color var(--dur-fast), box-shadow var(--dur-fast), color var(--dur-fast);
}
.mood:hover { box-shadow: 0 0 0 1.5px var(--color-line-2); }
.mood:active { transform: scale(0.94); }
.mood[aria-checked='true'] {
  background: var(--color-plate); color: var(--color-ink);
  box-shadow: 0 0 0 1.5px var(--color-plate-2), 0 8px 18px -8px rgb(245 194 17 / 0.85);
}
.mood-label { font-size: 0.6875rem; font-weight: 600; line-height: 1.2; text-align: center; overflow-wrap: anywhere; }
.message { min-height: 7.5rem; padding-block: 0.75rem; line-height: 1.5; resize: vertical; }
@media (prefers-reduced-motion: reduce) { .mood { transition: none; } }
</style>
