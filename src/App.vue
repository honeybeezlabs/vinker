<script setup lang="ts">
// Screens slide the way you travelled: a deeper page comes in from the inline end (the left in
// Hebrew and Arabic, the right in Russian) and going back slides the other way. Tab switches cross-fade.
// --nav-x flips the sign of every slide when the page runs left-to-right.
import { ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { t } from '@/i18n'
import OfflineBanner from '@/components/ui/OfflineBanner.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import TermsBanner from '@/components/pilot/TermsBanner.vue'
import SplashScreen from '@/components/ui/SplashScreen.vue'
import AppTour from '@/components/tour/AppTour.vue'
import InstallNudge from '@/components/device/InstallNudge.vue'

const route = useRoute()
const transition = ref('fade')
const depth = (path: string) => path.split('/').filter(Boolean).length

// The tab title and description follow the language (index.html carries the Hebrew defaults).
watchEffect(() => {
  document.title = t('ui.meta.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('ui.meta.description'))
})

watch(() => route.fullPath, (to, from) => {
  if (!from) return
  const d = depth(to) - depth(from)
  transition.value = d > 0 ? 'push' : d < 0 ? 'pop' : 'fade'
})
</script>

<template>
  <OfflineBanner />
  <RouterView v-slot="{ Component }">
    <Transition :name="transition" mode="out-in">
      <component :is="Component" :key="route.matched[1]?.path ?? route.path" />
    </Transition>
  </RouterView>
  <TermsBanner />
  <ToastHost />
  <InstallNudge />
  <AppTour />
  <SplashScreen />
</template>

<style>
:root { --nav-x: 1; }
:root[dir='ltr'] { --nav-x: -1; }

.fade-enter-active, .fade-leave-active { transition: opacity 180ms var(--ease-out-soft); }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.push-enter-active, .pop-enter-active { transition: transform 280ms var(--ease-out-soft), opacity 240ms; }
.push-leave-active, .pop-leave-active { transition: transform 200ms ease-in, opacity 160ms; }
.push-enter-from { transform: translateX(calc(-24px * var(--nav-x))); opacity: 0; }
.push-leave-to { transform: translateX(calc(16px * var(--nav-x))); opacity: 0; }
.pop-enter-from { transform: translateX(calc(24px * var(--nav-x))); opacity: 0; }
.pop-leave-to { transform: translateX(calc(-16px * var(--nav-x))); opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .push-enter-active, .pop-enter-active, .push-leave-active, .pop-leave-active { transition: opacity 120ms; }
  .push-enter-from, .push-leave-to, .pop-enter-from, .pop-leave-to { transform: none; }
}
</style>
