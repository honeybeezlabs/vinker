<script setup lang="ts">
// The new instructor's first steps, as an instrument panel: a gauge, a lane with one segment per step,
// and seven rows, each one tap from getting done. Every step reads real rows under RLS
// (src/lib/startData.ts); sample students never tick a step. All done → a small "all set" chip.
// Hidden for good once dismissed (per account, on this device).
import { computed, onMounted, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CalendarPlus, Check, ChevronLeft, Clock, Flag, Globe, KeyRound, Link2, UserPlus, X } from '@lucide/vue'
import { t } from '@/i18n'
import { activeInvitation, createInvitation, listAvailability, setAvailability } from '@/lib/api'
import { startFacts } from '@/lib/startData'
import { EMPTY_FACTS, actionFor, cardMode, deriveSteps, dismissKey, invitedKey, offerDemo, summarize, type StepKey } from '@/lib/gettingStarted'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import type { Invitation, Student } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import Spinner from '@/components/ui/Spinner.vue'
import WorkingHoursEditor, { type DayHours } from '@/components/instructor/WorkingHoursEditor.vue'
import VehicleFormSheet from '@/components/instructor/VehicleFormSheet.vue'
import StudentFormSheet from '@/components/instructor/StudentFormSheet.vue'
import LessonFormSheet from '@/components/instructor/LessonFormSheet.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import DocKeyGate from '@/components/platform/DocKeyGate.vue'
import SampleDataButton from './SampleDataButton.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const toast = useToast()
const uid = computed(() => auth.userId ?? '')

const flag = (key: string) => { try { return localStorage.getItem(key) === '1' } catch { return false } }
const setFlag = (key: string) => { try { localStorage.setItem(key, '1') } catch { /* private mode: the card just shows again */ } }
const dismissed = ref(!!uid.value && flag(dismissKey(uid.value)))
const invitedHere = ref(!!uid.value && flag(invitedKey(uid.value)))
// Straight from onboarding: say so, once.
const celebrating = ref(route.query.welcome === '1')
if (celebrating.value) dismissed.value = false

const facts = useAsync(
  () => `i:start:facts:${uid.value}`,
  () => (dismissed.value || !uid.value ? Promise.resolve(null) : startFacts(uid.value, invitedHere.value)),
)
watch(() => facts.error.value, (e) => e && toast.error(humanError(e)))
const f = computed(() => facts.data.value ?? EMPTY_FACTS)
const steps = computed(() => deriveSteps(f.value))
const summary = computed(() => summarize(steps.value))
const mode = computed(() => (facts.data.value === null ? 'hidden' : cardMode(summary.value, dismissed.value)))
const left = computed(() => summary.value.total - summary.value.done)

onMounted(() => {
  if (!celebrating.value) return
  const query = Object.fromEntries(Object.entries(route.query).filter(([k]) => k !== 'welcome'))
  void router.replace({ query })
})

const ICONS: Record<StepKey, Component> = {
  hours: Clock, vehicle: VehicleKindIcon, student: UserPlus, invite: Link2, lesson: CalendarPlus, page: Globe, docs: KeyRound,
}
const hint = (key: StepKey) => (key === 'lesson' && !f.value.students ? t('start.needsStudent') : t(`start.steps.${key}.text`))

// ---- one tap to the right place
type Sheet = 'hours' | 'vehicle' | 'student' | 'lesson' | 'docs'
const sheet = ref<Sheet | null>(null)
const invite = ref<{ token: string; name: string | null; phone: string | null } | null>(null)
const refresh = () => invalidate('i:start')

function markInvited() {
  if (!uid.value) return
  setFlag(invitedKey(uid.value))
  invitedHere.value = true
}

async function go(key: StepKey) {
  const target = actionFor(key, f.value)
  if (target === 'page') { void router.push({ path: '/i/settings', hash: '#public-page' }); return }
  if (target === 'invite') { await openInvite(); return }
  if (target === 'hours') await loadHours()
  sheet.value = target
}

async function openInvite() {
  try {
    const inv = (await activeInvitation(null, uid.value)) ?? (await createInvitation(uid.value, null))
    invite.value = { token: inv.token, name: null, phone: null }
    markInvited()
  } catch (e) { toast.error(humanError(e)) }
}
function onStudent(student: Student, invitation: Invitation) {
  sheet.value = null
  invalidate('i:')
  invite.value = { token: invitation.token, name: student.full_name, phone: student.phone }
  markInvited()
}
function closeInvite() {
  invite.value = null
  refresh()
}

