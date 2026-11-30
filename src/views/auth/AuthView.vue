<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CalendarClock, ChevronLeft, Link2 } from '@lucide/vue'
import { locale, setLocale, t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { humanError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { savePreferences } from '@/lib/platform'
import { normalizeIsraeliPhone } from '@/lib/phone'
import { homeFor } from '@/router'
import { TERMS_VERSION, rememberPendingTerms } from '@/lib/legal'
import { acceptTerms } from '@/lib/pilot'
import LegalSheet from '@/components/pilot/LegalSheet.vue'
import OpeningScene from '@/components/ui/OpeningScene.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import CaptchaBox from '@/components/auth/CaptchaBox.vue'
import GoogleButton from '@/components/auth/GoogleButton.vue'
import { captchaOn } from '@/lib/captcha'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const mode = ref<'signin' | 'signup'>(route.query.mode === 'signup' ? 'signup' : 'signin')
const asInstructor = computed(() => route.query.role === 'instructor')
const asStudent = computed(() => route.query.role === 'student')
const pendingInvite = computed(() => auth.peekPendingInvite())

/** Who is signing up: an invite makes it a student; otherwise the visitor picks. */
const signupAs = computed<'invite' | 'instructor' | 'student' | null>(() =>
  pendingInvite.value ? 'invite' : asInstructor.value ? 'instructor' : asStudent.value ? 'student' : null)
/** Students only join through their instructor's link, so a student without one gets directions, not a form. */
const showForm = computed(() => mode.value === 'signin' || signupAs.value === 'instructor' || signupAs.value === 'invite')

const hero = computed(() => {
  if (mode.value === 'signin') return 'signin'
  return signupAs.value ?? 'choose'
})

const fullName = ref('')
const phone = ref('')
const email = ref('')
const password = ref('')
// Forgot password: a small form that emails a recovery link to /reset.
const resetOpen = ref(route.query.reset === '1')
const resetSent = ref(false)
const resetBusy = ref(false)
async function sendReset() {
  error.value = null
  if (!email.value.trim()) return
  resetBusy.value = true
  try {
    const { error: e } = await supabase.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: `${location.origin}/reset`, captchaToken: captcha.value ?? undefined })
    if (e && !/rate limit/i.test(e.message)) throw e
    resetSent.value = true
  } catch (e) { error.value = humanError(e) } finally { resetBusy.value = false; captchaBox.value?.reset() }
}
const busy = ref(false)
// Bot check (Turnstile) for sign-in, sign-up and reset; a token is single-use, so reset after each try.
const captcha = ref<string | null>(null)
const captchaBox = ref<InstanceType<typeof CaptchaBox> | null>(null)
const waitingForCheck = computed(() => captchaOn() && !captcha.value)
const error = ref<string | null>(null)
const phoneError = ref<string | null>(null)
const confirmEmail = ref(false)
// Sign-up only: the terms and privacy policy, readable in a sheet without leaving the form.
const agreed = ref(false)
const reading = ref<'privacy' | 'terms' | null>(null)
function onConsentInvalid(e: Event) { (e.target as HTMLInputElement).setCustomValidity(t('pilot.consent.required')) }
function onConsentChange(e: Event) { (e.target as HTMLInputElement).setCustomValidity('') }

function setMode(m: 'signin' | 'signup') {
  mode.value = m
  error.value = phoneError.value = null
}

function chooseRole(role: 'instructor' | 'student') {
  setMode('signup')
  router.replace({ query: { ...route.query, mode: 'signup', role } })
}

