<script setup lang="ts">
// Everything that is not the daily road: vehicles, school, money, reports, settings, and the pilot's feedback line.
import { computed, h, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Banknote, ChartNoAxesColumn, Settings, Bell, ChevronLeft, LogOut, Link2, School, MessageSquareHeart, UsersRound, BriefcaseBusiness, IdCard } from '@lucide/vue'
import { t } from '@/i18n'
import { accounts, listVehicles } from '@/lib/api'
import { schoolOverview } from '@/lib/platform'
import { formatMoney } from '@/lib/domain'
import { todayKey } from '@/lib/time'
import { worstDoc } from '@/lib/vehicleDocs'
import { useAuthStore } from '@/stores/auth'
import { useAsync } from '@/composables/useAsync'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import FeedbackSheet from '@/components/pilot/FeedbackSheet.vue'
import TeamSwitcher from '@/components/team/TeamSwitcher.vue'

const auth = useAuthStore()
const router = useRouter()
const vehicles = useAsync(() => 'i:vehicles', listVehicles)
const money = useAsync(() => 'i:accounts', accounts)
const school = useAsync(() => 'i:school', schoolOverview)

// RLS also returns the school's shared vehicles; the count here is only mine.
const myVehicles = computed(() => (vehicles.data.value ?? []).filter((v) => v.instructor_id === auth.instructorId))
const vehicleHint = computed(() => {
  const list = myVehicles.value
  const urgent = list.filter((v) => v.active && worstDoc(v, todayKey())).length
  if (urgent) return { text: t('more.vehicles.urgent', { count: urgent }), tone: 'danger' }
  return { text: list.length ? t('more.vehicles.count', { count: list.length }) : t('more.vehicles.none'), tone: 'muted' }
})
// The kind the instructor teaches on most; a neutral gauge when there is none yet.
const vehicleIcon = computed(() => {
  const kinds = myVehicles.value.filter((v) => v.active).map((v) => v.kind)
  const top = kinds.sort((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0] ?? null
  return () => h(VehicleKindIcon, { kind: top, size: 21 })
})
const debt = computed(() => (money.data.value ?? []).reduce((n, a) => (Number(a.balance) < 0 ? n - Number(a.balance) : n), 0))
const items = computed(() => [
  { to: '/i/vehicles', icon: vehicleIcon.value, title: t('more.vehicles.title'), text: vehicleHint.value.text, tone: vehicleHint.value.tone },
  ...(auth.isTeamOwner ? [{ to: '/i/team', icon: UsersRound, title: t('team.day.entry.title'), text: t('team.day.entry.text'), tone: 'muted' }] : []),
  { to: '/i/school', icon: School, title: school.data.value?.name ?? t('more.school.title'), text: school.data.value ? t('more.school.members', { count: school.data.value.members?.length ?? 1 }) : t('more.school.text'), tone: 'muted' },
  ...(auth.may('money') ? [{ to: '/i/finance', icon: Banknote, title: t('more.finance.title'), text: debt.value ? t('more.finance.owed', { amount: formatMoney(debt.value) }) : t('more.finance.text'), tone: debt.value ? 'danger' : 'muted' }] : []),
  ...(!auth.acting ? [{ to: '/i/page', icon: IdCard, title: t('builder.entryEdit'), text: t('builder.entryHint'), tone: 'muted' }] : []),
  { to: '/i/reports', icon: ChartNoAxesColumn, title: t('more.reports.title'), text: t('more.reports.text'), tone: 'muted' },
  { to: '/i/notifications', icon: Bell, title: t('more.notifications.title'), text: t('more.notifications.text'), tone: 'muted' },
  { to: '/i/settings', icon: Settings, title: t('more.settings.title'), text: t('more.settings.text'), tone: 'muted' },
])
const feedbackOpen = ref(false)
async function signOut() { await auth.signOut(); router.replace('/auth') }
</script>

<template>
  <main class="screen">
    <header class="fade-up mb-6 flex items-center gap-4">
      <PlateAvatar :name="auth.profile?.full_name || '?'" :size="60" joined />
      <div class="min-w-0 flex-1">
        <h1 class="h1 clamp-2">{{ auth.profile?.full_name }}</h1>
        <p class="clamp-2 text-sm text-muted">{{ auth.instructor?.business_name || t('more.role') }}</p>
        <p v-if="auth.employedAt !== null" class="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2" data-testid="employed-at">
          <BriefcaseBusiness :size="15" class="shrink-0" /><span class="clamp-2">{{ t('team.employee.at', { school: auth.employedAt || t('team.employee.aSchool') }) }}</span>
        </p>
      </div>
      <button type="button" class="pilot-pill shrink-0 self-start" :aria-label="t('pilot.pillLabel')" data-testid="pilot-pill" @click="feedbackOpen = true">
        <span class="pilot-dot" aria-hidden="true" />{{ t('pilot.pill') }}
      </button>
    </header>

    <!-- The owner of a team: switch whose diary every screen shows. -->
    <TeamSwitcher v-if="auth.isTeamOwner" block class="fade-up mb-4" />

    <nav class="stagger grid gap-2" :aria-label="t('more.nav')">
      <RouterLink v-for="i in items" :key="i.to" :to="i.to" class="card card-press flex items-center gap-4 p-4">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-asphalt text-plate"><component :is="i.icon" :size="21" /></span>
        <span class="min-w-0 flex-1">
          <span class="clamp-2 text-lg font-bold leading-tight">{{ i.title }}</span>
          <span class="clamp-2 text-sm" :class="i.tone === 'danger' ? 'font-bold text-danger' : 'text-muted'">{{ i.text }}</span>
        </span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
      </RouterLink>
      <button type="button" class="card card-press flex items-center gap-4 p-4 text-start" data-testid="feedback-entry" @click="feedbackOpen = true">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-plate text-ink"><MessageSquareHeart :size="21" /></span>
        <span class="min-w-0 flex-1">
          <span class="clamp-2 text-lg font-bold leading-tight">{{ t('pilot.entry.title') }}</span>
          <span class="clamp-2 text-sm text-muted">{{ t('pilot.entry.text') }}</span>
        </span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
      </button>
    </nav>

    <div class="mt-6 grid gap-2">
      <RouterLink to="/i/students" class="btn btn-secondary btn-block"><Link2 :size="18" />{{ t('more.inviteStudents') }}</RouterLink>
      <button type="button" class="btn btn-ghost btn-block" @click="signOut"><LogOut :size="18" />{{ t('more.signOut') }}</button>
    </div>

    <FeedbackSheet :open="feedbackOpen" @close="feedbackOpen = false" />
  </main>
</template>

<style scoped>
.pilot-pill {
  display: inline-flex; align-items: center; gap: 0.375rem; min-height: 2.25rem; padding-inline: 0.75rem;
  border-radius: 999px; background: var(--color-plate); color: var(--color-ink);
  font-size: 0.8125rem; font-weight: 700; line-height: 1;
  box-shadow: 0 6px 14px -8px rgb(245 194 17 / 0.9), inset 0 -1.5px 0 rgb(11 13 18 / 0.08);
  transition: transform var(--dur-fast) var(--ease-out-soft), background-color var(--dur-fast);
}
.pilot-pill:hover { background: var(--color-plate-2); }
.pilot-pill:active { transform: scale(0.95); }
.pilot-dot { width: 0.4375rem; height: 0.4375rem; border-radius: 999px; background: var(--color-brand); box-shadow: 0 0 0 2px rgb(18 161 80 / 0.25); }
@media (prefers-reduced-motion: reduce) { .pilot-pill { transition: none; } }
</style>
