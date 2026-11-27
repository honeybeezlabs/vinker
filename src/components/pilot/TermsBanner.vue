<script setup lang="ts">
// A signed-in person who has not accepted the current terms sees this once per session, above the dock,
// on the home and account screens only (never over a booking or a form's sticky button).
// It never blocks: "later" hides it until the next visit. Accepting records the version on the profile.
// Someone who ticked the box at sign-up but had to confirm their email first is recorded silently here.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ScrollText, X } from '@lucide/vue'
import { t } from '@/i18n'
import { TERMS_VERSION, takePendingTerms } from '@/lib/legal'
import { acceptTerms } from '@/lib/pilot'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'
import LegalSheet from '@/components/pilot/LegalSheet.vue'

const SESSION_KEY = 'hege:terms-later'
const ROUTES = new Set(['i-home', 's-home', 'i-more', 's-me'])

const auth = useAuthStore()
const route = useRoute()
const toast = useToast()

const later = ref(readLater())
const busy = ref(false)
const reading = ref<'privacy' | 'terms' | null>(null)

function readLater(): string | null {
  try { return sessionStorage.getItem(SESSION_KEY) } catch { return null }
}

const accepted = computed(() => auth.profile?.terms_version === TERMS_VERSION)
const show = computed(() =>
  !!auth.session && !!auth.profile && !accepted.value && later.value !== `${auth.userId}:${TERMS_VERSION}`
  && ROUTES.has(String(route.name)))
const updated = computed(() => !!auth.profile?.terms_version)

function record(version: string) {
  if (!auth.profile) return
  auth.profile.terms_version = version
  auth.profile.terms_accepted_at = new Date().toISOString()
}

// Ticked at sign-up, recorded only now (the account had to confirm its email before it could sign in).
watch(() => auth.profile?.id, async (id) => {
  if (!id || accepted.value) return
  const pending = takePendingTerms()
  if (pending !== TERMS_VERSION) return
  try { await acceptTerms(TERMS_VERSION); record(TERMS_VERSION) } catch { /* the banner asks instead */ }
}, { immediate: true })

async function accept() {
  busy.value = true
  try {
    await acceptTerms(TERMS_VERSION)
    record(TERMS_VERSION)
    toast.success(t('pilot.banner.accepted'))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = false
  }
}

function dismiss() {
  const value = `${auth.userId}:${TERMS_VERSION}`
  later.value = value
  try { sessionStorage.setItem(SESSION_KEY, value) } catch { /* private mode: hidden for this page view */ }
}
</script>

<template>
  <Transition name="rise">
    <aside
      v-if="show" class="banner pointer-events-none fixed inset-x-0 z-30 px-3" role="region"
      :aria-label="t('pilot.banner.label')" data-testid="terms-banner"
    >
      <div class="cockpit pointer-events-auto mx-auto max-w-md p-4">
        <div class="flex items-start gap-3">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-plate text-ink" aria-hidden="true"><ScrollText :size="19" /></span>
          <div class="min-w-0 flex-1">
            <p class="font-bold leading-snug">{{ updated ? t('pilot.banner.titleUpdated') : t('pilot.banner.titleNew') }}</p>
            <p class="mt-1 text-sm leading-relaxed text-white/70">{{ t('pilot.banner.body') }}</p>
            <p class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">
              <button type="button" class="link" @click="reading = 'terms'">{{ t('legal.terms.title') }}</button>
              <button type="button" class="link" @click="reading = 'privacy'">{{ t('legal.privacy.title') }}</button>
            </p>
          </div>
          <button type="button" class="btn btn-icon -me-2 -mt-2 shrink-0 text-white/60 hover:bg-white/10" :aria-label="t('pilot.banner.later')" @click="dismiss"><X :size="18" /></button>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-sm text-white/80 hover:bg-white/10" @click="dismiss">{{ t('pilot.banner.later') }}</button>
          <button type="button" class="btn btn-plate btn-sm" :disabled="busy" data-testid="terms-accept" @click="accept">
            <Spinner v-if="busy" />{{ t('pilot.banner.accept') }}
          </button>
        </div>
      </div>
    </aside>
  </Transition>
  <LegalSheet :open="!!reading" :doc="reading ?? 'terms'" @close="reading = null" />
</template>

<style scoped>
.banner { bottom: calc(5.75rem + env(safe-area-inset-bottom)); }
.link { color: var(--color-plate); text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
.link:hover { color: #fff; }
.rise-enter-active, .rise-leave-active { transition: transform 320ms var(--ease-out-soft), opacity 240ms; }
.rise-enter-from, .rise-leave-to { transform: translateY(16px); opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .rise-enter-active, .rise-leave-active { transition: opacity 120ms; }
  .rise-enter-from, .rise-leave-to { transform: none; }
}
</style>