async function submit() {
  error.value = phoneError.value = null
  if (mode.value === 'signup' && !agreed.value) { error.value = t('pilot.consent.required'); return }
  let e164: string | null = null
  if (mode.value === 'signup' && phone.value.trim()) {
    e164 = normalizeIsraeliPhone(phone.value)
    if (!e164) { phoneError.value = t('auth.phoneInvalid'); return }
  }
  busy.value = true
  try {
    if (mode.value === 'signin') {
      await auth.signIn(email.value.trim(), password.value, captcha.value)
    } else {
      const chosen = locale.value
      const result = await auth.signUp(email.value.trim(), password.value, fullName.value.trim(), e164, captcha.value)
      // The box was ticked: record it now, or on the first sign-in when the email still needs confirming.
      if (result === 'confirm-email') { rememberPendingTerms(TERMS_VERSION); confirmEmail.value = true; return }
      try {
        await acceptTerms(TERMS_VERSION)
        if (auth.profile) { auth.profile.terms_version = TERMS_VERSION; auth.profile.terms_accepted_at = new Date().toISOString() }
      } catch { rememberPendingTerms(TERMS_VERSION) }
      // A new account starts in Hebrew; keep the language this person signed up in.
      if (chosen !== 'he' && auth.userId) {
        await savePreferences(auth.userId, { locale: chosen }).catch(() => undefined)
        if (auth.profile) auth.profile.locale = chosen
        setLocale(chosen)
      }
    }
    // Only a path inside the app: never '//host' or 'https://…' handed in through the link.
    const raw = typeof route.query.next === 'string' ? route.query.next : null
    const next = raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : null
    router.replace(next ?? homeFor(auth.role, auth.peekPendingInvite()))
  } catch (e) {
    error.value = humanError(e)
  } finally {
    busy.value = false
    captchaBox.value?.reset()
  }
}
</script>

