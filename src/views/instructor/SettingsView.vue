<script setup lang="ts">
// Profile and prices, booking rules, weekly hours, blocked periods, the curriculum by vehicle track.
import TourEntry from '@/components/tour/TourEntry.vue'
import InstallCard from '@/components/device/InstallCard.vue'
import RegistryCard from '@/components/instructor/RegistryCard.vue'
import DevicePermissionsCard from '@/components/device/DevicePermissionsCard.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { t } from '@/i18n'
import { useRoute, useRouter } from 'vue-router'
import { LogOut, Link2, Trash2, Ban, Plus, Lock, CalendarCog, UserRound, Banknote, ListChecks, BellRing, IdCard, Smartphone, ShieldCheck } from '@lucide/vue'
import { priceUnpricedLessons, unpricedLessonsCount, deleteSkill, getMyBusiness, saveMyBusiness, listSkills, activeInvitation, createInvitation, listAvailability, removeBlockedTime, setAvailability, upcomingBlockedTimes, updateInstructorRules, updateProfile } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { SKILL_TRACKS, addTrackSkill, groupByTrack, type SkillTrack } from '@/lib/curriculum'
import { formatDayLong, formatTime, timeRange } from '@/lib/time'
import { formatIsraeliPhone, normalizeIsraeliPhone } from '@/lib/phone'
import { isValidIsraeliId, normalizeIsraeliId } from '@/lib/domain'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import type { BlockedTime, Skill } from '@/lib/supabase'
import TopBar from '@/components/ui/TopBar.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import WorkingHoursEditor, { type DayHours } from '@/components/instructor/WorkingHoursEditor.vue'
import BlockTimeSheet from '@/components/instructor/BlockTimeSheet.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import PreferencesCard from '@/components/platform/PreferencesCard.vue'
import PublicPageCard from '@/components/pilot/PublicPageCard.vue'
import AutoRemindersCard from '@/components/quick/AutoRemindersCard.vue'
import PrivacyCard from '@/components/pilot/PrivacyCard.vue'
import SectionTile from '@/components/ui/SectionTile.vue'
import { formatMoney } from '@/lib/domain'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

// Settings is a hub of categories; each opens on its own screen (/i/settings/<section>).
type Section = 'profile' | 'prices' | 'booking' | 'curriculum' | 'messages' | 'page' | 'app' | 'privacy'
const PERSONAL: Section[] = ['profile', 'page', 'app', 'privacy']
const section = computed(() => {
  const s = String(route.params.section ?? '') as Section
  return s && !(auth.acting && PERSONAL.includes(s)) ? s : null
})
const tiles = computed(() => {
  const price = Number(auth.currentInstructor?.lesson_price ?? 0)
  const r = auth.currentInstructor
  const all: { key: Section; icon: unknown; text?: string; tone?: 'muted' | 'danger' }[] = [
    { key: 'profile', icon: UserRound, text: auth.instructor?.business_name || undefined },
    { key: 'prices', icon: Banknote, text: price > 0 ? formatMoney(price) : t('settings.hub.noPrice'), tone: price > 0 ? 'muted' : 'danger' },
    { key: 'booking', icon: CalendarCog, text: r ? `${t('common.minutesShort', { n: r.lesson_minutes })} · ${t('settings.rules.days', { count: r.max_days_ahead })}` : undefined },
    { key: 'curriculum', icon: ListChecks, text: skills.value.length ? t('settings.hub.skills', { count: skills.value.length }) : undefined },
    { key: 'messages', icon: BellRing },
    { key: 'page', icon: IdCard },
    { key: 'app', icon: Smartphone },
    { key: 'privacy', icon: ShieldCheck },
  ]
  return all.filter((x) => !(auth.acting && PERSONAL.includes(x.key)))
})
const sectionTitle = computed(() => (section.value ? t(`settings.hub.${section.value}.title`) : t('settings.title')))
const toast = useToast()

