<script setup lang="ts">
// The student's licence grade: the class being learnt, the licences already held, what they do to the
// lesson minimum, the seniority a class demands, and the move on to the next class.
import { computed, ref } from 'vue'
import { Check, CheckCircle2, ChevronsUp, Clock, Plus, ShieldAlert, X } from '@lucide/vue'
import { t } from '@/i18n'
import { licenceRules, type StudentOverview } from '@/lib/api'
import { addHeldLicence, removeHeldLicence, upgradeLicence } from '@/lib/platform'
import { CATEGORY_KEYS, CATEGORY_NAMES, NEXT_CATEGORY, STUDENT_STATUS } from '@/lib/domain'
import { categoryCode, formatDateKey, gradeLadder, pathStatuses, precondition, seniorityLabel, type PathStatus } from '@/lib/grades'
import { lessonsCount, todayKey } from '@/lib/time'
import { humanError } from '@/lib/errors'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import type { Student } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ student: Student; overview: StudentOverview }>()
const emit = defineEmits<{ changed: [] }>()
const toast = useToast()
const today = todayKey()

const current = computed(() => props.overview.licence_category)
const held = computed(() => props.overview.held ?? [])
const heldSet = computed(() => new Set(held.value.map((h) => h.category)))
const passed = computed(() => props.overview.status === 'passed'
  || props.overview.tests.some((x) => x.kind === 'test' && x.result === 'pass' && x.licence_category === current.value))

const rules = useAsync(() => 'licence-rules', licenceRules)
const baseMinimum = computed(() => rules.data.value?.find((r) => r.category === current.value)?.min_lessons ?? null)

// ---- the ladder
const ladder = computed(() => gradeLadder(current.value, held.value, passed.value))
const showLadder = computed(() => ladder.value.steps.length + (ladder.value.next.length ? 1 : 0) > 1)
const stepWord = (state: string) => t(`grades.ladder.state.${state}`)

// ---- what held licences do to the minimum
const lowering = computed(() => pathStatuses(props.overview.paths.filter((p) => p.min_lessons != null), held.value, today))
const applied = computed(() => lowering.value.filter((p) => p.state === 'met').sort((a, b) => a.min_lessons! - b.min_lessons!)[0] ?? null)
const waiting = computed(() => lowering.value.filter((p) => p.state === 'waiting' && (!applied.value || p.min_lessons! < applied.value.min_lessons!)))
const possible = computed(() => (applied.value ? [] : lowering.value.filter((p) => p.state === 'missing')))

const who = (p: PathStatus) => p.held === 'ANY'
  ? t('grades.min.whoAny')
  : p.months ? t('grades.min.whoFor', { held: categoryCode(p.held), time: seniorityLabel(p.months) }) : t('grades.min.who', { held: categoryCode(p.held) })
function minLine(p: PathStatus): string {
  const category = categoryCode(current.value)
  if (p.min_lessons === 0) return t('grades.min.none', { who: who(p), category })
  const lessons = lessonsCount(p.min_lessons!)
  return baseMinimum.value && baseMinimum.value > p.min_lessons!
    ? t('grades.min.lineInstead', { who: who(p), category, lessons, base: lessonsCount(baseMinimum.value) })
    : t('grades.min.line', { who: who(p), category, lessons })
}
function waitingLine(p: PathStatus): string {
  const vars = { held: categoryCode(p.held), since: formatDateKey(p.since!), date: formatDateKey(p.metOn!), category: categoryCode(current.value) }
  return p.min_lessons === 0 ? t('grades.min.waitingNone', vars) : t('grades.min.waiting', { ...vars, lessons: lessonsCount(p.min_lessons!) })
}

// ---- what the class demands
const pre = computed(() => precondition(props.overview.paths, held.value, today))
const need = (p: PathStatus) => (p.months
  ? t('grades.pre.needFor', { held: categoryCode(p.held), time: seniorityLabel(p.months) })
  : t('grades.pre.need', { held: categoryCode(p.held) }))
