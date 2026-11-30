<script setup lang="ts">
// Cloudflare Turnstile in front of sign-in, sign-up and password reset: it stops scripted sign-ups and
// password guessing. "interaction-only": most people never see it; a suspicious visitor gets a
// one-tap check in this box. Off when VITE_TURNSTILE_SITE_KEY is unset (local dev, tests), and the
// server only demands a token when its own CAPTCHA setting is on, so the two can roll out apart.
// Tokens are single-use: the parent calls reset() after every attempt.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { locale } from '@/i18n'
import { CAPTCHA_SITE_KEY, loadTurnstile, type Turnstile } from '@/lib/captcha'

const token = defineModel<string | null>({ default: null })
const box = ref<HTMLElement | null>(null)
let api: Turnstile | null = null
let widget: string | null = null

function render() {
  if (!api || !box.value) return
  if (widget) api.remove(widget)
  token.value = null
  widget = api.render(box.value, {
    sitekey: CAPTCHA_SITE_KEY,
    appearance: 'interaction-only',
    size: 'flexible',
    theme: 'light',
    language: locale.value,
    callback: (t: string) => { token.value = t },
    'expired-callback': () => { token.value = null },
    'error-callback': () => { token.value = null },
  })
}

function reset() {
  token.value = null
  if (api && widget) api.reset(widget)
}
defineExpose({ reset })

onMounted(async () => {
  if (!CAPTCHA_SITE_KEY) return
  api = await loadTurnstile().catch(() => null)
  render()
})
watch(locale, render)
onBeforeUnmount(() => { if (api && widget) api.remove(widget) })
</script>

<template>
  <div v-if="CAPTCHA_SITE_KEY" ref="box" class="min-h-0" data-testid="captcha" />
</template>
