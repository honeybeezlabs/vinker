<script setup lang="ts">
// The school: several instructors under one name, sharing vehicles.
// Each instructor keeps their own students, diary and money. The school adds the members,
// an invite link, the shared vehicles and a board of who has which vehicle when.
// The owner also sees each member's month.
import { computed, ref, watch, watchEffect } from 'vue'
import { RouterLink } from 'vue-router'
import { Pencil, Link2, Copy, Check, Share2, MessageCircle, UserMinus, Phone, LogOut, Users, ChevronLeft, CalendarCog, Handshake, BriefcaseBusiness, UsersRound, ShieldCheck } from '@lucide/vue'
import { t } from '@/i18n'
import { createSchool, leaveSchool, renameSchool, schoolInviteUrl, schoolOverview, type SchoolOverview } from '@/lib/platform'
import { releaseEmployee, teamInvite } from '@/lib/team'
import { humanError } from '@/lib/errors'
import { formatMoney } from '@/lib/domain'
import { formatDate } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import TopBar from '@/components/ui/TopBar.vue'
import TextField from '@/components/ui/TextField.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import VehiclePlate from '@/components/ui/VehiclePlate.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import ClassBadge from '@/components/instructor/ClassBadge.vue'
import VehicleBoard from '@/components/instructor/VehicleBoard.vue'
import EmployeePermissionsSheet from '@/components/team/EmployeePermissionsSheet.vue'

type Member = SchoolOverview['members'][number]

const auth = useAuthStore()
const toast = useToast()
watchEffect(() => { document.title = `${t('school.title')} · ${t('common.appName')}` })
const school = useAsync(() => 'i:school', schoolOverview)
watch(school.error, (e) => { if (e) toast.error(humanError(e)) })

const s = computed(() => school.data.value ?? null)
const members = computed(() => s.value?.members ?? [])
const vehicles = computed(() => s.value?.vehicles ?? [])
const isOwner = computed(() => !!s.value?.is_owner)
const permsFor = ref<Member | null>(null)
const validName = (n: string) => n.trim().length >= 2 && n.trim().length <= 80

// ---- no school yet: open one
const newName = ref('')
const createError = ref<string | null>(null)
const creating = ref(false)
async function create() {
  createError.value = null
  if (!validName(newName.value)) { createError.value = t('school.nameLength'); return }
  creating.value = true
  try {
    await createSchool(newName.value.trim())
    haptics.confirm()
    toast.success(t('school.create.done'))
    newName.value = ''
    invalidate('i:school')
  } catch (e) { createError.value = humanError(e) } finally { creating.value = false }
}

// ---- rename (owner)
const renameOpen = ref(false)
const renameValue = ref('')
const renameError = ref<string | null>(null)
const renaming = ref(false)
function openRename() {
  renameValue.value = s.value?.name ?? ''
  renameError.value = null
  renameOpen.value = true
}
async function saveRename() {
  if (!s.value) return
  renameError.value = null
  if (!validName(renameValue.value)) { renameError.value = t('school.nameLength'); return }
  renaming.value = true
  try {
    await renameSchool(s.value.id, renameValue.value.trim())
    toast.success(t('school.rename.done'))
    renameOpen.value = false
    invalidate('i:school')
  } catch (e) { renameError.value = humanError(e) } finally { renaming.value = false }
}

// ---- invite links (owner): a partner who shares vehicles, or an employee whose diary the owner runs
type InviteRole = 'instructor' | 'employee'
const INVITES = [
  { role: 'instructor' as const, key: 'invitePartner', icon: Handshake },
  { role: 'employee' as const, key: 'inviteEmployee', icon: BriefcaseBusiness },
]
const inviteToken = ref<Record<InviteRole, string | null>>({ instructor: null, employee: null })
const inviteError = ref<Record<InviteRole, boolean>>({ instructor: false, employee: false })
const copied = ref<InviteRole | null>(null)
const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
const inviteUrl = (role: InviteRole) => (inviteToken.value[role] ? schoolInviteUrl(inviteToken.value[role]!) : '')
const inviteMessage = (role: InviteRole) =>
  t(role === 'employee' ? 'team.school.inviteEmployee.message' : 'team.school.invitePartner.message', { school: s.value?.name ?? '', url: inviteUrl(role) })
