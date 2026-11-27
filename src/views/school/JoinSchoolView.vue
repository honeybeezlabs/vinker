<script setup lang="ts">
// The school invite link. Anyone may see which school and whose; only a signed-in instructor
// who is not in a school yet can join. Signed out: sign in (or sign up) and come back here.
import { computed, onMounted, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { School, BriefcaseBusiness, Handshake } from '@lucide/vue'
import { t } from '@/i18n'
import { joinSchool, schoolOverview } from '@/lib/platform'
import { teamInvitePreview } from '@/lib/team'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import AppLogo from '@/components/ui/AppLogo.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import Spinner from '@/components/ui/Spinner.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
watchEffect(() => { document.title = `${t('school.join.eyebrow')} · ${t('common.appName')}` })
const token = String(route.params.token)
const back = `/school/${token}`

type State = 'loading' | 'invalid' | 'signedOut' | 'noRole' | 'student' | 'already' | 'ready' | 'joining' | 'error'
const state = ref<State>('loading')
const preview = ref<{ school_name: string; owner_name: string; role: string } | null>(null)
// An employee invite: the owner will run this instructor's diary, so say so before they join.
const asEmployee = computed(() => preview.value?.role === 'employee')
const currentSchool = ref('')
const error = ref('')

const headline = computed(() => {
  switch (state.value) {
    case 'invalid': return t('school.join.headInvalid')
    case 'error': return t('school.join.headError')
    case 'loading': return t('school.join.headLoading')
    default: return t('school.join.headInvite')
  }
})
const showCard = computed(() => !!preview.value && ['signedOut', 'noRole', 'student', 'already', 'ready', 'joining'].includes(state.value))

async function join() {
  state.value = 'joining'
  try {
    await joinSchool(token)
    haptics.confirm()
    invalidate('i:school'); invalidate('i:vehicles')
    void auth.loadTeam().catch(() => undefined)
    toast.success(t('school.join.joined', { school: preview.value?.school_name ?? '' }))
    router.replace('/i/school')
  } catch (e) {
    error.value = humanError(e)
    state.value = 'error'
  }
}

onMounted(async () => {
  await auth.init()
  preview.value = await teamInvitePreview(token).catch(() => null)
  if (!preview.value) { state.value = 'invalid'; return }
  if (!auth.session) { state.value = 'signedOut'; return }
  if (auth.role === 'student') { state.value = 'student'; return }
  if (auth.role !== 'instructor') { state.value = 'noRole'; return }
  try {
    const mine = await schoolOverview()
    if (mine) { currentSchool.value = mine.name; state.value = 'already'; return }
  } catch (e) {
    error.value = humanError(e)
    state.value = 'error'
    return
  }
  state.value = 'ready'
})
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-paper">
    <section class="night relative overflow-hidden" style="padding-top: env(safe-area-inset-top)">
      <div class="relative mx-auto flex max-w-lg flex-col px-6 pb-12 pt-5">
        <AppLogo :size="40" draw wordmark tone="light" />
        <p class="hero-eyebrow mt-10 flex items-center gap-2 text-sm font-bold text-plate"><School :size="16" />{{ t('school.join.eyebrow') }}</p>
        <h1 class="hero-line mt-2 text-[2.375rem] font-bold leading-[1.05] tracking-tight">{{ headline }}</h1>
      </div>
    </section>

    <main class="relative -mt-5 mx-auto flex w-full max-w-lg flex-1 flex-col rounded-t-[1.75rem] bg-paper px-6 pt-7" style="padding-bottom: calc(2.5rem + env(safe-area-inset-bottom))">
      <div v-if="state === 'loading'" class="grid gap-3" aria-busy="true"><div class="skeleton h-28 rounded-[1.5rem]" /><div class="skeleton h-12" /></div>

      <template v-else>
        <!-- the school, as the owner named it -->
        <section v-if="showCard && preview" class="cockpit fade-up p-5">
          <p class="text-[0.6875rem] font-bold tracking-wide text-plate">{{ t('school.join.cardEyebrow') }}</p>
          <h2 class="display mt-1 clamp-2">{{ preview.school_name }}</h2>
          <div class="lane my-4" aria-hidden="true" />
          <div class="flex items-center gap-3">
            <PlateAvatar :name="preview.owner_name" :size="40" joined />
            <div class="min-w-0">
              <p class="text-[0.6875rem] font-bold text-white/50">{{ t('school.join.ownerLabel') }}</p>
              <p class="clamp-2 font-bold">{{ preview.owner_name }}</p>
            </div>
          </div>
        </section>

        <div class="fade-up-2 mt-5">
          <p v-if="state === 'invalid'" class="text-ink-2">{{ t('school.join.invalid') }}</p>
          <p v-else-if="state === 'error'" class="text-ink-2" role="alert">{{ error }}</p>
          <p v-else-if="state === 'student'" class="rounded-xl bg-amber-100 px-4 py-3 font-bold text-ink" role="status">{{ t('school.join.student') }}</p>
          <p v-else-if="state === 'noRole'" class="rounded-xl bg-amber-100 px-4 py-3 font-bold text-ink" role="status">{{ t('school.join.noRole') }}</p>
          <p v-else-if="state === 'already'" class="rounded-xl bg-amber-100 px-4 py-3 font-bold text-ink" role="status">{{ t('school.join.already', { school: currentSchool }) }}</p>
          <template v-else>
            <h2 class="h2 flex items-center gap-2" data-testid="join-role">
              <component :is="asEmployee ? BriefcaseBusiness : Handshake" :size="18" class="shrink-0 text-ink-2" />
              {{ asEmployee ? t('team.join.employeeTitle') : t('team.join.partnerTitle') }}
            </h2>
            <!-- An employee hands the owner their diary, students and money: plainly, before the button. -->
            <section v-if="asEmployee" class="employee mt-3 rounded-[1.25rem] p-4" data-testid="join-employee-terms">
              <p class="text-sm font-bold">{{ t('team.join.employeeLead') }}</p>
              <ul class="mt-2.5 grid gap-2.5">
                <li v-for="k in ['diary', 'students', 'prices', 'notify', 'docs']" :key="k" class="flex gap-2.5 leading-relaxed">
                  <span class="mt-2.5 h-1.5 w-3 shrink-0 rounded-full" :class="k === 'docs' ? 'bg-brand' : 'bg-ink'" aria-hidden="true" />
                  <span>{{ t(`team.join.employeePoints.${k}`, { owner: preview?.owner_name ?? '' }) }}</span>
                </li>
              </ul>
            </section>
            <ul class="mt-3 grid gap-2.5 text-ink-2">
              <li v-for="k in asEmployee ? ['vehicles', 'board'] : ['vehicles', 'board', 'private']" :key="k" class="flex gap-2.5 leading-relaxed">
                <span class="mt-2.5 h-1.5 w-3 shrink-0 rounded-full bg-plate" aria-hidden="true" />
                <span>{{ t(`school.join.points.${k}`) }}</span>
              </li>
            </ul>
          </template>
        </div>

        <div class="fade-up-3 mt-auto grid gap-2 pt-8">
          <template v-if="state === 'signedOut'">
            <RouterLink :to="{ name: 'auth', query: { next: back } }" class="btn btn-primary btn-lg btn-block">{{ t('school.join.signIn') }}</RouterLink>
            <RouterLink :to="{ name: 'auth', query: { mode: 'signup', next: back } }" class="btn btn-ghost btn-block">{{ t('school.join.signUp') }}</RouterLink>
          </template>
          <button v-else-if="state === 'ready' || state === 'joining'" type="button" class="btn btn-plate btn-lg btn-block" :disabled="state === 'joining'" @click="join">
            <Spinner v-if="state === 'joining'" /><template v-else>{{ t('school.join.submit', { school: preview?.school_name ?? '' }) }}</template>
          </button>
          <RouterLink v-else-if="state === 'already'" to="/i/school" class="btn btn-primary btn-lg btn-block">{{ t('school.join.toMySchool') }}</RouterLink>
          <RouterLink v-else-if="state === 'noRole'" to="/onboarding" class="btn btn-primary btn-lg btn-block">{{ t('school.join.setup') }}</RouterLink>
          <RouterLink v-else to="/" class="btn btn-secondary btn-block">{{ t('school.join.home') }}</RouterLink>
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.hero-eyebrow { animation: fade-up 560ms var(--ease-out-soft) 0.3s both; }
.hero-line { animation: fade-up 560ms var(--ease-out-soft) 0.45s both; }
@media (prefers-reduced-motion: reduce) { .hero-eyebrow, .hero-line { animation: none; } }
.employee { background: var(--color-amber-100); color: var(--color-ink); border: 1.5px solid rgb(247 144 9 / 0.35); }
</style>