function optionState(p: PathStatus): string {
  if (p.state === 'met') return t('grades.pre.met', { since: formatDateKey(p.since!) })
  if (p.state === 'waiting') return t('grades.pre.waiting', { since: formatDateKey(p.since!), date: formatDateKey(p.metOn!) })
  return t('grades.pre.missing')
}

// ---- held licences
const adding = ref(false)
const addCategory = ref('')
const addDate = ref('')
const addError = ref<string | null>(null)
const busy = ref<string | null>(null)
const addable = computed(() => CATEGORY_KEYS.filter((k) => k !== current.value && !heldSet.value.has(k)))
function openAdd() {
  adding.value = true
  addCategory.value = addable.value[0] ?? ''
  addDate.value = ''
  addError.value = null
}
async function saveHeld() {
  addError.value = null
  if (!addCategory.value) return
  if (!addDate.value) { addError.value = t('grades.held.needDate'); return }
  if (addDate.value > today) { addError.value = t('grades.held.futureDate'); return }
  busy.value = 'add'
  try {
    await addHeldLicence(props.student.id, addCategory.value, addDate.value)
    haptics.tap()
    toast.success(t('grades.held.added'))
    adding.value = false
    emit('changed')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
async function removeHeld(category: string) {
  busy.value = category
  try {
    await removeHeldLicence(props.student.id, category)
    toast.success(t('grades.held.removed'))
    emit('changed')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}

// ---- moving on
const pickerOpen = ref(false)
const target = ref<string | null>(null)
const upgrading = ref(false)
const usual = computed(() => NEXT_CATEGORY[current.value] ?? [])
const others = computed(() => CATEGORY_KEYS.filter((k) => k !== current.value && !usual.value.includes(k)))
function pick(k: string) {
  haptics.tap()
  pickerOpen.value = false
  target.value = k
}
const confirmText = computed(() => {
  if (!target.value) return ''
  const from = categoryCode(current.value)
  const to = categoryCode(target.value)
  return [
    passed.value ? t('grades.upgrade.keepsHeld', { from }) : t('grades.upgrade.notPassed', { from }),
    t('grades.upgrade.restarts', { to }),
    t('grades.upgrade.paperwork'),
    props.student.status !== 'active' ? t('grades.upgrade.reactivates') : '',
    props.student.target_lessons != null ? t('grades.upgrade.targetCleared') : '',
    props.student.default_vehicle_id ? t('grades.upgrade.vehicle', { to }) : '',
    t('grades.upgrade.history'),
  ].filter(Boolean).join(' ')
})
async function upgrade() {
  if (!target.value) return
  upgrading.value = true
  const to = target.value
  try {
    await upgradeLicence(props.student.id, to)
    haptics.confirm()
    toast.success(t('grades.upgrade.done', { to: categoryCode(to) }))
    target.value = null
    invalidate('i:students')
    emit('changed')
  } catch (e) { toast.error(humanError(e)) } finally { upgrading.value = false }
}
</script>

<template>
  <section class="grid gap-3" data-testid="student-licences">
    <!-- the class, the ladder, the minimum and the precondition -->
    <div class="card p-4">
      <div class="flex items-start gap-3">
        <span class="plate grid h-12 min-w-12 shrink-0 place-items-center rounded-xl bg-plate px-2 text-lg font-bold text-ink" dir="ltr">{{ categoryCode(current) }}</span>
        <div class="min-w-0 flex-1">
          <p class="eyebrow">{{ t('grades.current.eyebrow') }}</p>
          <p class="clamp-2 text-lg font-bold leading-snug">{{ CATEGORY_NAMES[current] }}</p>
        </div>
        <span v-if="passed" class="tag tag-brand"><CheckCircle2 :size="12" />{{ STUDENT_STATUS.passed }}</span>
      </div>

      <ol v-if="showLadder" class="ladder mt-5 flex items-start" :aria-label="t('grades.ladder.aria')" data-testid="grade-ladder">
        <li
          v-for="(st, i) in ladder.steps" :key="st.category" class="step relative flex min-w-0 flex-1 flex-col items-center text-center"
          :class="{ 'link-done': i > 0 && ladder.steps[i - 1]!.state === 'done' }" :aria-current="st.state === 'current' ? 'step' : undefined"
        >
          <span class="node relative z-10 grid h-11 min-w-11 place-items-center rounded-xl px-1.5 text-sm font-bold" :class="`node-${st.state}`" dir="ltr">
            {{ categoryCode(st.category) }}
            <span v-if="st.state === 'done'" class="tick absolute -top-1.5 grid h-4.5 w-4.5 place-items-center rounded-full bg-surface text-brand" aria-hidden="true"><Check :size="12" :stroke-width="3.2" /></span>
          </span>
          <span class="mt-1.5 clamp-2 px-0.5 text-[0.6875rem] leading-tight text-ink-2">{{ CATEGORY_NAMES[st.category] }}</span>
          <span class="text-[0.625rem] font-bold" :class="st.state === 'done' ? 'text-brand-700' : st.state === 'current' ? 'text-ink' : 'text-muted'">{{ stepWord(st.state) }}</span>
        </li>
        <li v-if="ladder.next.length" class="step relative flex min-w-0 flex-1 flex-col items-center text-center" :class="{ 'link-done': passed }">
          <button type="button" class="node node-next relative z-10 grid h-11 min-w-11 place-items-center rounded-xl" :aria-label="t('grades.upgrade.cta')" @click="pickerOpen = true">
            <ChevronsUp :size="20" />
          </button>
          <span class="mt-1.5 clamp-2 px-0.5 text-[0.6875rem] font-bold leading-tight text-ink-2" dir="ltr">{{ ladder.next.map(categoryCode).join(' · ') }}</span>
          <span class="text-[0.625rem] font-bold text-muted">{{ t('grades.ladder.state.fork') }}</span>
        </li>
      </ol>

      <!-- the lesson minimum -->
      <div v-if="lowering.length" class="mt-4 grid gap-2 border-t border-line pt-3 text-sm" data-testid="grade-minimum">
        <p v-if="applied" class="flex items-start gap-2 font-semibold">
          <CheckCircle2 :size="18" class="mt-px shrink-0 text-brand" />
          <span class="min-w-0 flex-1">{{ minLine(applied) }}</span>
        </p>
        <p v-for="p in waiting" :key="p.held" class="flex items-start gap-2">
          <Clock :size="18" class="mt-px shrink-0 text-amber" />
          <span class="min-w-0 flex-1">{{ waitingLine(p) }}</span>
        </p>
        <template v-if="possible.length">
          <p class="eyebrow">{{ t('grades.min.possibleTitle') }}</p>
          <p v-for="p in possible" :key="p.held" class="text-ink-2">{{ minLine(p) }}</p>
        </template>
        <p v-if="applied && student.target_lessons != null" class="text-xs text-muted">{{ t('grades.min.personal', { lessons: lessonsCount(student.target_lessons) }) }}</p>
      </div>

      <!-- the precondition -->
      <div v-if="pre" class="mt-4 rounded-2xl p-3" :class="pre.met ? 'bg-brand-50' : 'bg-paper'" data-testid="grade-precondition">
        <div class="flex items-start gap-2">
          <component :is="pre.met ? CheckCircle2 : pre.metOn ? Clock : ShieldAlert" :size="18" class="mt-px shrink-0" :class="pre.met ? 'text-brand' : pre.metOn ? 'text-amber' : 'text-danger'" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-bold">{{ t('grades.pre.title', { category: categoryCode(current) }) }}</p>
            <p class="text-sm" :class="pre.met ? 'text-brand-700' : 'text-ink-2'">
              <template v-if="pre.met">{{ t('grades.pre.summaryMet') }}</template>
              <template v-else-if="pre.metOn">{{ t('grades.pre.summaryOn', { date: formatDateKey(pre.metOn) }) }}</template>
              <template v-else>{{ t('grades.pre.summaryMissing') }}</template>
            </p>
          </div>
        </div>
        <p v-if="pre.options.length > 1" class="mt-2 text-xs font-bold text-muted">{{ t('grades.pre.oneOf') }}</p>
        <ul class="mt-2 grid gap-1.5">
          <li v-for="p in pre.options" :key="p.held" class="flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-sm">
            <span class="grid h-6 min-w-6 shrink-0 place-items-center rounded-md px-1 text-xs font-bold" :class="p.state === 'met' ? 'bg-brand text-white' : p.state === 'waiting' ? 'bg-amber-100 text-ink' : 'bg-paper-2 text-muted'" dir="ltr">{{ categoryCode(p.held) }}</span>
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{{ need(p) }}</span>
              <span class="block text-xs" :class="p.state === 'met' ? 'text-brand-700' : 'text-muted'">{{ optionState(p) }}</span>
            </span>
          </li>
        </ul>
      </div>
    </div>

    <!-- the licences the student already holds -->
    <div class="card overflow-hidden" data-testid="held-licences">
      <div class="flex items-center gap-2 px-4 pb-1 pt-3.5">
        <h3 class="min-w-0 flex-1 font-bold">{{ t('grades.held.title') }}</h3>
        <button v-if="!adding && addable.length" type="button" class="btn btn-ghost btn-sm" @click="openAdd"><Plus :size="16" />{{ t('grades.held.add') }}</button>
      </div>
      <ul v-if="held.length">
        <li v-for="h in held" :key="h.category" class="row" :class="{ 'opacity-60': busy === h.category }">
          <span class="grid h-8 min-w-8 shrink-0 place-items-center rounded-lg bg-asphalt px-1.5 text-xs font-bold text-plate" dir="ltr">{{ categoryCode(h.category) }}</span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 font-semibold">{{ CATEGORY_NAMES[h.category] }}</span>
            <span class="block text-xs text-muted">{{ t('grades.held.since', { date: formatDateKey(h.obtained_on) }) }}</span>
          </span>
          <button type="button" class="btn btn-ghost btn-sm px-2" :disabled="!!busy" :aria-label="t('grades.held.remove', { category: categoryCode(h.category) })" @click="removeHeld(h.category)"><X :size="16" /></button>
        </li>
      </ul>
      <p v-else-if="!adding" class="px-4 pb-4 text-sm text-muted">{{ t('grades.held.empty') }}</p>

      <form v-if="adding" class="fade-up grid gap-3 border-t border-line p-4" @submit.prevent="saveHeld">
        <div class="grid grid-cols-2 gap-3">
          <div class="field">
            <label class="field-label" for="held-cat">{{ t('grades.held.category') }}</label>
            <select id="held-cat" v-model="addCategory" class="input">
              <option v-for="k in addable" :key="k" :value="k">{{ categoryCode(k) }} · {{ CATEGORY_NAMES[k] }}</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="held-date">{{ t('grades.held.date') }}</label>
            <input id="held-date" v-model="addDate" type="date" class="input px-2" :max="today" />
          </div>
        </div>
        <p v-if="addError" class="field-error" role="alert">{{ addError }}</p>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-ghost" @click="adding = false">{{ t('common.actions.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="busy === 'add'"><Spinner v-if="busy === 'add'" /><template v-else>{{ t('common.actions.add') }}</template></button>
        </div>
      </form>
      <p class="px-4 pb-3.5 text-xs text-muted" :class="{ 'pt-1': held.length || adding }">{{ t('grades.held.auto') }}</p>
    </div>

    <!-- moving on -->
    <div v-if="passed" class="night rounded-[1.25rem] p-4 text-white" data-testid="upgrade-banner">
      <p class="relative font-bold">{{ t('grades.upgrade.passedTitle', { category: categoryCode(current) }) }}</p>
      <p class="relative mt-0.5 text-sm text-white/65">{{ t('grades.upgrade.passedText') }}</p>
      <button type="button" class="btn btn-plate btn-sm relative mt-3" data-testid="upgrade-open" @click="pickerOpen = true"><ChevronsUp :size="16" />{{ t('grades.upgrade.cta') }}</button>
    </div>
    <button v-else type="button" class="btn btn-secondary btn-block" data-testid="upgrade-open" @click="pickerOpen = true"><ChevronsUp :size="18" />{{ t('grades.upgrade.ctaAny') }}</button>

    <BottomSheet :open="pickerOpen" :title="t('grades.upgrade.title')" @close="pickerOpen = false">
      <div class="grid max-h-[68dvh] gap-4 overflow-y-auto overscroll-contain pb-1">
        <section v-if="usual.length">
          <p class="eyebrow mb-2">{{ t('grades.upgrade.usual') }}</p>
          <div class="grid gap-2">
            <button v-for="k in usual" :key="k" type="button" class="card card-press flex items-center gap-3 p-3 text-start" @click="pick(k)">
              <span class="grid h-10 min-w-10 shrink-0 place-items-center rounded-xl bg-plate px-1.5 font-bold text-ink" dir="ltr">{{ categoryCode(k) }}</span>
              <span class="min-w-0 flex-1">
                <span class="clamp-2 font-bold">{{ CATEGORY_NAMES[k] }}</span>
                <span v-if="heldSet.has(k)" class="block text-xs text-muted">{{ t('grades.upgrade.alreadyHeld') }}</span>
              </span>
            </button>
          </div>
        </section>
        <section>
          <p class="eyebrow mb-2">{{ usual.length ? t('grades.upgrade.other') : t('grades.upgrade.all') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button v-for="k in others" :key="k" type="button" class="flex min-h-12 items-center gap-2 rounded-xl bg-paper px-3 py-2 text-start text-sm hover:bg-paper-2" @click="pick(k)">
              <span class="grid h-7 min-w-7 shrink-0 place-items-center rounded-md bg-surface px-1 text-xs font-bold shadow-[0_0_0_1px_var(--color-line)]" dir="ltr">{{ categoryCode(k) }}</span>
              <span class="clamp-2 min-w-0 flex-1 font-semibold leading-tight">{{ CATEGORY_NAMES[k] }}</span>
            </button>
          </div>
        </section>
      </div>
    </BottomSheet>
    <ConfirmSheet
      :open="!!target" :title="t('grades.upgrade.confirmTitle', { from: categoryCode(current), to: categoryCode(target ?? '') })" :text="confirmText"
      :confirm-label="t('grades.upgrade.confirm', { to: categoryCode(target ?? '') })" :busy="upgrading" @close="target = null" @confirm="upgrade"
    />
  </section>
</template>

<style scoped>
/* Each step draws the line back to the one before it, so the ladder reads in the page's direction. */
.step + .step::before {
  content: ''; position: absolute; top: 1.3125rem; inset-inline-end: 50%; inline-size: 100%; block-size: 2px;
  background: var(--color-line-2); border-radius: 2px;
}
.step.link-done::before { background: var(--color-brand); }
.node { transition: transform 320ms var(--ease-spring), background-color var(--dur); }
.node-done { background: var(--color-brand); color: #fff; }
.node-current { background: var(--color-plate); color: var(--color-ink); box-shadow: 0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-ink); transform: scale(1.06); }
.node-next { background: var(--color-surface); color: var(--color-ink-2); border: 2px dashed var(--color-line-2); }
.node-missing { background: var(--color-paper-2); color: var(--color-muted); }
button.node-next:hover { border-color: var(--color-ink-2); }
button.node-next:active { transform: scale(0.94); }
.tick { inset-inline-end: -0.375rem; box-shadow: 0 0 0 1.5px var(--color-brand); }
@media (prefers-reduced-motion: reduce) { .node { transition: none; } .node-current { transform: none; } }
</style>