<template>
  <div class="min-h-dvh bg-paper">
    <section class="night relative overflow-hidden" style="padding-top: env(safe-area-inset-top)">
      <div class="mx-auto max-w-lg px-6 pb-11 pt-6">
        <OpeningScene />
        <h1 :key="hero" class="fade-up mt-7 text-balance whitespace-pre-line text-[1.875rem] font-bold leading-[1.1] tracking-tight">{{ t(`auth.hero.${hero}`) }}</h1>
        <p :key="`${hero}-lead`" class="fade-up-2 mt-2 max-w-sm text-pretty text-[0.9375rem] leading-relaxed text-white/75">{{ t(`auth.hero.${hero}Lead`) }}</p>
      </div>
    </section>

    <main class="relative -mt-5 mx-auto max-w-lg rounded-t-[1.75rem] bg-paper px-6 pt-6" style="padding-bottom: calc(2.5rem + env(safe-area-inset-bottom))">
      <div v-if="confirmEmail" class="fade-up">
        <p class="h2 mb-2">{{ t('auth.confirm.title') }}</p>
        <p class="text-sm text-ink-2">{{ t('auth.confirm.before') }}<bdi dir="ltr">{{ email }}</bdi>{{ t('auth.confirm.after') }}</p>
        <button type="button" class="btn btn-secondary mt-5" @click="confirmEmail = false; setMode('signin')">{{ t('auth.confirm.back') }}</button>
      </div>

      <template v-else>
        <div class="mb-5 grid grid-cols-2 rounded-full bg-paper-2 p-1" role="tablist" :aria-label="t('auth.tabs.label')">
          <button type="button" role="tab" :aria-selected="mode === 'signin'" class="tab" :class="{ 'tab-on': mode === 'signin' }" @click="setMode('signin')">{{ t('auth.tabs.signin') }}</button>
          <button type="button" role="tab" :aria-selected="mode === 'signup'" class="tab" :class="{ 'tab-on': mode === 'signup' }" @click="setMode('signup')">{{ t('auth.tabs.signup') }}</button>
        </div>

        <!-- New account: two doors. An invite already answered the question. -->
        <div v-if="mode === 'signup' && signupAs !== 'invite'" class="mb-5 grid grid-cols-2 gap-3" role="radiogroup" :aria-label="t('auth.roles.label')">
          <button type="button" role="radio" :aria-checked="signupAs === 'instructor'" class="door" @click="chooseRole('instructor')">
            <span class="door-icon"><CalendarClock :size="20" :stroke-width="2" /></span>
            <span class="door-title">{{ t('auth.roles.instructor') }}</span>
            <span class="door-hint">{{ t('auth.roles.instructorHint') }}</span>
          </button>
          <button type="button" role="radio" :aria-checked="signupAs === 'student'" class="door" @click="chooseRole('student')">
            <span class="door-icon"><Link2 :size="20" :stroke-width="2" /></span>
            <span class="door-title">{{ t('auth.roles.student') }}</span>
            <span class="door-hint">{{ t('auth.roles.studentHint') }}</span>
          </button>
        </div>

        <div v-if="mode === 'signup' && signupAs === 'student'" class="card fade-up p-5">
          <p class="h2">{{ t('auth.studentHelp.title') }}</p>
          <p class="mt-1.5 text-sm leading-relaxed text-ink-2">{{ t('auth.studentHelp.body') }}</p>
          <button type="button" class="btn btn-secondary btn-block mt-4" @click="setMode('signin')">{{ t('auth.studentHelp.haveAccount') }}</button>
        </div>

        <GoogleButton v-if="showForm" class="mb-4" />
        <form v-if="showForm" class="grid gap-4" @submit.prevent="submit">
          <template v-if="mode === 'signup'">
            <TextField v-model="fullName" :label="t('auth.fields.fullName')" autocomplete="name" required name="fullName" />
            <TextField v-model="phone" :label="t('auth.fields.phone')" :placeholder="t('auth.fields.phonePlaceholder')" inputmode="tel" autocomplete="tel" ltr :error="phoneError" name="phone" :hint="asInstructor ? t('auth.fields.phoneHintInstructor') : t('auth.fields.phoneHintStudent')" />
          </template>
          <TextField v-model="email" :label="t('auth.fields.email')" type="email" inputmode="email" autocomplete="email" ltr required name="email" />
          <TextField v-model="password" :label="t('auth.fields.password')" type="password" :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'" ltr required name="password" :hint="mode === 'signup' ? t('auth.fields.passwordHint') : undefined" />

          <div v-if="mode === 'signup'" class="consent">
            <input id="terms-consent" v-model="agreed" type="checkbox" required class="consent-box" name="terms" data-testid="terms-consent" @invalid="onConsentInvalid" @change="onConsentChange" />
            <label for="terms-consent" class="text-sm leading-relaxed text-ink-2">{{ t('pilot.consent.before') }}<button type="button" class="consent-link" data-testid="consent-terms" @click.prevent="reading = 'terms'">{{ t('pilot.consent.terms') }}</button>{{ t('pilot.consent.middle') }}<button type="button" class="consent-link" data-testid="consent-privacy" @click.prevent="reading = 'privacy'">{{ t('pilot.consent.privacy') }}</button>{{ t('pilot.consent.after') }}</label>
          </div>

          <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-semibold text-danger" role="alert">{{ error }}</p>

          <button v-if="mode === 'signin' && !resetOpen" type="button" class="-mt-2 justify-self-start text-sm font-semibold text-ink-2 underline underline-offset-4" data-testid="forgot-password" @click="resetOpen = true; resetSent = false">{{ t('auth.reset.forgot') }}</button>
          <div v-if="mode === 'signin' && resetOpen" class="card grid gap-3 p-4" data-testid="reset-request">
            <p class="font-bold">{{ t('auth.reset.request.title') }}</p>
            <p v-if="!resetSent" class="text-sm leading-relaxed text-ink-2">{{ t('auth.reset.request.text') }}</p>
            <p v-else class="rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700" role="status" data-testid="reset-sent">{{ t('auth.reset.request.sent') }}</p>
            <button v-if="!resetSent" type="button" class="btn btn-secondary btn-block" :disabled="resetBusy || !email.trim() || waitingForCheck" data-testid="reset-send" @click="sendReset"><Spinner v-if="resetBusy" /><template v-else>{{ t('auth.reset.request.submit') }}</template></button>
          </div>

          <CaptchaBox ref="captchaBox" v-model="captcha" />
          <button type="submit" class="btn btn-primary btn-lg btn-block mt-1" :disabled="busy || waitingForCheck">
            <Spinner v-if="busy" />
            <template v-else>{{ mode === 'signin' ? t('auth.submit.signin') : t('auth.submit.signup') }}</template>
          </button>
        </form>

        <!-- Signing in: the two ways in for someone new, one tap away. -->
        <nav v-if="mode === 'signin' && !pendingInvite" class="mt-8" :aria-label="t('auth.roles.newHere')">
          <p class="mb-2.5 text-sm font-bold text-ink-2">{{ t('auth.roles.newHere') }}</p>
          <div class="card overflow-hidden">
            <button type="button" class="row w-full text-start" @click="chooseRole('instructor')">
              <span class="door-icon"><CalendarClock :size="18" :stroke-width="2" /></span>
              <span class="min-w-0 flex-1">
                <span class="block text-[0.9375rem] font-bold text-ink">{{ t('auth.roles.instructorCta') }}</span>
                <span class="block text-[0.8125rem] text-muted">{{ t('auth.roles.instructorHint') }}</span>
              </span>
              <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
            </button>
            <button type="button" class="row w-full text-start" @click="chooseRole('student')">
              <span class="door-icon"><Link2 :size="18" :stroke-width="2" /></span>
              <span class="min-w-0 flex-1">
                <span class="block text-[0.9375rem] font-bold text-ink">{{ t('auth.roles.studentCta') }}</span>
                <span class="block text-[0.8125rem] text-muted">{{ t('auth.roles.studentHint') }}</span>
              </span>
              <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
            </button>
          </div>
        </nav>
      </template>
      <nav class="legal-links mt-8 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-semibold text-muted" :aria-label="t('legal.seeAlso')">
        <RouterLink to="/privacy" class="underline underline-offset-2">{{ t('legal.privacy.title') }}</RouterLink>
        <RouterLink to="/terms" class="underline underline-offset-2">{{ t('legal.terms.title') }}</RouterLink>
        <RouterLink to="/accessibility" class="underline underline-offset-2" data-testid="footer-accessibility">{{ t('legal.accessibility.title') }}</RouterLink>
      </nav>
    </main>
    <LegalSheet :open="!!reading" :doc="reading ?? 'terms'" @close="reading = null" />
  </div>
