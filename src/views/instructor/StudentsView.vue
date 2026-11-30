<script setup lang="ts">
// The roster. Every student is a lane: how far along the road to the test, when the next lesson is,
// and whether they owe money. Filters answer the instructor's real questions in one tap.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Plus, Search, UserPlus, Link2, Award, CalendarClock, FileSpreadsheet } from '@lucide/vue'
import { accounts, activeInvitation, createInvitation, lessonsBetween, listStudents, readinessReport } from '@/lib/api'
import { locale, t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { formatIsraeliPhone } from '@/lib/phone'
import { CATEGORY_KEYS, CATEGORY_NAMES, LICENCE_CATEGORIES, STUDENT_STATUS, balanceLabel } from '@/lib/domain'
import { categoryCode } from '@/lib/grades'
import { addDaysKey, formatTime, lessonsCount, relativeDayLabel, todayKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import type { Invitation, Student } from '@/lib/supabase'
import StudentFormSheet from '@/components/instructor/StudentFormSheet.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import TopBar from '@/components/ui/TopBar.vue'
import JoinRequests from '@/components/pilot/JoinRequests.vue'
import ImportStudentsSheet from '@/components/pilot/ImportStudentsSheet.vue'
import SampleDataButton from '@/components/pilot/SampleDataButton.vue'
import { loadPhotos, photoUrl } from '@/lib/profile'

const auth = useAuthStore()
const route = useRoute()
const toast = useToast()
const today = todayKey()

const students = useAsync(() => 'i:students', listStudents)
const readiness = useAsync(() => 'i:readiness', readinessReport)
const money = useAsync(() => 'i:accounts', accounts)
const ahead = useAsync(() => `i:lessons:ahead:${today}`, () => lessonsBetween(today, addDaysKey(today, 45)))
// Photos: one signed-URL call for the whole roster, cached across screens.
watch(() => students.data.value, (list) => { if (list) void loadPhotos(list.map((x) => x.photo_path)) }, { immediate: true })
watch(() => students.error.value ?? readiness.error.value ?? money.error.value, (e) => e && toast.error(humanError(e)))

type Filter = 'all' | 'ready' | 'debt' | 'pending' | 'done'
const filter = ref<Filter>('all')
const cls = ref<string | null>(null)
const query = ref('')
const addOpen = ref(false)
const importOpen = ref(false)
const invite = ref<{ token: string; name: string | null; phone: string | null } | null>(null)
const welcome = ref(route.query.welcome === '1')

interface Row {
  s: Student
  done: number
  target: number
  ready: boolean
  balance: number
  next: string | null
}
const rows = computed<Row[]>(() => {
  const r = new Map((readiness.data.value ?? []).map((x) => [x.student_id, x]))
  const m = new Map((money.data.value ?? []).map((x) => [x.student_id, Number(x.balance)]))
  const next = new Map<string, string>()
  for (const l of ahead.data.value ?? []) if (l.status === 'scheduled' && new Date(l.ends_at) > new Date() && !next.has(l.student_id)) next.set(l.student_id, l.starts_at)
  return (students.data.value ?? []).map((s) => ({
    s,
    done: r.get(s.id)?.lessons_done ?? 0,
    target: r.get(s.id)?.target ?? s.target_lessons ?? auth.currentInstructor?.target_lessons ?? 28,
    ready: r.get(s.id)?.ready ?? false,
    balance: m.get(s.id) ?? 0,
    next: next.get(s.id) ?? null,
  }))
})
// Classes on the roster, in the usual order. The class row shows only when there is more than one.
const classes = computed(() => {
  const have = new Set(rows.value.map((x) => x.s.licence_category))
  return CATEGORY_KEYS.filter((k) => have.has(k))
})
watch(classes, (list) => { if (cls.value && !list.includes(cls.value as (typeof list)[number])) cls.value = null })
const inClass = computed(() => (cls.value ? rows.value.filter((x) => x.s.licence_category === cls.value) : rows.value))
const counts = computed(() => ({
  all: inClass.value.filter((x) => x.s.status === 'active').length,
  ready: inClass.value.filter((x) => x.ready && x.s.status === 'active').length,
  debt: inClass.value.filter((x) => x.balance < 0).length,
  pending: inClass.value.filter((x) => !x.s.profile_id && x.s.status === 'active').length,
  done: inClass.value.filter((x) => x.s.status !== 'active').length,
}))
const FILTER_KEYS: Filter[] = ['all', 'ready', 'debt', 'pending', 'done']
const subtitle = computed(() => {
  if (!counts.value.all) return undefined
  const active = t('students.subtitle.active', { count: counts.value.all })
  return counts.value.ready ? `${active} · ${t('students.subtitle.ready', { count: counts.value.ready })}` : active
})
const visible = computed(() => {
  const q = query.value.trim()
  const digits = q.replace(/\D/g, '')
  return inClass.value
    .filter((x) => {
      if (filter.value === 'all') return x.s.status === 'active'
      if (filter.value === 'ready') return x.ready && x.s.status === 'active'
      if (filter.value === 'debt') return x.balance < 0
      if (filter.value === 'pending') return !x.s.profile_id && x.s.status === 'active'
      return x.s.status !== 'active'
    })
    .filter((x) => !q || x.s.full_name.includes(q) || (!!digits && (x.s.phone ?? '').includes(digits)))
    // Nearest lesson first; students with nothing booked follow, by name.
    .sort((a, b) => (a.next ?? '9').localeCompare(b.next ?? '9') || a.s.full_name.localeCompare(b.s.full_name, locale.value))
})
const loading = computed(() => students.loading.value)

function onCreated(student: Student, invitation: Invitation) {
  invalidate('i:')
  invite.value = { token: invitation.token, name: student.full_name, phone: student.phone }
}
async function openGeneralInvite() {
  try {
    const inv = (await activeInvitation(null, auth.instructorId!)) ?? (await createInvitation(auth.instructorId!, null))
    invite.value = { token: inv.token, name: null, phone: null }
  } catch (e) { toast.error(humanError(e)) }
}
</script>

<template>
  <main class="screen">
    <TopBar :title="t('students.title')" :subtitle="subtitle">
      <template #end>
        <button v-if="auth.may('students')" type="button" class="btn btn-secondary btn-icon" :aria-label="t('import.open')" data-testid="import-open" @click="importOpen = true"><FileSpreadsheet :size="20" /></button>
        <button type="button" class="btn btn-secondary btn-icon" :aria-label="t('students.generalInvite')" @click="openGeneralInvite"><Link2 :size="20" /></button>
        <button v-if="auth.may('students')" type="button" class="btn btn-plate btn-icon" :aria-label="t('students.add')" @click="addOpen = true"><Plus :size="24" :stroke-width="2.6" /></button>
      </template>
    </TopBar>

    <div v-if="welcome" class="cockpit fade-up mb-5 p-5">
      <p class="relative text-2xl font-bold">{{ t('students.welcome.title') }}</p>
      <p class="relative mt-1 text-sm text-white/70">{{ t('students.welcome.text') }}</p>
      <div class="relative mt-4 flex flex-wrap gap-2">
        <button v-if="auth.may('students')" type="button" class="btn btn-plate btn-sm" @click="addOpen = true; welcome = false"><UserPlus :size="16" />{{ t('students.addMany') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="import-welcome" @click="importOpen = true; welcome = false"><FileSpreadsheet :size="16" />{{ t('import.fromExcel') }}</button>
      </div>
    </div>

    <!-- Join requests come from my own public page: mine, not the diary I may be running. -->
    <JoinRequests v-if="!auth.acting" class="mb-4" />

    <template v-if="rows.length">
      <label class="relative mb-3 block">
        <Search :size="18" class="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted" style="inset-inline-start: 0.95rem" />
        <input v-model="query" class="input ps-11" :placeholder="t('students.search.placeholder')" :aria-label="t('students.search.aria')" />
      </label>
      <div class="flex flex-wrap gap-1.5" :class="classes.length > 1 ? 'mb-2' : 'mb-4'" role="group" :aria-label="t('students.filters.aria')">
        <button
          v-for="f in FILTER_KEYS" :key="f" type="button" class="filter flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[0.8125rem] font-semibold"
          :class="filter === f ? 'bg-asphalt text-white' : 'bg-surface text-ink-2 shadow-[0_0_0_1px_var(--color-line)]'" :aria-pressed="filter === f" @click="filter = f"
        >
          {{ t(`students.filters.${f}`) }}
          <span v-if="counts[f]" class="num rounded-full px-1.5 text-[0.6875rem]" :class="filter === f ? 'bg-plate text-ink' : 'bg-paper-2'">{{ counts[f] }}</span>
        </button>
      </div>
      <!-- by class: only when the roster mixes classes -->
      <div v-if="classes.length > 1" class="mb-4 flex flex-wrap gap-1.5" role="group" :aria-label="t('students.filters.classAria')" data-testid="class-filter">
        <button
          type="button" class="filter rounded-full px-3 py-1.5 text-xs font-bold"
          :class="cls === null ? 'bg-plate text-ink' : 'bg-surface text-ink-2 shadow-[0_0_0_1px_var(--color-line)]'" :aria-pressed="cls === null" @click="cls = null"
        >
          {{ t('students.filters.allClasses') }}
        </button>
        <button
          v-for="k in classes" :key="k" type="button" class="filter rounded-full px-3 py-1.5 text-xs font-bold"
          :class="cls === k ? 'bg-plate text-ink' : 'bg-surface text-ink-2 shadow-[0_0_0_1px_var(--color-line)]'" :aria-pressed="cls === k" :aria-label="LICENCE_CATEGORIES[k]" :title="CATEGORY_NAMES[k]" @click="cls = cls === k ? null : k"
        >
          <bdi>{{ categoryCode(k) }}</bdi>
        </button>
      </div>
    </template>

    <div v-if="loading" class="grid gap-2" aria-busy="true"><div class="skeleton h-24" /><div class="skeleton h-24" /><div class="skeleton h-24" /></div>
    <div v-else-if="visible.length" class="stagger grid gap-2.5">
      <RouterLink v-for="x in visible" :key="x.s.id" :to="`/i/students/${x.s.id}`" class="card card-press block p-4" data-testid="student-row">
        <div class="flex items-start gap-3">
          <PlateAvatar :name="x.s.full_name" :size="46" :joined="!!x.s.profile_id" :photo="photoUrl(x.s.photo_path)" />
          <div class="min-w-0 flex-1">
            <div class="flex items-start gap-2">
              <p class="clamp-2 min-w-0 flex-1 text-[1.0625rem] font-bold leading-snug">{{ x.s.full_name }}</p>
              <span v-if="x.s.is_demo" class="tag tag-muted" :title="t('start.demo.tagAria')" data-testid="demo-tag">{{ t('start.demo.tag') }}</span>
              <span v-if="x.ready && x.s.status === 'active'" class="tag tag-plate"><Award :size="12" />{{ t('students.row.ready') }}</span>
              <span v-else-if="x.s.status !== 'active'" class="tag" :class="x.s.status === 'passed' ? 'tag-brand' : 'tag-muted'">{{ STUDENT_STATUS[x.s.status] }}</span>
              <span v-else-if="!x.s.profile_id" class="tag tag-amber">{{ t('students.row.notInApp') }}</span>
            </div>
            <p class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-muted" data-testid="student-class">
              <span class="grid h-5 min-w-5 place-items-center rounded bg-paper-2 px-1 text-[0.6875rem] font-bold text-ink" dir="ltr">{{ categoryCode(x.s.licence_category) }}</span>
              <span>{{ CATEGORY_NAMES[x.s.licence_category] }}</span>
              <span aria-hidden="true">·</span>
              <span v-if="x.s.phone" dir="ltr">{{ formatIsraeliPhone(x.s.phone) }}</span>
              <span v-else>{{ t('students.row.noPhone') }}</span>
            </p>
          </div>
        </div>
        <!-- the lane: lessons toward the test -->
        <div class="mt-3 flex items-center gap-3">
          <div class="lane-track relative h-2 flex-1 overflow-hidden rounded-full bg-paper-2" role="img" :aria-label="t('students.row.lane', { done: x.done, lessons: lessonsCount(x.target) })">
            <div class="lane-fill absolute inset-y-0 rounded-full" :class="x.done >= x.target ? 'bg-brand' : 'bg-plate'" :style="{ width: `${Math.min(100, (x.done / Math.max(1, x.target)) * 100)}%`, insetInlineStart: 0 }" />
          </div>
          <span class="num shrink-0 text-xs font-semibold text-ink-2" dir="ltr">{{ x.done }}/{{ x.target }}</span>
        </div>
        <div class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span class="flex items-center gap-1" :class="x.next ? 'font-semibold text-ink' : 'text-muted'"><CalendarClock :size="13" />{{ x.next ? `${relativeDayLabel(x.next)} · ${formatTime(x.next)}` : t('students.row.noLesson') }}</span>
          <span v-if="x.balance < 0" class="num font-semibold text-danger">{{ balanceLabel(x.balance).text }}</span>
          <span v-else-if="x.balance > 0" class="num text-brand-700">{{ balanceLabel(x.balance).text }}</span>
        </div>
      </RouterLink>
    </div>
    <EmptyState v-else-if="rows.length" :title="t('students.empty.filteredTitle')" :text="t('students.empty.filteredText')" />
    <EmptyState v-else-if="!welcome" :title="t('students.empty.title')" :text="t('students.empty.text')">
      <div class="flex flex-wrap justify-center gap-2">
        <button v-if="auth.may('students')" type="button" class="btn btn-plate btn-sm" @click="addOpen = true">{{ t('students.addMany') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-testid="import-empty" @click="importOpen = true"><FileSpreadsheet :size="16" />{{ t('import.fromExcel') }}</button>
        <SampleDataButton />
      </div>
    </EmptyState>

    <StudentFormSheet :open="addOpen" @close="addOpen = false" @created="onCreated" />
    <ImportStudentsSheet :open="importOpen" @close="importOpen = false" @done="invalidate('i:')" />
    <InviteSheet :open="!!invite" :token="invite?.token ?? null" :student-name="invite?.name" :student-phone="invite?.phone" @close="invite = null" />
  </main>
</template>

<style scoped>
/* Grows from the start edge in either direction: the width animates, the fill is pinned to inline-start. */
.lane-fill { animation: lane 900ms var(--ease-out-soft) both; }
@keyframes lane { from { width: 0; } }
.filter { transition: background-color var(--dur), color var(--dur), transform var(--dur-fast) var(--ease-spring); }
.filter:active { transform: scale(0.95); }
@media (prefers-reduced-motion: reduce) { .lane-fill { animation: none; } .filter { transition: none; } }
</style>