const fullName = ref(auth.profile?.full_name ?? '')
const phone = ref(formatIsraeliPhone(auth.profile?.phone))
const businessName = ref(auth.instructor?.business_name ?? '')
// ח.פ / עוסק מורשה: private to the instructor (never on the instructor row students can read).
const businessId = ref('')
const businessVerified = ref(false)
const savedBusinessId = ref('')
const businessIdError = ref<string | null>(null)
// Prices, rules, hours, blocks and the curriculum belong to the diary on screen: the employee's while
// the owner runs it (auth.currentInstructor / auth.instructorId). The profile and the personal cards are mine.
const diary = auth.currentInstructor
const prices = ref({ lesson_price: Number(diary?.lesson_price ?? 0), test_price: Number(diary?.test_price ?? 0) })
// An employee does not set their own prices: the school does (the owner, acting for them, can).
const pricesLocked = computed(() => auth.employedAt !== null && !auth.acting)
// The school owner can turn an employee's own settings off; the database refuses the writes too.
const settingsLocked = computed(() => !auth.may('settings'))
const skills = ref<Skill[]>([])
const newSkill = ref('')
const newArea = ref('')
const newTrack = ref<SkillTrack>('all')
const skillGroups = computed(() => groupByTrack(skills.value))
// Picking a track suggests the area last used in it, so a new skill lands next to its siblings.
watch(newTrack, (track) => {
  const last = [...skills.value].reverse().find((k) => k.track === track)
  if (last) newArea.value = last.area
})
const rules = ref({
  lesson_minutes: diary?.lesson_minutes ?? 40,
  buffer_minutes: diary?.buffer_minutes ?? 0,
  min_notice_hours: diary?.min_notice_hours ?? 12,
  max_days_ahead: diary?.max_days_ahead ?? 21,
  cancel_notice_hours: diary?.cancel_notice_hours ?? 24,
  target_lessons: diary?.target_lessons ?? 28,
  max_per_day: diary?.max_per_day ?? null,
  max_per_week: diary?.max_per_week ?? null,
  allow_double: diary?.allow_double ?? true,
})
const days = ref<DayHours[]>(Array.from({ length: 7 }, (_, weekday) => ({ weekday, on: false, start: '08:00', end: '18:00' })))
const blocks = ref<BlockedTime[]>([])
const saving = ref<string | null>(null)
const blockOpen = ref(false)
const inviteToken = ref<string | null>(null)

async function load() {
  try {
    const [a, b, k] = await Promise.all([listAvailability(auth.instructorId!), upcomingBlockedTimes(auth.instructorId!), listSkills()])
    skills.value = k
    newArea.value = k[k.length - 1]?.area ?? ''
    for (const row of a) {
      const d = days.value[row.weekday]!
      d.on = true
      d.start = row.start_time.slice(0, 5)
      d.end = row.end_time.slice(0, 5)
    }
    blocks.value = b
  } catch (e) { toast.error(humanError(e)) }
}

async function run(key: string, fn: () => Promise<unknown>, done = t('common.status.saved')) {
  saving.value = key
  try { await fn(); if (done) toast.success(done) } catch (e) { toast.error(humanError(e)) } finally { saving.value = null }
}
async function loadBusiness() {
  if (auth.acting || !auth.userId) return
  const b = await getMyBusiness(auth.userId).catch(() => null)
  businessId.value = b?.business_id ?? ''
  savedBusinessId.value = businessId.value
  businessVerified.value = !!b?.verified_at
}
onMounted(loadBusiness)

