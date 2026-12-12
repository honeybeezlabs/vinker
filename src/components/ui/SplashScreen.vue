<script setup lang="ts">
// The way into the app: the mark signals, the name and the line arrive, then it gives way.
// Once per session, only while the app finds where to send this person (min ~1.6s so the
// blink completes). Never on public pages (join page, legal, invite), which must open instantly.
import { onMounted, ref } from 'vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'

const SEEN = 'winker:splash'
const PUBLIC = /^\/(t|privacy|terms|accessibility|reset|join|school)(\/|$)/
const auth = useAuthStore()
const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
// A business page (/<slug>) opens instantly too; /auth and /onboarding are app screens.
const BUSINESS = /^\/[a-z0-9][a-z0-9-]{2,39}\/?$/
const isPublic = (p: string) => PUBLIC.test(p) || (BUSINESS.test(p) && !['/auth', '/onboarding'].includes(p.replace(/\/$/, '')))
const show = ref(!sessionStorage.getItem(SEEN) && !isPublic(location.pathname))

onMounted(async () => {
  if (!show.value) return
  sessionStorage.setItem(SEEN, '1')
  const minimum = new Promise((r) => setTimeout(r, reduced ? 600 : 1650))
  await Promise.all([minimum, auth.init().catch(() => undefined)])
  show.value = false
})
</script>

<template>
  <Transition name="splash">
    <div v-if="show" class="splash night fixed inset-0 z-[100] grid place-items-center" role="status" :aria-label="t('common.appName')" data-testid="splash">
      <div class="grid justify-items-center gap-5 text-center">
        <span class="mark"><AppLogo :size="104" draw /></span>
        <p class="name text-[2.25rem] font-bold leading-none text-white">{{ t('common.appName') }}</p>
        <p class="line text-lg font-semibold text-white/70">{{ t('common.tagline') }}</p>
      </div>
      <span class="lane-track" aria-hidden="true"><span class="lane-dash" /></span>
    </div>
  </Transition>
</template>

<style scoped>
.splash { padding: env(safe-area-inset-top) 1.5rem env(safe-area-inset-bottom); }
.mark { animation: rise 520ms var(--ease-out-soft) both; }
.name { animation: rise 520ms 380ms var(--ease-out-soft) both; }
.line { animation: rise 520ms 620ms var(--ease-out-soft) both; }
/* The road moving under you: a lane line at the bottom, drawn toward the reading direction. */
.lane-track { position: absolute; inset-inline: 0; bottom: max(2.5rem, env(safe-area-inset-bottom)); height: 3px; overflow: hidden; opacity: 0.9; }
.lane-dash { position: absolute; inset-block: 0; inset-inline-start: 0; width: 200%;
  background: repeating-linear-gradient(90deg, var(--color-plate) 0 22px, transparent 22px 40px); animation: drive 900ms linear infinite; }
[dir='rtl'] .lane-dash { animation-name: drive-rtl; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes drive { from { transform: translateX(0); } to { transform: translateX(-40px); } }
@keyframes drive-rtl { from { transform: translateX(0); } to { transform: translateX(40px); } }
.splash-leave-active { transition: opacity 360ms var(--ease-out-soft), transform 360ms var(--ease-out-soft); }
.splash-leave-to { opacity: 0; transform: scale(1.03); }
@media (prefers-reduced-motion: reduce) {
  .mark, .name, .line, .lane-dash { animation: none; }
  .splash-leave-active { transition: opacity 160ms; }
  .splash-leave-to { transform: none; }
}
</style>
