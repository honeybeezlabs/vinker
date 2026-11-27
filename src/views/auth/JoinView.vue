<script setup lang="ts">
// The invitation link. Anonymous: show who invited and route to sign-up.
// Signed in: accept and land on the student home.
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { acceptInvitation, invitationPreview } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { t } from '@/i18n'
import OpeningScene from '@/components/ui/OpeningScene.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const token = String(route.params.token)

const state = ref<'loading' | 'invalid' | 'preview' | 'accepting' | 'error'>('loading')
const instructorName = ref('')
const studentName = ref<string | null>(null)
const error = ref('')

const heading = computed(() => {
  if (state.value === 'preview') {
    const first = studentName.value?.trim().split(' ')[0]
    return first ? t('auth.join.heading.previewNamed', { name: first }) : t('auth.join.heading.preview')
  }
  if (state.value === 'invalid' || state.value === 'error') return t(`auth.join.heading.${state.value}`)
  return t('auth.join.heading.loading')
})

async function accept() {
  state.value = 'accepting'
  try {
    await acceptInvitation(token)
    auth.takePendingInvite()
    await auth.loadContext()
    toast.success(t('auth.join.joined', { name: instructorName.value }))
    router.replace('/s')
  } catch (e) {
    error.value = humanError(e)
    state.value = 'error'
  }
}

onMounted(async () => {
  await auth.init()
  if (auth.role === 'student' && auth.student) {
    // Already a student — maybe of this very instructor.
    try { await acceptInvitation(token) } catch { /* fall through */ }
    auth.takePendingInvite()
    return router.replace('/s')
  }
  if (auth.role === 'instructor') { state.value = 'error'; error.value = humanError(new Error('hege:already_instructor')); return }

  const preview = await invitationPreview(token).catch(() => null)
  if (!preview || !preview.valid) { state.value = 'invalid'; return }
  instructorName.value = preview.instructor_name
  studentName.value = preview.student_name
  if (auth.session) return accept()
  auth.setPendingInvite(token)
  state.value = 'preview'
})
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-paper">
    <section class="night relative overflow-hidden" style="padding-top: env(safe-area-inset-top)">
      <div class="mx-auto max-w-lg px-6 pb-11 pt-6">
        <OpeningScene />
        <h1 :key="state" class="fade-up mt-7 text-balance whitespace-pre-line text-[1.875rem] font-bold leading-[1.1] tracking-tight">{{ heading }}</h1>
      </div>
    </section>

    <main class="relative -mt-5 mx-auto flex w-full max-w-lg flex-1 flex-col rounded-t-[1.75rem] bg-paper px-6 pt-7" style="padding-bottom: calc(2.5rem + env(safe-area-inset-bottom))">
      <!-- Loading: the shape of the invitation, so nothing jumps when it arrives. -->
      <div v-if="state === 'loading' || state === 'accepting'" class="flex flex-1 flex-col" :aria-label="t('auth.join.loading')" aria-busy="true">
        <div class="skeleton h-5 w-11/12" />
        <div class="skeleton mt-3 h-5 w-9/12" />
        <div class="skeleton mt-3 h-5 w-10/12" />
        <div class="mt-auto grid gap-2 pt-8">
          <div class="skeleton h-14 rounded-full" />
          <div class="skeleton h-12 rounded-full opacity-60" />
        </div>
      </div>

      <div v-else-if="state === 'invalid'" class="fade-up">
        <p class="text-[1.0625rem] leading-relaxed text-ink-2">{{ t('auth.join.invalidBody') }}</p>
        <RouterLink to="/" class="btn btn-secondary mt-6">{{ t('auth.join.home') }}</RouterLink>
      </div>

      <div v-else-if="state === 'error'" class="fade-up">
        <p class="text-[1.0625rem] leading-relaxed text-ink-2">{{ error }}</p>
        <RouterLink to="/" class="btn btn-secondary mt-6">{{ t('auth.join.home') }}</RouterLink>
      </div>

      <template v-else>
        <p class="fade-up text-pretty text-lg leading-relaxed text-ink-2">{{ t('auth.join.previewBefore') }}<strong class="text-ink">{{ instructorName }}</strong>{{ t('auth.join.previewAfter') }}</p>
        <div class="fade-up-3 mt-auto grid gap-2 pt-8">
          <RouterLink :to="{ name: 'auth', query: { mode: 'signup', next: route.fullPath } }" class="btn btn-plate btn-lg btn-block">{{ t('auth.join.accept') }}</RouterLink>
          <RouterLink :to="{ name: 'auth', query: { next: route.fullPath } }" class="btn btn-ghost btn-block">{{ t('auth.join.haveAccount') }}</RouterLink>
        </div>
      </template>
    </main>
  </div>
</template>