const saveProfile = () => {
  const e164 = phone.value.trim() ? normalizeIsraeliPhone(phone.value) : null
  if (phone.value.trim() && !e164) return toast.error(t('settings.invalidPhone'))
  businessIdError.value = null
  const bid = businessId.value.trim()
  if (bid && !isValidIsraeliId(bid)) { businessIdError.value = t('settings.profile.businessIdInvalid'); return }
  return run('profile', async () => {
    await updateProfile(auth.userId!, { full_name: fullName.value.trim(), phone: e164 })
    await updateInstructorRules(auth.userId!, { business_name: businessName.value.trim() || null })
    await saveMyBusiness(auth.userId!, bid ? normalizeIsraeliId(bid) : null)
    await loadBusiness()
    await auth.loadContext()
  })
}
const savePrices = () => run('prices', async () => { await updateInstructorRules(auth.instructorId!, prices.value); await auth.loadContext(); await loadUnpriced() })
// Lessons recorded while the price was 0 carry no charge. Once a price exists, offer to apply it.
const unpriced = ref(0)
async function loadUnpriced() {
  if (pricesLocked.value || !(Number(auth.currentInstructor?.lesson_price ?? 0) > 0)) { unpriced.value = 0; return }
  unpriced.value = await unpricedLessonsCount().catch(() => 0)
}
onMounted(loadUnpriced)
const applyPrice = () => run('apply-price', async () => {
  const n = await priceUnpricedLessons()
  unpriced.value = 0
  toast.success(t('settings.prices.applied', { count: n }))
}, '')
async function addSkillRow() {
  const title = newSkill.value.trim()
  const area = newArea.value.trim() || t('settings.curriculum.generalArea')
  if (!title) return
  try {
    const sort = Math.max(0, ...skills.value.map((k) => k.sort)) + 10
    const row = await addTrackSkill(auth.instructorId!, newTrack.value, area, title, sort)
    skills.value = [...skills.value, row]
    newSkill.value = ''
  } catch (e) { toast.error(humanError(e)) }
}
async function removeSkill(id: string) {
  try { await deleteSkill(id); skills.value = skills.value.filter((k) => k.id !== id) } catch (e) { toast.error(humanError(e)) }
}
const saveRules = () => run('rules', async () => { await updateInstructorRules(auth.instructorId!, rules.value); await auth.loadContext() })
const saveHours = () => {
  const on = days.value.filter((d) => d.on)
  if (!on.length) return toast.error(t('settings.hours.needOne'))
  return run('hours', () => setAvailability(on.map((d) => ({ weekday: d.weekday, start: d.start, end: d.end }))))
}
async function unblock(b: BlockedTime) {
  try { await removeBlockedTime(b.id); blocks.value = blocks.value.filter((x) => x.id !== b.id); toast.success(t('calendar.blockRemoved')) } catch (e) { toast.error(humanError(e)) }
}
async function openInvite() {
  try {
    const inv = (await activeInvitation(null, auth.instructorId!)) ?? (await createInvitation(auth.instructorId!, null))
    inviteToken.value = inv.token
  } catch (e) { toast.error(humanError(e)) }
}
async function signOut() { await auth.signOut(); router.replace('/auth') }
onMounted(load)
</script>


