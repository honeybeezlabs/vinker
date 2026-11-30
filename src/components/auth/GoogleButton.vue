<script setup lang="ts">
// "Continue with Google". Shown only when VITE_GOOGLE_AUTH=1, i.e. once the Google provider is
// configured in Supabase (Authentication → Providers → Google, with the OAuth client from Google
// Cloud). A new Google account lands where any new account does: onboarding, or the invitation it
// came with. The redirect goes to Supabase and back to /auth; no third-party script on our page.
import { ref } from 'vue'
import { t } from '@/i18n'
import { supabase } from '@/lib/supabase'
import { humanError } from '@/lib/errors'

const enabled = import.meta.env.VITE_GOOGLE_AUTH === '1'
const busy = ref(false)
const error = ref<string | null>(null)
async function go() {
  busy.value = true
  error.value = null
  const next = new URL(location.href).searchParams.get('next')
  const { error: e } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/auth${next && next.startsWith('/') && !next.startsWith('//') ? `?next=${encodeURIComponent(next)}` : ''}` },
  })
  if (e) { error.value = humanError(e); busy.value = false }
}
defineOptions({ inheritAttrs: false })
</script>

<template>
  <div v-bind="$attrs" v-if="enabled" class="grid gap-2">
    <button type="button" class="btn btn-secondary btn-lg btn-block" :disabled="busy" data-testid="google-signin" @click="go">
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
      {{ t('auth.google') }}
    </button>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p class="divider text-center text-xs font-semibold text-muted">{{ t('auth.or') }}</p>
  </div>
</template>
