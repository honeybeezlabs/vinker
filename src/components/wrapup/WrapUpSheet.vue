<script setup lang="ts">
// Wrapping up a lesson in one breath: did they come, what moved, what to tell them, what was paid.
// One save writes it all (wrap_up_lesson); the summary reaches the student through the usual
// notification. Ends on a short "closed" moment, like ticking the diary.
import { computed, ref, watch } from 'vue'
import { Check, UserCheck, UserX } from '@lucide/vue'
import { t } from '@/i18n'
import { studentOverview, wrapUpLesson, type LessonWithStudent } from '@/lib/api'
import { PAYMENT_METHODS, formatMoney } from '@/lib/domain'
import { formatTime, relativeDayLabel } from '@/lib/time'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import SkillsList from '@/components/SkillsList.vue'
import DictateButton from '@/components/device/DictateButton.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ lesson: LessonWithStudent | null }>()
const emit = defineEmits<{ close: []; done: [lessonId: string] }>()
const auth = useAuthStore()
const toast = useToast()

const attended = ref(true)
const summary = ref('')
const skills = ref<Array<{ id: string; area: string; title: string; level: number }>>([])
const start = ref<Record<string, number>>({})
const balance = ref(0)
const paid = ref(false)
const amount = ref<number | null>(null)
const method = ref<string>('cash')
const busy = ref(false)
const closed = ref(false)
const METHODS = ['cash', 'bit', 'paybox', 'transfer', 'card'] as const

watch(() => props.lesson?.id, async (id) => {
  closed.value = false
  if (!id || !props.lesson) return
  attended.value = true
  summary.value = props.lesson.summary ?? ''
  paid.value = false
  method.value = 'cash'
  amount.value = Number(props.lesson.price) || null
  skills.value = []
  try {
    const o = await studentOverview(props.lesson.student_id)
    skills.value = o.skills.map((s) => ({ ...s }))
    start.value = Object.fromEntries(o.skills.map((s) => [s.id, s.level]))
    balance.value = o.account.balance
    // Owing more than this lesson: offer to collect the debt, not just today.
    if (o.account.balance < 0) amount.value = Math.abs(o.account.balance)
  } catch (e) { toast.error(humanError(e)) }
}, { immediate: true })

const moved = computed(() => skills.value.filter((s) => s.level !== start.value[s.id]))
function setSkill(id: string, level: number) {
  const s = skills.value.find((x) => x.id === id)
  if (s) s.level = Math.max(0, Math.min(3, level))
}