<template>
  <main class="screen">
    <TopBar :title="sectionTitle" :back="section ? '/i/settings' : '/i/more'" />

    <!-- Running an employee's diary: these are their settings; my profile and personal cards wait in mine. -->
    <section v-if="auth.acting && !section" class="cockpit fade-up mb-6 flex items-start gap-3 p-4" data-testid="settings-acting">
      <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-plate text-ink"><CalendarCog :size="19" /></span>
      <span class="min-w-0 flex-1">
        <span class="block font-bold leading-snug">{{ t('team.settings.actingTitle', { name: auth.actingName }) }}</span>
        <span class="mt-1 block text-sm leading-relaxed text-white/65">{{ t('team.settings.actingText', { name: auth.actingName }) }}</span>
      </span>
    </section>

    <!-- the hub -->
    <template v-if="!section">
      <nav class="card fade-up mb-6 overflow-hidden" :aria-label="t('settings.title')" data-testid="settings-hub">
        <SectionTile
          v-for="x in tiles" :key="x.key" :to="`/i/settings/${x.key}`" :icon="x.icon as never" :title="t(`settings.hub.${x.key}.title`)"
          :text="x.text ?? t(`settings.hub.${x.key}.text`)" :tone="x.tone" :testid="`settings-tile-${x.key}`"
        />
      </nav>
      <section class="mb-7 grid gap-2">
        <button type="button" class="btn btn-secondary btn-block" @click="openInvite"><Link2 :size="18" />{{ t('settings.invite') }}</button>
        <button v-if="!auth.acting" type="button" class="btn btn-ghost btn-block" @click="signOut"><LogOut :size="18" />{{ t('settings.signOut') }}</button>
      </section>
    </template>

    <section v-if="section === 'profile'" class="mb-7">
      <h2 class="sr-only">{{ t('settings.profile.title') }}</h2>
      <div class="grid gap-3">
        <TextField v-model="fullName" :label="t('settings.profile.fullName')" />
        <TextField v-model="phone" :label="t('settings.profile.phone')" inputmode="tel" ltr placeholder="052-1234567" />
        <TextField v-model="businessName" :label="t('settings.profile.business')" :placeholder="t('settings.profile.businessPlaceholder')" />
        <TextField
          v-model="businessId" :label="t('settings.profile.businessId')" inputmode="numeric" ltr name="businessId" data-testid="business-id"
          :error="businessIdError" :hint="savedBusinessId && businessId.trim() === savedBusinessId ? (businessVerified ? t('settings.profile.businessIdVerified') : t('settings.profile.businessIdPending')) : t('settings.profile.businessIdHint')"
        />
        <button type="button" class="btn btn-secondary" :disabled="saving === 'profile'" @click="saveProfile"><Spinner v-if="saving === 'profile'" /><template v-else>{{ t('common.actions.save') }}</template></button>
      </div>
    </section>

    <RegistryCard v-if="section === 'profile'" class="mb-7" />

    <section v-if="section === 'prices'" id="prices" class="mb-7 scroll-mt-6">
      <h2 class="sr-only">{{ t('settings.prices.title') }}</h2>
      <p class="mb-3 text-sm text-muted">{{ pricesLocked ? t('team.employee.pricesHint') : t('settings.prices.hint') }}</p>
      <div class="grid grid-cols-2 gap-3">
        <div class="field"><label class="field-label" for="price-lesson">{{ t('settings.prices.lesson') }}</label><input id="price-lesson" v-model.number="prices.lesson_price" type="number" inputmode="decimal" min="0" class="input num" dir="ltr" style="text-align: start" :readonly="pricesLocked" :aria-readonly="pricesLocked" :class="{ locked: pricesLocked }" /></div>
        <div class="field"><label class="field-label" for="price-test">{{ t('settings.prices.test') }}</label><input id="price-test" v-model.number="prices.test_price" type="number" inputmode="decimal" min="0" class="input num" dir="ltr" style="text-align: start" :readonly="pricesLocked" :aria-readonly="pricesLocked" :class="{ locked: pricesLocked }" /></div>
      </div>
      <p v-if="pricesLocked" class="mt-3 flex items-center gap-2 rounded-xl bg-paper-2 px-3 py-2.5 text-sm font-semibold text-ink-2" data-testid="prices-locked">
        <Lock :size="15" class="shrink-0" /><span class="clamp-2">{{ t('team.employee.setBy', { school: auth.employedAt || t('team.employee.aSchool') }) }}</span>
      </p>
      <button v-else type="button" class="btn btn-secondary mt-3 w-full" :disabled="saving === 'prices'" @click="savePrices"><Spinner v-if="saving === 'prices'" /><template v-else>{{ t('settings.prices.save') }}</template></button>
      <div v-if="unpriced > 0" class="mt-3 rounded-2xl bg-amber-100 p-4" role="status" data-testid="unpriced-offer">
        <p class="text-sm font-semibold text-[#6b3d06]">{{ t('settings.prices.unpriced', { count: unpriced }) }}</p>
        <button type="button" class="btn btn-primary mt-3 w-full" :disabled="saving === 'apply-price'" data-testid="unpriced-apply" @click="applyPrice">
          <Spinner v-if="saving === 'apply-price'" /><template v-else>{{ t('settings.prices.apply') }}</template>
        </button>
      </div>
    </section>

    <template v-if="section === 'booking'">
    <p v-if="settingsLocked" class="mb-4 flex items-center gap-2 rounded-xl bg-paper-2 px-3 py-2.5 text-sm font-semibold text-ink-2" data-testid="settings-locked">
      <Lock :size="15" class="shrink-0" /><span class="clamp-2">{{ t('team.perms.settingsLocked', { school: auth.employedAt || t('team.employee.aSchool') }) }}</span>
    </p>
    <section class="mb-7" :inert="settingsLocked || undefined" :class="{ 'opacity-60': settingsLocked }">
      <h2 class="h2 mb-1">{{ t('settings.rules.title') }}</h2>
      <p class="mb-3 text-sm text-muted">{{ t('settings.rules.hint') }}</p>
      <div class="card divide-y divide-line">
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.lessonLength') }}</span><select v-model.number="rules.lesson_minutes" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="m in [30, 40, 45, 50, 60, 90]" :key="m" :value="m">{{ t('common.minutesShort', { n: m }) }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.buffer') }}</span><select v-model.number="rules.buffer_minutes" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="m in [0, 5, 10, 15, 20, 30]" :key="m" :value="m">{{ m ? t('common.minutesShort', { n: m }) : t('settings.rules.none') }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.minNotice') }}</span><select v-model.number="rules.min_notice_hours" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="h in [0, 2, 4, 6, 12, 24, 48]" :key="h" :value="h">{{ h ? t('settings.rules.hours', { count: h }) : t('settings.rules.none') }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.maxAhead') }}</span><select v-model.number="rules.max_days_ahead" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="d in [7, 14, 21, 30, 60]" :key="d" :value="d">{{ t('settings.rules.days', { count: d }) }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.target') }}<span class="block text-xs font-normal text-muted">{{ t('settings.rules.targetHint') }}</span></span><select v-model.number="rules.target_lessons" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="n in [20, 22, 24, 28, 30, 35, 40]" :key="n" :value="n">{{ n }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.cancelNotice') }}</span><select v-model.number="rules.cancel_notice_hours" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option v-for="h in [0, 6, 12, 24, 48]" :key="h" :value="h">{{ h ? t('settings.rules.hoursBefore', { count: h }) : t('settings.rules.always') }}</option></select></label>
      </div>
      <div class="card mt-3 divide-y divide-line">
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.maxPerDay') }}</span><select v-model="rules.max_per_day" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option :value="null">{{ t('settings.rules.unlimited') }}</option><option v-for="n in [1, 2, 3]" :key="n" :value="n">{{ n }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.maxPerWeek') }}</span><select v-model="rules.max_per_week" class="input h-10 w-auto min-w-28 max-w-full shrink-0"><option :value="null">{{ t('settings.rules.unlimited') }}</option><option v-for="n in [1, 2, 3, 4, 5, 6]" :key="n" :value="n">{{ n }}</option></select></label>
        <label class="row flex-wrap gap-y-2"><span class="min-w-[9rem] flex-1 text-sm font-semibold">{{ t('settings.rules.allowDouble') }}</span><input v-model="rules.allow_double" type="checkbox" class="h-5 w-5 accent-[var(--color-ink)]" /></label>
      </div>
      <button type="button" class="btn btn-secondary mt-3 w-full" :disabled="saving === 'rules'" @click="saveRules"><Spinner v-if="saving === 'rules'" /><template v-else>{{ t('settings.rules.save') }}</template></button>
    </section>

    <section class="mb-7" :inert="settingsLocked || undefined" :class="{ 'opacity-60': settingsLocked }">
      <h2 class="h2 mb-2">{{ t('settings.hours.title') }}</h2>
      <WorkingHoursEditor v-model="days" />
      <button type="button" class="btn btn-secondary mt-3 w-full" :disabled="saving === 'hours'" @click="saveHours"><Spinner v-if="saving === 'hours'" /><template v-else>{{ t('settings.hours.save') }}</template></button>
    </section>

    <section class="mb-7">
      <div class="mb-2 flex items-center justify-between">
        <h2 class="h2">{{ t('settings.blocks.title') }}</h2>
        <button type="button" class="btn btn-ghost btn-sm" @click="blockOpen = true"><Ban :size="16" />{{ t('settings.blocks.add') }}</button>
      </div>
      <div v-if="blocks.length" class="card divide-y divide-line">
        <div v-for="b in blocks" :key="b.id" class="row">
          <span class="flex-1 text-sm"><span class="font-semibold">{{ formatDayLong(b.starts_at) }}</span><br /><span class="text-muted"><span class="num">{{ timeRange(formatTime(b.starts_at), formatTime(b.ends_at)) }}</span><template v-if="b.reason"> · {{ b.reason }}</template></span></span>
          <button type="button" class="btn btn-ghost btn-sm" :aria-label="t('settings.blocks.remove')" @click="unblock(b)"><Trash2 :size="16" /></button>
        </div>
      </div>
      <p v-else class="text-sm text-muted">{{ t('settings.blocks.empty') }}</p>
    </section>