</template>

<style scoped>
.tab {
  min-height: 2.75rem; border-radius: 999px; font-size: 0.875rem; font-weight: 700; color: var(--color-muted);
  transition: background-color var(--dur) var(--ease-out-soft), color var(--dur), box-shadow var(--dur);
}
.tab-on { background: var(--color-surface); color: var(--color-ink); box-shadow: var(--shadow-card); }

.door {
  display: grid; justify-items: start; align-content: start; gap: 0.25rem; text-align: start;
  padding: 0.875rem 1rem 1rem; border-radius: var(--radius-xl);
  background: var(--color-surface); box-shadow: 0 0 0 1.5px var(--color-line), var(--shadow-card);
  transition: transform var(--dur) var(--ease-out-soft), box-shadow var(--dur) var(--ease-out-soft), background-color var(--dur);
}
.door:hover { transform: translateY(-2px); box-shadow: 0 0 0 1.5px var(--color-line-2), var(--shadow-lift); }
.door:active { transform: scale(0.98); }
.door[aria-checked='true'] { background: var(--color-plate); box-shadow: 0 0 0 1.5px var(--color-plate-2), 0 10px 22px -10px rgb(245 194 17 / 0.8); }
.door-icon {
  display: grid; place-items: center; width: 2.25rem; height: 2.25rem; flex-shrink: 0;
  border-radius: 0.75rem; background: var(--color-asphalt); color: var(--color-plate);
}
.door .door-icon { margin-bottom: 0.375rem; }
.door-title { font-size: 1rem; font-weight: 700; color: var(--color-ink); }
.door-hint { font-size: 0.8125rem; line-height: 1.35; color: var(--color-ink-2); }


.consent { display: flex; align-items: flex-start; gap: 0.75rem; }
.consent-box { width: 1.25rem; height: 1.25rem; margin-top: 0.125rem; flex-shrink: 0; accent-color: var(--color-ink); cursor: pointer; }
.consent-link { font-weight: 700; color: var(--color-ink); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }

@media (prefers-reduced-motion: reduce) {
  .tab, .door { transition: none; }
}
</style>