const whatsappHref = (role: InviteRole) => `https://wa.me/?text=${encodeURIComponent(inviteMessage(role))}`
async function loadInvite(role: InviteRole) {
  inviteError.value[role] = false
  try { inviteToken.value[role] = await teamInvite(role) } catch (e) { inviteError.value[role] = true; toast.error(humanError(e)) }
}
watch(isOwner, (owner) => {
  if (!owner) return
  for (const { role } of INVITES) if (!inviteToken.value[role]) void loadInvite(role)
}, { immediate: true })
async function copyInvite(role: InviteRole) {
  try {
    await navigator.clipboard.writeText(inviteUrl(role))
    haptics.tap()
    copied.value = role
    toast.success(t('common.actions.copied'))
    setTimeout(() => { if (copied.value === role) copied.value = null }, 1800)
  } catch { toast.error(t('school.invite.copyFailed')) }
}
async function shareInvite(role: InviteRole) {
  try { await navigator.share({ title: s.value?.name ?? '', text: inviteMessage(role) }) } catch { /* the user closed the share sheet */ }
}

// ---- employees (owner): run their diary, or release them to partner
// school_overview also returns 'employee' (the platform type predates it).
const isEmployee = (m: Member) => (m.role as string) === 'employee'
const roleTag = (role: string) => (role === 'owner' ? 'tag-plate' : role === 'employee' ? 'tag-brand' : 'tag-muted')
const roleLabel = (role: string) => (role === 'owner' ? t('school.members.owner') : t(`team.roles.${role === 'employee' ? 'employee' : 'instructor'}`))
const releasing = ref<Member | null>(null)
const releaseBusy = ref(false)
async function confirmRelease() {
  const m = releasing.value
  if (!m) return
  releaseBusy.value = true
  try {
    await releaseEmployee(m.instructor_id)
    // Running their diary right now? Back to mine first: the database no longer allows it.
    if (auth.actingId === m.instructor_id) await auth.stopActing('/i/school')
    await auth.loadTeam()
    toast.success(t('team.school.released', { name: m.full_name }))
    releasing.value = null
    invalidate('i:school')
  } catch (e) { toast.error(humanError(e)) } finally { releaseBusy.value = false }
}
async function manage(m: Member) {
  try { await auth.startActing(m.instructor_id); toast.success(t('team.acting.started', { name: m.full_name })) } catch (e) { toast.error(humanError(e)) }
}

// ---- members: remove (owner) or leave (member)
const removing = ref<Member | null>(null)
const leaveOpen = ref(false)
const leaving = ref(false)
async function confirmRemove() {
  const m = removing.value
  if (!m) return
  leaving.value = true
  try {
    await leaveSchool(m.instructor_id)
    toast.success(t('school.members.removed', { name: m.full_name }))
    removing.value = null
    invalidate('i:school'); invalidate('i:vehicles')
    if (auth.actingId === m.instructor_id) await auth.stopActing('/i/school')
    void auth.loadTeam().catch(() => undefined)
  } catch (e) { toast.error(humanError(e)) } finally { leaving.value = false }
}
async function confirmLeave() {
  leaving.value = true
  try {
    await leaveSchool()
    toast.success(t('school.leave.done'))
    leaveOpen.value = false
    inviteToken.value = { instructor: null, employee: null }
    invalidate('i:school'); invalidate('i:vehicles')
    void auth.loadTeam().catch(() => undefined)
  } catch (e) { toast.error(humanError(e)) } finally { leaving.value = false }
}
const sinceLabel = (m: Member) => t('school.members.since', { date: formatDate(m.joined_at) })
</script>

