<script setup lang="ts">
// Choosing a new password from the emailed recovery link. Supabase signs the person in from the
// link (detectSessionInUrl), and fires PASSWORD_RECOVERY; then updateUser sets the new password.
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { KeyRound } from '@lucide/vue'
import { t } from '@/i18n'
import { supabase } from '@/lib/supabase'
import { humanError } from '@/lib/errors'
import { homeFor } from '@/router'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import AppLogo from '@/components/ui/AppLogo.vue'
import Spinner from '@/components/ui/Spinner.vue'
import TextField from '@/components/ui/TextField.vue'

const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const state = ref<'checking' | 'ready' | 'invalid'>('checking')
const password = ref('')
const confirm = ref('')
const error = ref<string | null>(null)
const busy = ref(false)

let sub: { unsubscribe: () => void } | null = null
onMounted(async () => {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) state.value = 'ready'
  })
  sub = data.subscription
  // The link may already have been exchanged by the time this screen mounts.
  const { data: s } = await supabase.auth.getSession()
  if (s.session) state.value = 'ready'
  const linkError = new URLSearchParams(location.hash.slice(1)).get('error') ?? new URLSearchParams(location.search).get('error')
  setTimeout(() => { if (state.value === 'checking') state.value = 'invalid' }, linkError ? 0 : 4000)
})
onUnmounted(() => sub?.unsubscribe())

async function save() {
  error.value = null
  if (password.value.length < 8) { error.value = t('auth.reset.set.tooShort'); return }
  if (password.value !== confirm.value) { error.value = t('auth.reset.set.mismatch'); return }
  busy.value = true
  try {
    const { error: e } = await supabase.auth.updateUser({ password: password.value })
    if (e) throw e
    toast.success(t('auth.reset.set.done'))
    await auth.loadContext()
    router.replace(homeFor(auth.role, auth.peekPendingInvite()))
  } catch (e) { error.value = humanError(e) } finally { busy.value = false }
}
</script>

<template>
  <main class="screen screen--bare grid min-h-dvh content-center gap-6 py-10">
    <AppLogo :size="56" wordmark class="justify-self-center" />
    <section class="card p-6" data-testid="reset-set">
      <p class="eyebrow flex items-center gap-1.5"><KeyRound :size="14" />{{ t('auth.reset.set.title') }}</p>
      <template v-if="state === 'checking'">
        <p class="mt-3 flex items-center gap-2 text-sm text-muted"><Spinner />{{ t('auth.reset.set.checking') }}</p>
      </template>
      <template v-else-if="state === 'invalid'">
        <p class="mt-2 text-sm leading-relaxed text-ink-2" role="alert">{{ t('auth.reset.set.invalid') }}</p>
        <RouterLink to="/auth?reset=1" class="btn btn-plate btn-block mt-4">{{ t('auth.reset.set.again') }}</RouterLink>
      </template>
      <form v-else class="mt-2 grid gap-4" @submit.prevent="save">
        <p class="text-sm leading-relaxed text-ink-2">{{ t('auth.reset.set.text') }}</p>
        <TextField v-model="password" :label="t('auth.reset.set.password')" type="password" autocomplete="new-password" ltr required name="new-password" :hint="t('auth.fields.passwordHint')" />
        <TextField v-model="confirm" :label="t('auth.reset.set.confirm')" type="password" autocomplete="new-password" ltr required name="confirm-password" />
        <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-semibold text-danger" role="alert">{{ error }}</p>
        <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="busy" data-testid="reset-save"><Spinner v-if="busy" /><template v-else>{{ t('auth.reset.set.submit') }}</template></button>
      </form>
    </section>
  </main>
</template>