async function save() {
  const l = props.lesson
  if (!l) return
  busy.value = true
  try {
    await wrapUpLesson(l.id, {
      attended: attended.value,
      summary: attended.value ? summary.value.trim() : undefined,
      skills: attended.value ? moved.value.map((s) => ({ skill_id: s.id, level: s.level })) : [],
      payment: paid.value && amount.value ? amount.value : null,
      method: paid.value ? method.value : null,
    })
    haptics.confirm()
    closed.value = true
    setTimeout(() => { emit('done', l.id); emit('close') }, 900)
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
</script>

<template>
  <BottomSheet :open="!!lesson" :title="t('wrap.title')" @close="emit('close')">
    <div v-if="lesson" class="relative" data-testid="wrap-sheet">
      <!-- The "closed" moment: a stamp over the sheet, then it slides away. -->
      <Transition name="stamp">
        <div v-if="closed" class="stamp absolute inset-0 z-10 grid place-items-center rounded-2xl bg-surface/90" role="status" data-testid="wrap-done">
          <div class="grid justify-items-center gap-3">
            <span class="tick grid h-20 w-20 place-items-center rounded-full bg-brand text-white"><Check :size="40" :stroke-width="3" /></span>
            <p class="text-lg font-bold">{{ t('wrap.done') }}</p>
          </div>
        </div>
      </Transition>

      <header class="mb-4">
        <p class="text-xl font-bold leading-tight">{{ lesson.student?.full_name }}</p>
        <p class="num text-sm text-muted">{{ relativeDayLabel(lesson.starts_at) }} · <bdi dir="ltr">{{ formatTime(lesson.starts_at) }}</bdi></p>
      </header>

      <div class="grid grid-cols-2 gap-2" role="radiogroup" :aria-label="t('wrap.attendance')">
        <button type="button" role="radio" class="choice" :aria-checked="attended" data-testid="wrap-attended" @click="attended = true">
          <UserCheck :size="20" />{{ t('wrap.attended') }}
        </button>
        <button type="button" role="radio" class="choice" :aria-checked="!attended" data-testid="wrap-noshow" @click="attended = false">
          <UserX :size="20" />{{ t('wrap.noShow') }}
        </button>
      </div>

      <template v-if="attended">
        <section class="mt-6">
          <div class="mb-2 flex items-center justify-between gap-2">
            <h3 class="h2">{{ t('wrap.skills') }}</h3>
            <span v-if="moved.length" class="tag tag-plate num">{{ t('wrap.moved', { n: moved.length }) }}</span>
          </div>
          <p class="mb-3 text-sm text-muted">{{ t('wrap.skillsHint') }}</p>
          <div class="max-h-72 overflow-y-auto rounded-2xl">
            <SkillsList :skills="skills" editable @set="setSkill" />
          </div>
        </section>

        <section class="field mt-6">
          <label class="field-label" for="wrap-summary">{{ t('wrap.summary') }} <span class="font-normal text-muted">· {{ t('wrap.summaryHint') }}</span></label>
          <div class="flex items-start gap-2">
            <textarea id="wrap-summary" v-model="summary" class="input min-h-24 flex-1 resize-y py-3" maxlength="2000" :placeholder="t('wrap.summaryPlaceholder')" data-testid="wrap-summary" />
            <DictateButton v-model="summary" :max="2000" />
          </div>
        </section>
      </template>

      <section v-if="auth.may('money')" class="mt-6">
        <div class="flex items-center justify-between gap-3">
          <span id="wrap-paid-label">
            <span class="block font-semibold">{{ t('wrap.paid') }}</span>
            <span class="block text-sm text-muted">{{ balance < 0 ? t('wrap.owes', { amount: formatMoney(Math.abs(balance)) }) : t('wrap.settled') }}</span>
          </span>
          <button type="button" role="switch" class="switch shrink-0" :aria-checked="paid" aria-labelledby="wrap-paid-label" data-testid="wrap-paid" @click="paid = !paid"><span class="knob" /></button>
        </div>
        <div v-if="paid" class="fade-up mt-3 grid gap-3">
          <input v-model.number="amount" type="number" inputmode="decimal" min="0" class="input num" dir="ltr" style="text-align: start" :aria-label="t('wrap.amount')" data-testid="wrap-amount" />
          <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="t('wrap.method')">
            <button v-for="m in METHODS" :key="m" type="button" role="radio" class="chip" :aria-checked="method === m" :aria-pressed="method === m" @click="method = m">{{ PAYMENT_METHODS[m] }}</button>
          </div>
        </div>
      </section>

      <button type="button" class="btn btn-primary btn-lg btn-block mt-7" :disabled="busy || (paid && !amount)" data-testid="wrap-save" @click="save">
        <Spinner v-if="busy" /><template v-else>{{ attended ? t('wrap.save') : t('wrap.saveNoShow') }}</template>
      </button>
      <p v-if="attended && summary.trim()" class="mt-2 text-center text-xs text-muted">{{ t('wrap.sends') }}</p>
    </div>
  </BottomSheet>
</template>

<style scoped>
.choice { display: flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 3.25rem; border-radius: 1rem; font-weight: 700; background: var(--color-paper-2); color: var(--color-ink-2); transition: background-color 180ms, color 180ms, transform 120ms; }
.choice:active { transform: scale(0.97); }
.choice[aria-checked='true'] { background: var(--color-ink); color: var(--color-plate); }
.tick { animation: tick 520ms var(--ease-spring) both; box-shadow: 0 0 0 0 rgb(18 161 80 / 0.4); }
@keyframes tick { 0% { transform: scale(0.4); opacity: 0; } 60% { box-shadow: 0 0 0 18px rgb(18 161 80 / 0); } 100% { transform: scale(1); opacity: 1; } }
.stamp-enter-active { transition: opacity 180ms; }
.stamp-enter-from { opacity: 0; }
/* the app's switch */
.switch { position: relative; width: 3.25rem; height: 2rem; border-radius: 999px; background: var(--color-line-2); transition: background-color var(--dur); }
.switch[aria-checked='true'] { background: var(--color-brand); }
.knob { position: absolute; top: 0.25rem; inset-inline-start: 0.25rem; width: 1.5rem; height: 1.5rem; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(11 13 18 / 0.25); transition: inset-inline-start var(--dur) var(--ease-spring); }
.switch[aria-checked='true'] .knob { inset-inline-start: 1.5rem; }
@media (prefers-reduced-motion: reduce) { .tick { animation: none; } .switch, .knob { transition: none; } }
</style>