<template>
  <main class="screen">
    <TopBar :title="t('school.title')" back="/i/more" />

    <!-- loading -->
    <div v-if="school.loading.value" class="grid gap-3" aria-busy="true">
      <div class="skeleton h-36 rounded-[1.75rem]" /><div class="skeleton h-64 rounded-[1.75rem]" /><div class="skeleton h-28" />
    </div>

    <!-- could not load: say so, offer to try again (never pretend there is no school) -->
    <div v-else-if="school.error.value && school.data.value === undefined" class="card fade-up p-5 text-center">
      <p class="font-bold">{{ t('common.status.error') }}</p>
      <button type="button" class="btn btn-secondary btn-sm mt-3" @click="school.reload()">{{ t('common.actions.retry') }}</button>
    </div>

    <!-- no school yet -->
    <template v-else-if="!s">
      <section class="cockpit fade-up p-5">
        <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ t('school.intro.eyebrow') }}</p>
        <h2 class="display mt-1.5">{{ t('school.intro.title') }}</h2>
        <ul class="mt-4 grid gap-2.5 text-sm text-white/80">
          <li v-for="k in ['vehicles', 'board', 'owner', 'private']" :key="k" class="flex gap-2.5">
            <span class="mt-1.5 h-1.5 w-3 shrink-0 rounded-full bg-plate" aria-hidden="true" />
            <span>{{ t(`school.intro.points.${k}`) }}</span>
          </li>
        </ul>
      </section>

      <form class="card fade-up-2 mt-4 grid gap-3 p-4" @submit.prevent="create">
        <h2 class="h2">{{ t('school.create.title') }}</h2>
        <TextField v-model="newName" :label="t('school.nameLabel')" :placeholder="t('school.create.placeholder')" name="schoolName" :error="createError" />
        <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="creating"><Spinner v-if="creating" /><template v-else>{{ t('school.create.submit') }}</template></button>
      </form>

      <section class="card fade-up-3 mt-3 flex gap-4 p-4">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-paper-2 text-ink-2"><Link2 :size="20" /></span>
        <span class="min-w-0 flex-1">
          <span class="block font-bold">{{ t('school.joinHelp.title') }}</span>
          <span class="mt-0.5 block text-sm leading-relaxed text-muted">{{ t('school.joinHelp.text') }}</span>
        </span>
      </section>
    </template>

    <!-- the school -->
    <template v-else>
      <section class="cockpit fade-up p-5">
        <div class="flex items-start gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ isOwner ? t('school.roleOwner') : t('school.roleMember') }}</p>
            <h2 class="display mt-1 clamp-2">{{ s.name }}</h2>
          </div>
          <button v-if="isOwner" type="button" class="btn btn-icon shrink-0 bg-white/10 text-white hover:bg-white/15" :aria-label="t('school.rename.action')" :title="t('school.rename.action')" @click="openRename"><Pencil :size="18" /></button>
        </div>
        <div class="lane my-4" aria-hidden="true" />
        <dl class="grid grid-cols-2 gap-3">
          <div>
            <dt class="text-[0.6875rem] font-bold text-white/50">{{ t('school.stats.members') }}</dt>
            <dd class="num text-3xl font-bold leading-none">{{ members.length }}</dd>
          </div>
          <div>
            <dt class="text-[0.6875rem] font-bold text-white/50">{{ t('school.stats.vehicles') }}</dt>
            <dd class="num text-3xl font-bold leading-none">{{ vehicles.length }}</dd>
          </div>
        </dl>
      </section>

      <!-- the board -->
      <div class="fade-up-2 mt-4">
        <VehicleBoard v-if="vehicles.length" :vehicles="vehicles" />
        <section v-else class="cockpit p-5">
          <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ t('school.board.title') }}</p>
          <p class="mt-1.5 text-lg font-bold leading-snug">{{ t('school.board.emptyTitle') }}</p>
          <p class="mt-1 text-sm leading-relaxed text-white/65">{{ t('school.board.emptyText') }}</p>
          <RouterLink to="/i/vehicles" class="btn btn-plate btn-sm mt-4">{{ t('school.board.emptyAction') }}</RouterLink>
        </section>
      </div>

      <!-- members -->
      <section class="fade-up-3 mt-7" aria-labelledby="school-members">
        <h2 id="school-members" class="h2 mb-2 flex items-center gap-2"><Users :size="18" class="text-ink-2" />{{ t('school.members.title') }}</h2>
        <ul class="card overflow-hidden">
          <li v-for="m in members" :key="m.instructor_id" class="member p-4" data-testid="school-member">
            <div class="flex items-center gap-3">
              <PlateAvatar :name="m.full_name" :size="44" joined />
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-center gap-1.5">
                  <span class="clamp-2 font-bold leading-tight">{{ m.full_name }}</span>
                  <span class="tag" :class="roleTag(m.role)" data-testid="member-role">{{ roleLabel(m.role) }}</span>
                  <span v-if="m.instructor_id === auth.userId" class="tag tag-muted">{{ t('school.members.me') }}</span>
                </p>
                <p class="mt-0.5 text-xs text-muted">{{ sinceLabel(m) }}</p>
              </div>
              <template v-if="isOwner && m.instructor_id !== auth.userId">
                <a v-if="m.phone" :href="`tel:${m.phone}`" class="btn btn-ghost btn-icon shrink-0" :aria-label="t('school.members.call', { name: m.full_name })" :title="t('school.members.call', { name: m.full_name })"><Phone :size="18" /></a>
                <button v-if="m.role !== 'owner'" type="button" class="btn btn-ghost btn-icon shrink-0 text-danger" :aria-label="t('school.members.remove', { name: m.full_name })" :title="t('school.members.remove', { name: m.full_name })" @click="removing = m"><UserMinus :size="18" /></button>
              </template>
            </div>
            <!-- an employee: the owner runs their diary, or lets them go independent -->
            <div v-if="isOwner && isEmployee(m)" class="mt-3 grid grid-cols-2 gap-2">
              <button type="button" class="btn btn-secondary btn-sm col-span-2 h-auto min-h-9 whitespace-normal text-center leading-tight" data-testid="member-perms" @click="permsFor = m">
                <ShieldCheck :size="16" />{{ t('team.perms.button') }}
              </button>
              <button type="button" class="btn btn-plate btn-sm h-auto min-h-9 whitespace-normal text-center leading-tight" :aria-label="t('team.school.manageAria', { name: m.full_name })" data-testid="member-manage" @click="manage(m)">
                <CalendarCog :size="16" />{{ t('team.school.manage') }}
              </button>
              <button type="button" class="btn btn-secondary btn-sm h-auto min-h-9 whitespace-normal text-center leading-tight" :aria-label="t('team.school.releaseAria', { name: m.full_name })" data-testid="member-release" @click="releasing = m">
                <Handshake :size="16" />{{ t('team.school.release') }}
              </button>
            </div>
            <!-- the owner's view of each member's month -->
            <dl v-if="isOwner" class="mt-3 grid grid-cols-3 gap-2">
              <div class="figure">
                <dt>{{ t('school.members.students') }}</dt>
                <dd class="num">{{ m.students ?? 0 }}</dd>
              </div>
              <div class="figure">
                <dt>{{ t('school.members.lessonsMonth') }}</dt>
                <dd class="num">{{ m.lessons_month ?? 0 }}</dd>
              </div>
              <div class="figure">
                <dt>{{ t('school.members.incomeMonth') }}</dt>
                <dd class="num">{{ formatMoney(m.income_month ?? 0) }}</dd>
              </div>
            </dl>
          </li>
        </ul>
        <p v-if="members.length === 1 && isOwner" class="mt-2 text-sm text-muted">{{ t('school.members.alone') }}</p>
        <RouterLink v-if="isOwner && auth.isTeamOwner" to="/i/team" class="card card-press mt-3 flex items-center gap-3 p-4" data-testid="school-team-day">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-plate text-ink"><UsersRound :size="19" /></span>
          <span class="min-w-0 flex-1"><span class="block font-bold">{{ t('team.day.entry.title') }}</span><span class="clamp-2 text-sm text-muted">{{ t('team.day.entry.text') }}</span></span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
        </RouterLink>
      </section>

      <!-- invite (owner) -->
      <section v-if="isOwner" class="fade-up-3 mt-7" aria-labelledby="school-invite">
        <h2 id="school-invite" class="h2 mb-2 flex items-center gap-2"><Link2 :size="18" class="text-ink-2" />{{ t('school.invite.title') }}</h2>
        <p class="mb-3 text-sm leading-relaxed text-ink-2">{{ t('school.invite.text') }}</p>
        <div class="grid gap-3">
          <article v-for="inv in INVITES" :key="inv.role" class="card p-4" :data-testid="`invite-${inv.role}`">
            <div class="flex items-start gap-3">
              <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" :class="inv.role === 'employee' ? 'bg-asphalt text-plate' : 'bg-paper-2 text-ink-2'"><component :is="inv.icon" :size="20" /></span>
              <span class="min-w-0 flex-1">
                <span class="block font-bold leading-snug">{{ t(`team.school.${inv.key}.title`) }}</span>
                <span class="mt-0.5 block text-sm leading-relaxed text-muted">{{ t(`team.school.${inv.key}.text`) }}</span>
              </span>
            </div>
            <div v-if="inviteToken[inv.role]" class="mt-3 rounded-xl bg-paper-2 px-3 py-2.5 text-sm font-semibold text-ink-2" dir="ltr" style="overflow-wrap: anywhere; text-align: start" data-testid="invite-url">{{ inviteUrl(inv.role) }}</div>
            <div v-else-if="inviteError[inv.role]" class="mt-3 flex items-center justify-between gap-3 rounded-xl bg-danger-100 px-3 py-2.5 text-sm font-bold text-danger">
              <span>{{ t('common.status.error') }}</span>
              <button type="button" class="btn btn-sm btn-secondary" @click="loadInvite(inv.role)">{{ t('common.actions.retry') }}</button>
            </div>
            <div v-else class="skeleton mt-3 h-10" aria-busy="true" />
            <div class="mt-3 grid gap-2" :class="canShare ? 'grid-cols-3' : 'grid-cols-2'">
              <button type="button" class="btn btn-secondary btn-sm" :disabled="!inviteToken[inv.role]" @click="copyInvite(inv.role)">
                <component :is="copied === inv.role ? Check : Copy" :size="16" />{{ copied === inv.role ? t('common.actions.copied') : t('common.actions.copy') }}
              </button>
              <button v-if="canShare" type="button" class="btn btn-secondary btn-sm" :disabled="!inviteToken[inv.role]" @click="shareInvite(inv.role)"><Share2 :size="16" />{{ t('common.actions.share') }}</button>
              <a class="btn btn-plate btn-sm" :class="{ 'pointer-events-none opacity-50': !inviteToken[inv.role] }" :href="inviteToken[inv.role] ? whatsappHref(inv.role) : undefined" target="_blank" rel="noopener"><MessageCircle :size="16" />{{ t('common.actions.whatsapp') }}</a>
            </div>
          </article>
        </div>
        <p class="mt-3 text-xs text-muted">{{ t('school.invite.note') }}</p>
      </section>

      <!-- shared vehicles -->
      <section class="fade-up-4 mt-7" aria-labelledby="school-vehicles">
        <div class="mb-2 flex items-baseline justify-between gap-3">
          <h2 id="school-vehicles" class="h2">{{ t('school.vehicles.title') }}</h2>
          <RouterLink to="/i/vehicles" class="shrink-0 text-sm font-bold text-ink-2 underline-offset-4 hover:underline">{{ t('school.vehicles.manage') }}</RouterLink>
        </div>
        <ul v-if="vehicles.length" class="card overflow-hidden">
          <li v-for="v in vehicles" :key="v.id">
            <component :is="v.owner_id === auth.userId ? RouterLink : 'div'" :to="v.owner_id === auth.userId ? `/i/vehicles/${v.id}` : undefined" class="row">
              <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-asphalt text-plate"><VehicleKindIcon :kind="v.kind" :size="20" /></span>
              <span class="min-w-0 flex-1">
                <span class="clamp-2 font-bold leading-tight">{{ v.name }}</span>
                <span class="mt-1 flex flex-wrap items-center gap-2">
                  <VehiclePlate :plate="v.plate" size="sm" />
                  <span class="text-xs font-semibold text-muted">{{ v.owner_id === auth.userId ? t('school.vehicles.mine') : t('school.vehicles.of', { name: v.owner_name }) }}</span>
                </span>
              </span>
              <ClassBadge :category="v.licence_category" size="sm" />
              <ChevronLeft v-if="v.owner_id === auth.userId" :size="18" class="dir-icon shrink-0 text-line-2" />
            </component>
          </li>
        </ul>
        <p v-else class="rounded-2xl border border-dashed border-line-2 px-5 py-6 text-sm text-muted">{{ t('school.vehicles.empty') }}</p>
      </section>

      <!-- leave (members; the owner cannot leave) -->
      <button v-if="!isOwner" type="button" class="btn btn-ghost btn-block mt-7 text-danger" @click="leaveOpen = true"><LogOut :size="16" />{{ t('school.leave.action') }}</button>
    </template>

    <BottomSheet :open="renameOpen" :title="t('school.rename.title')" @close="renameOpen = false">
      <form class="grid gap-4" @submit.prevent="saveRename">
        <TextField v-model="renameValue" :label="t('school.nameLabel')" name="schoolRename" :error="renameError" />
        <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="renaming"><Spinner v-if="renaming" /><template v-else>{{ t('common.actions.save') }}</template></button>
      </form>
    </BottomSheet>
    <ConfirmSheet
      :open="!!removing" :title="t('school.members.removeTitle', { name: removing?.full_name ?? '' })" :text="t('school.members.removeText', { name: removing?.full_name ?? '' })"
      :confirm-label="t('school.members.removeConfirm')" danger :busy="leaving" @close="removing = null" @confirm="confirmRemove"
    />
    <ConfirmSheet
      :open="!!releasing" :title="t('team.school.releaseTitle', { name: releasing?.full_name ?? '' })" :text="t('team.school.releaseText', { name: releasing?.full_name ?? '' })"
      :confirm-label="t('team.school.releaseConfirm')" :busy="releaseBusy" @close="releasing = null" @confirm="confirmRelease"
    />
    <ConfirmSheet
      :open="leaveOpen" :title="t('school.leave.title', { school: s?.name ?? '' })" :text="t('school.leave.text')"
      :confirm-label="t('school.leave.confirm')" danger :busy="leaving" @close="leaveOpen = false" @confirm="confirmLeave"
    />
    <EmployeePermissionsSheet :member="permsFor" @close="permsFor = null" />
  </main>
</template>

<style scoped>
.member + .member { border-top: 1px solid var(--color-line); }
.figure { border-radius: 0.875rem; background: var(--color-paper); padding: 0.5rem 0.625rem; min-width: 0; }
.figure dt { font-size: 0.6875rem; font-weight: 700; line-height: 1.2; color: var(--color-muted); }
.figure dd { margin-top: 0.25rem; font-size: 1.0625rem; font-weight: 700; line-height: 1; }
</style>
