<script setup lang="ts">
// The student's whole file, in eight tabs: overview, messages, lessons, goals, test requirements, money, documents, notes.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Phone, MessageCircle, MessageSquareText, Pencil, Link2, Plus, Trash2, Pin, MapPin, Award, Banknote, TriangleAlert } from '@lucide/vue'
import {
  activeInvitation, addNote, createInvitation, deleteNote, deleteStudent, deleteTransaction, getStudent, lessonsForStudent, listNotes,
  listTransactions, setLicensing, setSkillLevel, studentOverview, updateNote, type LessonWithStudent,
} from '@/lib/api'
import { t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { CATEGORY_NAMES, LESSON_KINDS, PAYMENT_METHODS, REQUIREMENTS, STUDENT_STATUS, TRANSACTION_KINDS, TRANSMISSIONS, ageOn, balanceLabel, formatMoney, licenceTrack, type LessonKind, type RequirementKey } from '@/lib/domain'
import { categoryCode } from '@/lib/grades'
import { formatDate, formatDayLong, formatDayShort, formatTime, lessonsCount, relativeDayLabel, todayKey } from '@/lib/time'
import { formatIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import SegTabs from '@/components/ui/SegTabs.vue'
import RoadTimeline, { type Stop } from '@/components/calendar/RoadTimeline.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import RequirementsList from '@/components/RequirementsList.vue'
import SkillsList from '@/components/SkillsList.vue'
import AgeGate from '@/components/AgeGate.vue'
import StudentFormSheet from '@/components/instructor/StudentFormSheet.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import LessonFormSheet from '@/components/instructor/LessonFormSheet.vue'
import LessonDetailSheet from '@/components/instructor/LessonDetailSheet.vue'
import PaymentSheet from '@/components/instructor/PaymentSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import StudentDocuments from '@/components/platform/StudentDocuments.vue'
import AssignStudent from '@/components/team/AssignStudent.vue'
import StudentLicences from '@/components/platform/StudentLicences.vue'
import TheorySummary from '@/components/platform/TheorySummary.vue'
import MessageThread from '@/components/messages/MessageThread.vue'
import QuickMessageSheet from '@/components/quick/QuickMessageSheet.vue'
import { dayDiff, type QuickContext } from '@/lib/quickMessages'
import { loadPhotos, photoUrl, type Restriction } from '@/lib/profile'
import { onMessages, unreadMessages } from '@/lib/messages'
import { languageName } from '@/lib/translate'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const id = String(route.params.id)
const key = `i:student:${id}`

type Tab = 'overview' | 'messages' | 'lessons' | 'skills' | 'test' | 'money' | 'docs' | 'notes'
const tab = ref<Tab>((route.query.tab as Tab) ?? 'overview')
watch(tab, (next) => router.replace({ query: next === 'overview' ? {} : { tab: next } }))

const student = useAsync(() => `${key}:record`, () => getStudent(id))
const overview = useAsync(() => `${key}:overview`, () => studentOverview(id))
const lessons = useAsync(() => `${key}:lessons`, () => lessonsForStudent(id))
const notes = useAsync(() => `${key}:notes`, () => listNotes(id))
const money = useAsync(() => `${key}:money`, () => listTransactions({ studentId: id }))
watch(() => student.error.value ?? overview.error.value, (e) => e && toast.error(humanError(e)))
watch(() => student.data.value, (s) => { if (s === null) router.replace('/i/students') })
const unread = useAsync(() => `messages:unread:${id}`, () => unreadMessages(auth.instructorId!, id))
watch(() => student.data.value?.photo_path, (p) => { if (p) void loadPhotos([p]) }, { immediate: true })
let unsubMessages: (() => void) | null = null
onMounted(() => { unsubMessages = onMessages(() => invalidate(`messages:unread:${id}`), id) })
onUnmounted(() => unsubMessages?.())
const restrictionLabel = (r: string) => t(`profile.restrictions.items.${r as Restriction}`)
const refresh = () => { invalidate(key); invalidate('i:lessons'); invalidate('i:accounts'); invalidate('i:readiness') }

const s = computed(() => student.data.value)
const o = computed(() => overview.data.value)
const now = new Date()
const upcoming = computed(() => (lessons.data.value ?? []).filter((l) => l.status === 'scheduled' && new Date(l.ends_at) >= now).reverse())
const past = computed(() => (lessons.data.value ?? []).filter((l) => new Date(l.ends_at) < now || l.status === 'cancelled'))
const toStop = (l: LessonWithStudent): Stop => ({
  id: l.id, startsAt: l.starts_at, endsAt: l.ends_at,
  title: `${LESSON_KINDS[l.kind as LessonKind]} · ${formatDayShort(l.starts_at)}`,
  subtitle: [l.vehicle?.name, l.result === 'pass' ? t('studentFile.result.pass') : l.result === 'fail' ? t('studentFile.result.fail') : null, l.summary].filter(Boolean).join(' · ') || undefined,
  status: l.status, highlight: l.kind === 'test',
})
const balance = computed(() => balanceLabel(o.value?.account.balance ?? 0))
const age = computed(() => ageOn(s.value?.birth_date, todayKey()))
const pinned = computed(() => (notes.data.value ?? []).filter((n) => n.pinned))
const lastLesson = computed(() => past.value.find((l) => l.status === 'scheduled' && l.kind === 'lesson') ?? null)
const openReqs = computed(() => (o.value?.requirements ?? []).filter((r) => !r.done).length)
// Gears are part of the licence for cars, trucks and buses only.
const gearsMatter = computed(() => !!s.value && ['car', 'heavy', 'bus'].includes(licenceTrack(s.value.licence_category)))
const testResult = (x: { result: string | null; starts_at: string }) => x.result === 'pass' ? t('studentFile.result.pass')
  : x.result === 'fail' ? t('studentFile.result.fail') : new Date(x.starts_at) > now ? t('studentFile.result.planned') : t('studentFile.result.awaiting')
const tabs = computed(() => [
  { key: 'overview' as const, label: t('studentFile.tabs.overview') },
  { key: 'messages' as const, label: t('messages.tab'), badge: tab.value === 'messages' ? 0 : unread.data.value },
  { key: 'lessons' as const, label: t('studentFile.tabs.lessons'), badge: upcoming.value.length },
  { key: 'skills' as const, label: t('studentFile.tabs.skills') },
  { key: 'test' as const, label: t('studentFile.tabs.test'), badge: openReqs.value },
  ...(auth.may('money') ? [{ key: 'money' as const, label: t('studentFile.tabs.money') }] : []),
  { key: 'docs' as const, label: t('studentFile.tabs.docs') },
  { key: 'notes' as const, label: t('studentFile.tabs.notes'), badge: notes.data.value?.length },
])

const editOpen = ref(false)
const inviteToken = ref<string | null>(null)
const addOpen = ref<LessonKind | null>(null)
const payOpen = ref(false)
const detail = ref<LessonWithStudent | null>(null)
const reschedule = ref<LessonWithStudent | null>(null)
const confirmDelete = ref(false)
// One-tap messages: a debt asks for payment first, a lesson today or tomorrow gets a reminder.
const quickOpen = ref(false)
const owed = computed(() => Math.max(0, -Number(o.value?.account.balance ?? 0)))
const quickContext = computed<QuickContext | null>(() => {
  if (owed.value > 0) return 'debt'
  const next = upcoming.value[0]
  if (next && dayDiff(next.starts_at) <= 1) return 'reminder'
  return null
})
const deleting = ref(false)
const reqBusy = ref<string | null>(null)
const newNote = ref('')

async function toggleRequirement(k: RequirementKey, date: string | null) {
  const column = REQUIREMENTS[k].column
  if (!column) return
  reqBusy.value = k
  try { await setLicensing(id, { [column]: date }); invalidate(`${key}:overview`); invalidate('i:readiness') }
  catch (e) { toast.error(humanError(e)) } finally { reqBusy.value = null }
}
async function setSkill(skillId: string, level: number) {
  // Move the gauge at once; the server follows.
  const item = o.value?.skills.find((x) => x.id === skillId)
  if (item) item.level = level
  try { await setSkillLevel(id, skillId, level) } catch (e) { toast.error(humanError(e)); invalidate(`${key}:overview`) }
}
async function saveNote() {
  const body = newNote.value.trim()
  if (!body) return
  try { await addNote(auth.instructorId!, id, body); newNote.value = ''; invalidate(`${key}:notes`) } catch (e) { toast.error(humanError(e)) }
}
async function togglePin(noteId: string, pinned: boolean) {
  try { await updateNote(noteId, { pinned: !pinned }); invalidate(`${key}:notes`) } catch (e) { toast.error(humanError(e)) }
}
async function removeNote(noteId: string) {
  try { await deleteNote(noteId); invalidate(`${key}:notes`) } catch (e) { toast.error(humanError(e)) }
}
async function removeTransaction(tid: string) {
  try { await deleteTransaction(tid); refresh() } catch (e) { toast.error(humanError(e)) }
}
async function openInvite() {
  try {
    const inv = (await activeInvitation(id, auth.instructorId!)) ?? (await createInvitation(auth.instructorId!, id))
    inviteToken.value = inv.token
  } catch (e) { toast.error(humanError(e)) }
}
async function remove() {
  deleting.value = true
  try { await deleteStudent(id); invalidate('i:'); toast.success(t('studentFile.remove.done')); router.replace('/i/students') }
  catch (e) { toast.error(humanError(e)) } finally { deleting.value = false }
}
</script>

<template>
  <main class="screen">
    <TopBar back="/i/students">
      <template #end><button type="button" class="btn btn-ghost btn-icon" :aria-label="t('common.actions.edit')" @click="editOpen = true"><Pencil :size="20" /></button></template>
    </TopBar>

    <div v-if="student.loading.value || !s" class="grid gap-3" aria-busy="true"><div class="skeleton h-20" /><div class="skeleton h-10 rounded-full" /><div class="skeleton h-40" /></div>
    <template v-else>
      <!-- The student's card: who, how far, what's next, what's owed, and the three things you do most. -->
      <section class="cockpit fade-up mb-5 p-5" data-testid="student-card">
        <div class="relative flex items-start gap-3.5">
          <PlateAvatar :name="s.full_name" :size="56" :joined="!!s.profile_id" :photo="photoUrl(s.photo_path)" />
          <div class="min-w-0 flex-1">
            <h1 class="clamp-2 text-2xl font-bold leading-tight">{{ s.full_name }}</h1>
            <p class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-white/60" data-testid="student-class">
              <span class="grid h-6 min-w-6 place-items-center rounded-md bg-plate px-1.5 text-xs font-bold text-ink" dir="ltr">{{ categoryCode(s.licence_category) }}</span>
              <span class="font-semibold text-white/85">{{ CATEGORY_NAMES[s.licence_category] }}</span>
              <template v-if="gearsMatter"><span aria-hidden="true">·</span><span>{{ TRANSMISSIONS[s.transmission] }}</span></template>
              <span v-if="s.status !== 'active'" class="tag bg-white/10 text-white">{{ STUDENT_STATUS[s.status] }}</span>
              <span v-else-if="!s.profile_id" class="tag bg-white/10 text-white">{{ t('studentFile.card.notInApp') }}</span>
              <span v-if="s.is_demo" class="tag bg-plate text-ink" :title="t('start.demo.tagAria')" data-testid="demo-tag">{{ t('start.demo.tag') }}</span>
            </p>
            <ul v-if="s.restrictions.length" class="mt-2 flex flex-wrap gap-1.5" :aria-label="t('profile.restrictions.aria')" data-testid="student-restrictions">
              <li v-for="r in s.restrictions" :key="r" class="tag" :class="r === 'automatic_only' || r === 'medical' ? 'bg-plate text-ink' : 'bg-white/10 text-white'">
                <TriangleAlert v-if="r === 'automatic_only' || r === 'medical'" :size="12" aria-hidden="true" />{{ restrictionLabel(r) }}
              </li>
            </ul>
          </div>
        </div>
        <div class="relative mt-4 flex items-center gap-4">
          <ProgressRing :value="o?.lessons_done ?? 0" :target="o?.target ?? 28" :size="116" :stroke="10" dark :label="t('studentFile.card.ringLabel')" />
          <dl class="min-w-0 flex-1 space-y-2.5 text-sm">
            <div>
              <dt class="text-[0.6875rem] font-semibold text-white/50">{{ o?.next_test_at ? t('studentFile.card.test') : t('studentFile.card.roadToTest') }}</dt>
              <dd class="font-semibold">
                <template v-if="o?.next_test_at">{{ relativeDayLabel(o.next_test_at) }} · {{ formatTime(o.next_test_at) }}</template>
                <template v-else-if="o?.ready">{{ t('studentFile.card.allDone') }}</template>
                <template v-else>{{ t('studentFile.card.missing', { count: openReqs }) }}</template>
              </dd>
            </div>
            <div>
              <dt class="text-[0.6875rem] font-semibold text-white/50">{{ t('studentFile.card.nextLesson') }}</dt>
              <dd class="font-semibold">{{ upcoming[0] ? `${relativeDayLabel(upcoming[0].starts_at)} · ${formatTime(upcoming[0].starts_at)}` : t('studentFile.card.notSet') }}</dd>
            </div>
            <div>
              <dt class="text-[0.6875rem] font-semibold text-white/50">{{ t('studentFile.card.account') }}</dt>
              <dd class="num font-semibold" :class="balance.tone === 'debt' ? 'text-[#ff8a85]' : balance.tone === 'credit' ? 'text-plate' : ''">{{ balance.text }}</dd>
            </div>
          </dl>
        </div>
        <div class="relative mt-4 grid grid-cols-4 gap-2">
          <a v-if="s.phone" :href="telHref(s.phone)" class="action"><Phone :size="18" />{{ t('common.actions.call') }}</a>
          <span v-else class="action opacity-40"><Phone :size="18" />{{ t('common.actions.call') }}</span>
          <a v-if="s.phone" :href="whatsappHref(s.phone)" target="_blank" rel="noopener" class="action"><MessageCircle :size="18" />{{ t('common.actions.whatsapp') }}</a>
          <button v-else-if="!s.profile_id" type="button" class="action" @click="openInvite"><Link2 :size="18" />{{ t('studentFile.card.invite') }}</button>
          <span v-else class="action opacity-40"><MessageCircle :size="18" />{{ t('common.actions.whatsapp') }}</span>
          <button type="button" class="action" :aria-label="t('quick.actionAria')" data-testid="quick-message-open" @click="quickOpen = true"><MessageSquareText :size="18" />{{ t('quick.action') }}</button>
          <button type="button" class="action action-plate" @click="o?.ready && !o.next_test_at ? (addOpen = 'test') : (addOpen = 'lesson')"><component :is="o?.ready && !o.next_test_at ? Award : Plus" :size="18" />{{ o?.ready && !o.next_test_at ? t('studentFile.card.bookTest') : t('studentFile.card.lesson') }}</button>
        </div>
        <button v-if="!s.profile_id && s.phone" type="button" class="relative mt-2 w-full rounded-xl py-2 text-sm font-semibold text-plate hover:bg-white/5" @click="openInvite"><Link2 :size="14" class="inline align-[-2px]" /> {{ t('studentFile.card.sendInvite') }}</button>
      </section>

      <SegTabs v-model="tab" :tabs="tabs" scroll class="mb-5" />

      <!-- ============ overview -->
      <div v-if="tab === 'overview'" :key="'overview'" class="grid gap-4">
        <!-- before the next lesson: what was pinned, and how the last one went -->
        <section v-if="pinned.length || lastLesson?.summary" class="fade-up-2 grid gap-2" data-testid="briefing">
          <div v-for="n in pinned" :key="n.id" class="flex gap-3 rounded-2xl bg-amber-100 p-4 text-sm">
            <Pin :size="16" class="mt-0.5 shrink-0 text-ink" />
            <p class="min-w-0 flex-1 whitespace-pre-line leading-relaxed">{{ n.body }}</p>
          </div>
          <button v-if="lastLesson?.summary" type="button" class="card card-press flex gap-3 p-4 text-start text-sm" @click="detail = lastLesson">
            <span class="min-w-0 flex-1">
              <span class="block text-xs font-bold text-muted">{{ t('studentFile.overview.lastLesson', { when: relativeDayLabel(lastLesson.starts_at) }) }}</span>
              <span class="mt-1 block leading-relaxed">{{ lastLesson.summary }}</span>
            </span>
          </button>
        </section>
        <section class="card fade-up-3 divide-y divide-line overflow-hidden text-sm">
          <div v-if="s.phone" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.phone') }}</span><a :href="telHref(s.phone)" class="num font-semibold" dir="ltr">{{ formatIsraeliPhone(s.phone) }}</a></div>
          <div v-if="s.id_number" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.idNumber') }}</span><span class="num" dir="ltr">{{ s.id_number }}</span></div>
          <div v-if="s.birth_date" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.birthDate') }}</span><span class="num">{{ formatDate(s.birth_date + 'T12:00:00') }}<template v-if="age !== null"> · {{ t('studentFile.overview.age', { age }) }}</template></span></div>
          <div v-if="s.address" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.address') }}</span><span>{{ s.address }}</span></div>
          <div v-if="s.pickup_location" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.pickup') }}</span><span class="flex items-center gap-1"><MapPin :size="14" />{{ s.pickup_location }}</span></div>
          <div v-if="s.email" class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.email') }}</span><span dir="ltr" class="min-w-0 break-all">{{ s.email }}</span></div>
          <div class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('profile.overview.spoken') }}</span><span>{{ languageName(s.spoken_language) }}</span></div>
          <div class="row min-h-12 py-2" data-testid="overview-restrictions">
            <span class="w-28 shrink-0 self-start pt-0.5 font-bold text-muted">{{ t('profile.overview.restrictions') }}</span>
            <span class="min-w-0 flex-1">
              <span>{{ s.restrictions.length ? s.restrictions.map(restrictionLabel).join(' · ') : t('profile.restrictions.none') }}</span>
              <span v-if="s.restrictions_note" class="mt-0.5 block whitespace-pre-line text-muted">{{ s.restrictions_note }}</span>
            </span>
          </div>
          <div class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.price') }}</span><span class="num">{{ formatMoney(s.lesson_price ?? auth.currentInstructor?.lesson_price) }}</span></div>
          <div class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.selfBooking') }}</span><span>{{ s.can_book ? t('studentFile.overview.open') : t('studentFile.overview.closed') }}</span></div>
          <div class="row min-h-12 py-2"><span class="w-28 shrink-0 font-bold text-muted">{{ t('studentFile.overview.since') }}</span><span class="num">{{ formatDate(s.created_at) }}</span></div>
        </section>

        <AssignStudent v-if="s" :student="s" @changed="refresh" />

        <button type="button" class="btn btn-ghost btn-block text-danger" @click="confirmDelete = true"><Trash2 :size="16" />{{ t('studentFile.remove.button') }}</button>
      </div>

      <!-- ============ messages -->
      <div v-else-if="tab === 'messages'" :key="'messages'">
        <MessageThread :student-id="s.id" :instructor-id="s.instructor_id" :counterpart-name="s.full_name" :counterpart-joined="!!s.profile_id" />
      </div>

      <!-- ============ lessons -->
      <div v-else-if="tab === 'lessons'" :key="'lessons'" class="grid min-w-0 grid-cols-1 gap-5">
        <div class="flex gap-2 flex-wrap">
          <button v-for="(label, k) in LESSON_KINDS" :key="k" type="button" class="btn btn-secondary btn-sm" @click="addOpen = k"><Plus :size="14" />{{ label }}</button>
        </div>
        <section v-if="upcoming.length">
          <h2 class="h2 mb-3">{{ t('studentFile.lessons.upcoming') }}</h2>
          <RoadTimeline :stops="upcoming.map(toStop)" @select="(st) => (detail = upcoming.find((l) => l.id === st.id) ?? null)" />
        </section>
        <section v-if="past.length">
          <h2 class="h2 mb-3">{{ t('studentFile.lessons.past') }} <span class="font-semibold text-muted">· {{ lessonsCount(o?.lessons_done ?? 0) }}</span></h2>
          <RoadTimeline :stops="past.map(toStop)" @select="(st) => (detail = past.find((l) => l.id === st.id) ?? null)" />
        </section>
        <p v-if="!upcoming.length && !past.length" class="rounded-2xl border border-dashed border-line-2 px-5 py-8 text-sm text-muted">{{ t('studentFile.lessons.empty') }}</p>
      </div>

      <!-- ============ skills -->
      <div v-else-if="tab === 'skills'" :key="'skills'">
        <p class="mb-4 text-sm text-muted">{{ t('studentFile.skills.hint') }}</p>
        <SkillsList v-if="o" :skills="o.skills" editable @set="setSkill" />
      </div>

      <!-- ============ test -->
      <div v-else-if="tab === 'test'" :key="'test'" class="grid gap-5">
        <div class="rounded-[1.25rem] p-4" :class="o?.ready ? 'bg-plate text-ink' : 'bg-asphalt text-white'">
          <p class="text-xs font-bold opacity-70">{{ t('studentFile.test.reportTitle') }}</p>
          <p class="mt-1 text-2xl font-bold">{{ o?.ready ? t('studentFile.test.ready') : t('studentFile.card.missing', { count: openReqs }) }}</p>
          <button v-if="o?.ready && !o.next_test_at" type="button" class="btn btn-sm mt-3 bg-ink text-white" @click="addOpen = 'test'"><Award :size="16" />{{ t('studentFile.card.bookTest') }}</button>
          <p v-else-if="o?.next_test_at" class="mt-1 text-sm font-bold">{{ t('studentFile.test.testAt', { day: formatDayLong(o.next_test_at), time: formatTime(o.next_test_at) }) }}</p>
        </div>
        <StudentLicences v-if="o && s" :student="s" :overview="o" @changed="refresh" />
        <RequirementsList v-if="o" :items="o.requirements" :lessons-done="o.lessons_done" :target="o.target" editable :busy-key="reqBusy" @toggle="toggleRequirement" />
        <AgeGate v-if="o" :min-age="o.min_age_test" :reached-on="o.test_age_date" />
        <TheorySummary v-if="s" :student-id="s.id" :category="s.licence_category" />
        <section v-if="o?.tests.length">
          <h2 class="h2 mb-2">{{ t('studentFile.test.testsTitle') }}</h2>
          <div class="card overflow-hidden">
            <button v-for="x in o.tests" :key="x.id" type="button" class="row w-full text-start" @click="detail = (lessons.data.value ?? []).find((l) => l.id === x.id) ?? null">
              <span class="tag" :class="x.kind === 'test' ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[x.kind] }}</span>
              <span class="num flex-1 font-bold">{{ formatDate(x.starts_at) }}<span v-if="x.licence_category !== o.licence_category" class="ms-1.5 text-xs font-semibold text-muted" dir="ltr">{{ categoryCode(x.licence_category) }}</span></span>
              <span class="tag" :class="x.result === 'pass' ? 'tag-brand' : x.result === 'fail' ? 'tag-danger' : 'tag-muted'">{{ testResult(x) }}</span>
            </button>
          </div>
        </section>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-secondary btn-sm" @click="addOpen = 'internal_test'"><Plus :size="14" />{{ LESSON_KINDS.internal_test }}</button>
          <button type="button" class="btn btn-secondary btn-sm" @click="addOpen = 'test'"><Plus :size="14" />{{ LESSON_KINDS.test }}</button>
        </div>
      </div>

      <!-- ============ money -->
      <div v-else-if="tab === 'money' && auth.may('money')" :key="'money'" class="grid gap-4">
        <section class="grid grid-cols-3 overflow-hidden rounded-[1.25rem] bg-asphalt text-center text-white" style="box-shadow: var(--shadow-ink)">
          <div class="px-2 py-4"><p class="num text-xl font-bold">{{ formatMoney(o?.account.charged) }}</p><p class="mt-0.5 text-[0.6875rem] font-bold text-white/55">{{ t('studentFile.money.charged') }}</p></div>
          <div class="border-x border-white/10 px-2 py-4"><p class="num text-xl font-bold">{{ formatMoney(o?.account.paid) }}</p><p class="mt-0.5 text-[0.6875rem] font-bold text-white/55">{{ t('studentFile.money.paid') }}</p></div>
          <div class="px-2 py-4"><p class="num text-xl font-bold" :class="balance.tone === 'debt' ? 'text-[#ff8a85]' : 'text-plate'">{{ formatMoney(Math.abs(Number(o?.account.balance ?? 0))) }}</p><p class="mt-0.5 text-[0.6875rem] font-bold text-white/55">{{ t(`studentFile.money.${balance.tone}`) }}</p></div>
        </section>
        <button type="button" class="btn btn-plate btn-lg btn-block" @click="payOpen = true"><Banknote :size="20" />{{ t('studentFile.money.record') }}</button>
        <div v-if="money.data.value?.length" class="card overflow-hidden">
          <div v-for="tx in money.data.value" :key="tx.id" class="row">
            <span class="min-w-0 flex-1">
              <span class="clamp-2 font-bold">{{ tx.title || TRANSACTION_KINDS[tx.kind] }}</span>
              <span class="block text-sm text-muted">{{ formatDate(tx.occurred_on + 'T12:00:00') }}<template v-if="tx.method"> · {{ PAYMENT_METHODS[tx.method] }}</template><template v-if="tx.title"> · {{ TRANSACTION_KINDS[tx.kind] }}</template></span>
            </span>
            <bdi class="num font-bold" :class="tx.kind === 'charge' ? 'text-danger' : 'text-brand'">{{ tx.kind === 'charge' ? '−' : '+' }}{{ formatMoney(tx.amount) }}</bdi>
            <button type="button" class="btn btn-ghost btn-sm px-2" :aria-label="t('studentFile.money.removeTx')" @click="removeTransaction(tx.id)"><Trash2 :size="15" /></button>
          </div>
        </div>
        <p class="text-xs text-muted">{{ t('studentFile.money.note') }}</p>
      </div>

      <!-- ============ documents and signatures -->
      <div v-else-if="tab === 'docs'" :key="'docs'">
        <!-- Documents are end-to-end encrypted for the instructor and the student: the school owner running the diary cannot open them. -->
        <section v-if="auth.acting" class="cockpit p-5" data-testid="docs-acting">
          <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ t('studentFile.tabs.docs') }}</p>
          <p class="mt-1.5 text-lg font-bold leading-snug">{{ t('team.docs.actingTitle', { name: auth.actingName }) }}</p>
          <p class="mt-1 text-sm leading-relaxed text-white/65">{{ t('team.docs.actingText', { name: auth.actingName }) }}</p>
        </section>
        <StudentDocuments v-else-if="s" :student="s" />
      </div>

      <!-- ============ notes -->
      <div v-else :key="'notes'" class="grid gap-4">
        <form class="flex gap-2" @submit.prevent="saveNote">
          <input v-model="newNote" class="input" :placeholder="t('studentFile.notes.placeholder')" maxlength="4000" :aria-label="t('studentFile.notes.aria')" />
          <button type="submit" class="btn btn-plate shrink-0" :disabled="!newNote.trim()">{{ t('common.actions.add') }}</button>
        </form>
        <ul v-if="notes.data.value?.length" class="stagger grid gap-2">
          <li v-for="n in notes.data.value" :key="n.id" class="card p-4" :class="n.pinned ? 'border-s-4 border-plate' : ''">
            <p class="whitespace-pre-wrap leading-relaxed">{{ n.body }}</p>
            <div class="mt-2 flex items-center gap-1 text-xs text-muted">
              <span class="flex-1">{{ formatDate(n.created_at) }}<template v-if="n.lesson_id"> · {{ t('studentFile.notes.fromLesson') }}</template></span>
              <button type="button" class="btn btn-ghost btn-sm px-2" :aria-label="n.pinned ? t('studentFile.notes.unpin') : t('studentFile.notes.pin')" :aria-pressed="n.pinned" @click="togglePin(n.id, n.pinned)"><Pin :size="15" :class="n.pinned ? 'text-ink' : ''" /></button>
              <button type="button" class="btn btn-ghost btn-sm px-2" :aria-label="t('studentFile.notes.delete')" @click="removeNote(n.id)"><Trash2 :size="15" /></button>
            </div>
          </li>
        </ul>
        <p v-else class="rounded-2xl border border-dashed border-line-2 px-5 py-8 text-sm text-muted">{{ t('studentFile.notes.empty') }}</p>
      </div>
    </template>

    <StudentFormSheet :open="editOpen" :student="s" @close="editOpen = false" @updated="refresh" />
    <InviteSheet :open="!!inviteToken" :token="inviteToken" :student-name="s?.full_name" :student-phone="s?.phone" @close="inviteToken = null" />
    <LessonFormSheet :open="!!addOpen" :student-id="id" :kind="addOpen" @close="addOpen = null" @saved="refresh" />
    <LessonFormSheet :open="!!reschedule" :lesson="reschedule" @close="reschedule = null" @saved="refresh" />
    <LessonDetailSheet :open="!!detail" :lesson="detail" @close="detail = null" @changed="refresh" @reschedule="(l) => { detail = null; reschedule = l }" />
    <QuickMessageSheet :open="quickOpen" :student="s ?? null" :lesson="upcoming[0] ?? null" :context="quickContext" :amount="owed" @close="quickOpen = false" />
    <PaymentSheet :open="payOpen" :student-id="id" :suggested="balance.tone === 'debt' ? Math.abs(Number(o?.account.balance ?? 0)) : null" @close="payOpen = false" @saved="refresh" />
    <ConfirmSheet :open="confirmDelete" :title="t('studentFile.remove.title', { name: s?.full_name ?? '' })" :text="t('studentFile.remove.text')" :confirm-label="t('studentFile.remove.confirm')" danger :busy="deleting" @close="confirmDelete = false" @confirm="remove" />
  </main>
</template>

<style scoped>
.action { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.3rem; min-height: 3.6rem; min-width: 0; padding: 0.375rem 0.125rem; border-radius: 1rem; background: rgb(255 255 255 / 0.08); color: #fff; font-size: 0.75rem; font-weight: 600; line-height: 1.15; text-align: center; hyphens: auto; transition: background-color var(--dur), transform var(--dur-fast) var(--ease-spring); }
.action:hover { background: rgb(255 255 255 / 0.14); }
.action:active { transform: scale(0.95); }
.action-plate { background: var(--color-plate); color: var(--color-ink); }
.action-plate:hover { background: var(--color-plate-2); }
@media (prefers-reduced-motion: reduce) { .action { transition: none; } }
</style>
