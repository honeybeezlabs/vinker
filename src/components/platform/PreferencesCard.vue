<script setup lang="ts">
// Language, and how notifications reach this person beyond the app: push on this device, SMS.
import { computed, onMounted, ref } from 'vue'
import { Check, Smartphone, MessageSquareText } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, locale, setLocale, t, type Locale } from '@/i18n'
import { myPreferences, savePreferences, savePushSubscription, removePushSubscription, hasPushSubscription } from '@/lib/platform'
import { currentSubscription, isSubscriptionStored, pushSupport, subscribePush, unsubscribePush, type PushSupport } from '@/lib/push'
import { formatIsraeliPhone } from '@/lib/phone'
import { humanError, errorCode } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'

const auth = useAuthStore()
const toast = useToast()

const loading = ref(true)
const busy = ref<'locale' | 'push' | 'sms' | null>(null)
const pushOn = ref(false)
const smsOn = ref(false)
const support = ref<PushSupport>('unsupported')
const storedPhone = ref<string | null>(null)
const phone = computed(() => auth.profile?.phone ?? storedPhone.value)

const pushNote = computed(() => (support.value === 'ok' ? null : t(`prefs.push.state.${support.value}`)))

onMounted(async () => {
  support.value = pushSupport()
  if (!auth.userId) { loading.value = false; return }
  try {
    const [prefs, sub] = await Promise.all([myPreferences(auth.userId), currentSubscription().catch(() => null)])
    storedPhone.value = prefs?.phone ?? null
    smsOn.value = !!prefs?.notify_sms
    pushOn.value = !!prefs?.notify_push && support.value === 'ok' && !!sub && (await isSubscriptionStored(sub.endpoint))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    loading.value = false
  }
})

async function pickLocale(l: Locale) {
  if (l === locale.value || busy.value) return
  const before = locale.value
  setLocale(l) // instantly, before the network
  if (!auth.userId) return
  busy.value = 'locale'
  try {
    await savePreferences(auth.userId, { locale: l })
    if (auth.profile) auth.profile.locale = l
    toast.success(t('prefs.language.saved'))
  } catch (e) {
    setLocale(before)
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}

async function togglePush() {
  if (!auth.userId || busy.value) return
  support.value = pushSupport()
  if (!pushOn.value && support.value !== 'ok') { toast.info(t(`prefs.push.state.${support.value}`)); return }
  busy.value = 'push'
  try {
    if (!pushOn.value) {
      const sub = await subscribePush()
      await savePushSubscription(auth.userId, sub)
      await savePreferences(auth.userId, { notify_push: true })
      pushOn.value = true
      toast.success(t('prefs.push.turnedOn'))
    } else {
      const endpoint = await unsubscribePush()
      if (endpoint) await removePushSubscription(endpoint)
      // Push stays on for the account while another device still has it.
      if (!(await hasPushSubscription(auth.userId))) await savePreferences(auth.userId, { notify_push: false })
      pushOn.value = false
      toast.success(t('prefs.push.turnedOff'))
    }
  } catch (e) {
    if (errorCode(e) === 'push_denied' || (typeof Notification !== 'undefined' && Notification.permission === 'denied')) {
      support.value = 'denied'
      toast.error(t('prefs.push.state.denied'))
    } else if (errorCode(e) === 'push_unsupported') {
      support.value = 'unsupported'
      toast.error(t('prefs.push.state.unsupported'))
    } else {
      toast.error(humanError(e))
    }
  } finally {
    busy.value = null
  }
}

async function toggleSms() {
  if (!auth.userId || busy.value) return
  const next = !smsOn.value
  busy.value = 'sms'
  smsOn.value = next
  try {
    await savePreferences(auth.userId, { notify_sms: next })
    if (auth.profile) auth.profile.notify_sms = next
  } catch (e) {
    smsOn.value = !next
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <section data-testid="preferences-card">
    <h2 class="h2 mb-2">{{ t('prefs.title') }}</h2>

    <div class="card p-4">
      <p id="prefs-language" class="field-label mb-2">{{ t('prefs.language.label') }}</p>
      <div class="grid grid-cols-3 gap-2" role="group" aria-labelledby="prefs-language">
        <button
          v-for="l in LOCALES" :key="l" type="button" class="chip gap-1.5 px-2"
          :aria-pressed="locale === l" :lang="l" :dir="l === 'ru' ? 'ltr' : 'rtl'"
          :disabled="busy === 'locale'" :data-testid="`locale-${l}`" @click="pickLocale(l)"
        >
          <Check v-if="locale === l" :size="15" class="shrink-0" aria-hidden="true" />{{ LOCALE_NAMES[l] }}
        </button>
      </div>
    </div>

    <div class="card mt-3 divide-y divide-line">
      <div v-if="loading" class="grid gap-3 p-4" aria-busy="true"><div class="skeleton h-12" /><div class="skeleton h-12" /></div>
      <template v-else>
        <div class="flex items-start gap-3 p-4">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper text-ink-2"><Smartphone :size="19" /></span>
          <div class="min-w-0 flex-1">
            <p id="prefs-push" class="font-bold">{{ t('prefs.push.title') }}</p>
            <p class="text-sm text-muted">{{ t('prefs.push.hint') }}</p>
            <p v-if="pushNote && !pushOn" class="mt-2 rounded-xl bg-paper px-3 py-2 text-sm text-ink-2" data-testid="push-note" role="note">{{ pushNote }}</p>
          </div>
          <button
            type="button" role="switch" :aria-checked="pushOn" aria-labelledby="prefs-push" data-testid="push-toggle"
            class="relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors" :class="[pushOn ? 'bg-brand' : 'bg-line-2', support !== 'ok' && !pushOn ? 'opacity-50' : '']"
            :disabled="busy === 'push'" @click="togglePush"
          >
            <Spinner v-if="busy === 'push'" class="absolute inset-0 m-auto" />
            <span v-else class="knob absolute top-1 h-5 w-5 rounded-full bg-white shadow" :class="pushOn ? 'end-1' : 'end-6'" />
          </button>
        </div>

        <div class="flex items-start gap-3 p-4">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper text-ink-2"><MessageSquareText :size="19" /></span>
          <div class="min-w-0 flex-1">
            <p id="prefs-sms" class="font-bold">{{ t('prefs.sms.title') }}</p>
            <p class="text-sm text-muted">{{ t('prefs.sms.hint') }}</p>
            <template v-if="smsOn">
              <p v-if="phone" class="mt-2 text-sm text-ink-2" data-testid="sms-phone">{{ t('prefs.sms.to') }} <bdi dir="ltr" class="num font-semibold">{{ formatIsraeliPhone(phone) }}</bdi></p>
              <p v-else class="mt-2 text-sm font-semibold text-danger">{{ t('prefs.sms.noPhone') }}</p>
              <p class="mt-2 rounded-xl bg-paper px-3 py-2 text-sm text-ink-2" role="note">{{ t('prefs.sms.pending') }}</p>
            </template>
          </div>
          <button
            type="button" role="switch" :aria-checked="smsOn" aria-labelledby="prefs-sms" data-testid="sms-toggle"
            class="relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors" :class="smsOn ? 'bg-brand' : 'bg-line-2'"
            :disabled="busy === 'sms'" @click="toggleSms"
          >
            <span class="knob absolute top-1 h-5 w-5 rounded-full bg-white shadow" :class="smsOn ? 'end-1' : 'end-6'" />
          </button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.knob { transition: inset-inline-end 180ms var(--ease-out-soft); }
@media (prefers-reduced-motion: reduce) { .knob { transition: none; } }
</style>