</template>

    <section v-if="section === 'curriculum'" class="mb-7">
      <h2 class="sr-only">{{ t('settings.curriculum.title') }}</h2>
      <p class="mb-3 text-sm text-muted">{{ t('settings.curriculum.hint') }}</p>
      <!-- one card per vehicle track; "every track" first, then car, motorcycle, heavy, bus, tractor -->
      <div v-for="g in skillGroups" :key="g.track" class="mb-3" :data-testid="`skills-${g.track}`">
        <p class="eyebrow mb-1.5">{{ t(`settings.tracks.${g.track}`) }} <span class="num font-medium">· {{ g.skills.length }}</span></p>
        <div class="card divide-y divide-line overflow-hidden">
          <div v-for="k in g.skills" :key="k.id" class="row min-h-12 py-2">
            <span class="min-w-0 flex-1"><span class="clamp-2 text-sm font-bold">{{ k.title }}</span><span class="block text-xs text-muted">{{ k.area }}</span></span>
            <button type="button" class="btn btn-ghost btn-sm px-2" :aria-label="t('settings.curriculum.remove', { title: k.title })" @click="removeSkill(k.id)"><Trash2 :size="15" /></button>
          </div>
        </div>
      </div>
      <p v-if="!skillGroups.length" class="text-sm text-muted">{{ t('settings.curriculum.empty') }}</p>
      <form class="card mt-3 grid gap-2 p-3" @submit.prevent="addSkillRow">
        <input v-model="newSkill" class="input" :placeholder="t('settings.curriculum.newSkill')" maxlength="80" :aria-label="t('settings.curriculum.newSkill')" />
        <input v-model="newArea" class="input" :placeholder="t('settings.curriculum.area')" maxlength="40" :aria-label="t('settings.curriculum.area')" />
        <div class="grid grid-cols-[1fr_auto] gap-2">
          <select v-model="newTrack" class="input" :aria-label="t('settings.curriculum.track')">
            <option v-for="tr in SKILL_TRACKS" :key="tr" :value="tr">{{ t(`settings.tracks.${tr}`) }}</option>
          </select>
          <button type="submit" class="btn btn-plate btn-icon" :aria-label="t('settings.curriculum.add')" :disabled="!newSkill.trim()"><Plus :size="20" /></button>
        </div>
      </form>
    </section>

    <AutoRemindersCard v-if="section === 'messages'" class="mb-7" />
    <PublicPageCard v-if="section === 'page'" class="mb-7" />
    <template v-if="section === 'app'">
      <PreferencesCard class="mb-7" />
      <TourEntry role="instructor" class="mb-7" />
      <InstallCard class="mb-7" />
      <DevicePermissionsCard class="mb-7" />
    </template>
    <PrivacyCard v-if="section === 'privacy'" class="mb-7" />

    <BlockTimeSheet :open="blockOpen" @close="blockOpen = false" @saved="load" />
    <InviteSheet :open="!!inviteToken" :token="inviteToken" @close="inviteToken = null" />
  </main>
</template>

<style scoped>
.locked { background: var(--color-paper-2); color: var(--color-ink-2); cursor: not-allowed; }
</style>