// working hours, edited in place
const days = ref<DayHours[]>([])
const savingHours = ref(false)
async function loadHours() {
  const fresh = Array.from({ length: 7 }, (_, weekday) => ({ weekday, on: false, start: '08:00', end: '18:00' }))
  try {
    for (const row of await listAvailability(uid.value)) fresh[row.weekday] = { weekday: row.weekday, on: true, start: row.start_time.slice(0, 5), end: row.end_time.slice(0, 5) }
  } catch (e) { toast.error(humanError(e)) }
  days.value = fresh
}
async function saveHours() {
  const on = days.value.filter((d) => d.on)
  if (!on.length) { toast.error(t('start.hours.needOne')); return }
  savingHours.value = true
  try {
    await setAvailability(on.map((d) => ({ weekday: d.weekday, start: d.start, end: d.end })))
    toast.success(t('start.hours.saved'))
    sheet.value = null
    refresh()
  } catch (e) { toast.error(humanError(e)) } finally { savingHours.value = false }
}

function closeDocs() {
  sheet.value = null
  refresh()
}

function dismiss() {
  if (uid.value) setFlag(dismissKey(uid.value))
  dismissed.value = true
  celebrating.value = false
}
</script>

<template>
  <div v-if="!dismissed && (mode !== 'hidden' || facts.loading.value)">
    <div v-if="facts.loading.value" class="skeleton h-44 rounded-[1.75rem]" aria-busy="true" />

    <!-- everything done: a small chip, dismissible -->
    <div v-else-if="mode === 'chip' && !celebrating" class="fade-up flex">
      <p class="inline-flex items-center gap-2 rounded-full bg-brand-50 py-1 pe-1 ps-3 text-sm font-bold text-brand-700 shadow-[0_0_0_1px_var(--color-brand-100)]" data-testid="start-done">
        <Check :size="15" :stroke-width="3" />
        <span>{{ t('start.chip') }}</span>
        <span class="num font-semibold opacity-70" dir="ltr">{{ summary.done }}/{{ summary.total }}</span>
        <button type="button" class="grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-brand-100" :aria-label="t('start.chipDismiss')" data-testid="start-dismiss" @click="dismiss"><X :size="15" /></button>
      </p>
    </div>

    <section v-else class="cockpit fade-up p-5" :aria-label="t('start.aria')" data-testid="getting-started">
      <div class="relative flex items-start gap-3">
        <div class="min-w-0 flex-1">
          <p class="flex items-center gap-1.5 text-[0.6875rem] font-bold tracking-wide text-plate"><Flag :size="13" />{{ t('start.eyebrow') }}</p>
          <h2 class="mt-1.5 flex items-center gap-2 text-2xl font-bold leading-tight">
            <span v-if="celebrating" class="stamp grid h-8 w-8 shrink-0 place-items-center rounded-full bg-plate text-ink" aria-hidden="true"><Check :size="18" :stroke-width="3" /></span>
            <span class="min-w-0">{{ celebrating ? t('start.celebrate.title') : t('start.title') }}</span>
          </h2>
          <p class="mt-1 text-sm leading-snug text-white/65">{{ celebrating ? t('start.celebrate.text') : t('start.left', { count: left }) }}</p>
        </div>
        <ProgressRing class="shrink-0" :value="summary.done" :target="summary.total" :size="92" :stroke="8" dark :label="t('start.gaugeLabel')" />
      </div>

      <!-- the lane: one segment per step, green when done, yellow for the next one -->
      <div class="relative mt-4 grid grid-cols-7 gap-1" role="img" :aria-label="t('start.progressAria', { done: summary.done, total: summary.total })">
        <span v-for="s in steps" :key="s.key" class="seg h-1.5 rounded-full" :class="s.done ? 'bg-brand' : s.key === summary.next ? 'bg-plate' : 'bg-white/10'" />
      </div>

      <ol class="relative mt-4 grid gap-1">
        <li v-for="s in steps" :key="s.key">
          <button
            type="button" class="step flex w-full items-center gap-3 rounded-2xl px-2.5 py-2.5 text-start"
            :class="s.key === summary.next ? 'bg-white/10' : ''" :data-testid="`start-step-${s.key}`" @click="go(s.key)"
          >
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full" :class="s.done ? 'bg-brand text-white' : s.key === summary.next ? 'bg-plate text-ink' : 'bg-white/10 text-white/75'">
              <Check v-if="s.done" :size="17" :stroke-width="3" />
              <component :is="ICONS[s.key]" v-else :size="17" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block font-bold leading-snug" :class="s.done ? 'text-white/50' : ''">{{ t(`start.steps.${s.key}.title`) }}</span>
              <span v-if="!s.done" class="block text-[0.8125rem] leading-snug text-white/60">{{ hint(s.key) }}</span>
              <span class="sr-only">{{ s.done ? t('start.done') : s.key === summary.next ? t('start.next') : '' }}</span>
            </span>
            <ChevronLeft :size="18" class="dir-icon shrink-0" :class="s.done ? 'text-white/20' : 'text-white/45'" />
          </button>
        </li>
      </ol>

      <div v-if="offerDemo(f)" class="relative mt-4 rounded-2xl border border-dashed border-white/20 p-4">
        <p class="font-bold">{{ t('start.demo.offerTitle') }}</p>
        <p class="mt-0.5 text-sm leading-snug text-white/65">{{ t('start.demo.offerText') }}</p>
        <SampleDataButton variant="plate" class="mt-3" />
      </div>

      <div class="relative mt-3 flex justify-end">
        <button type="button" class="btn btn-sm bg-transparent text-white/55 hover:bg-white/10 hover:text-white" data-testid="start-dismiss" @click="dismiss">{{ t('start.hide') }}</button>
      </div>
    </section>

    <BottomSheet :open="sheet === 'hours'" :title="t('start.hours.title')" @close="sheet = null">
      <WorkingHoursEditor v-model="days" />
      <button type="button" class="btn btn-plate btn-lg btn-block mt-4" :disabled="savingHours" @click="saveHours">
        <Spinner v-if="savingHours" /><template v-else>{{ t('start.hours.save') }}</template>
      </button>
    </BottomSheet>

    <BottomSheet :open="sheet === 'docs'" :title="t('start.docs.title')" @close="closeDocs">
      <DocKeyGate role="instructor">
        <div class="card flex items-start gap-3 p-4">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white"><Check :size="18" :stroke-width="3" /></span>
          <p class="text-sm leading-relaxed text-ink-2">{{ t('start.docs.ready') }}</p>
        </div>
        <button type="button" class="btn btn-primary btn-block mt-4" @click="closeDocs">{{ t('start.docs.close') }}</button>
      </DocKeyGate>
    </BottomSheet>

    <VehicleFormSheet :open="sheet === 'vehicle'" @close="sheet = null" @saved="invalidate('i:')" />
    <StudentFormSheet :open="sheet === 'student'" @close="sheet = null" @created="onStudent" />
    <LessonFormSheet :open="sheet === 'lesson'" @close="sheet = null" @saved="invalidate('i:')" />
    <InviteSheet :open="!!invite" :token="invite?.token ?? null" :student-name="invite?.name" :student-phone="invite?.phone" @close="closeInvite" />
  </div>
</template>

<style scoped>
.step { transition: background-color var(--dur-fast), transform var(--dur-fast) var(--ease-out-soft); }
.step:hover { background-color: rgb(255 255 255 / 0.06); }
.step:active { transform: scale(0.985); }
.seg { transition: background-color var(--dur-slow); }
/* The one celebration: a plate-yellow check lands with a spring and sends out a single ring. */
.stamp { position: relative; animation: stamp 620ms var(--ease-spring) 250ms both; }
.stamp::after {
  content: ''; position: absolute; inset: 0; border-radius: 999px; box-shadow: 0 0 0 0 rgb(255 212 59 / 0.6);
  animation: ring 900ms var(--ease-out-soft) 600ms both;
}
@keyframes stamp { from { transform: scale(0.2) rotate(-25deg); opacity: 0; } }
@keyframes ring { to { box-shadow: 0 0 0 14px rgb(255 212 59 / 0); } }
@media (prefers-reduced-motion: reduce) {
  .stamp, .stamp::after { animation: none; }
  .step, .seg { transition: none; }
}
</style>
