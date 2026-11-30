<script setup lang="ts">
// The home-screen nudge: once the person knows their way around (tour seen, terms accepted), a card
// above the dock invites them to install. "Not now" rests it for two weeks; installing ends it.
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Download, X } from '@lucide/vue'
import { t } from '@/i18n'
import { TERMS_VERSION } from '@/lib/legal'
import { install, installMode, nudgeResting, promptInstall, restNudge } from '@/lib/install'
import { tour } from '@/lib/tour'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'

const auth = useAuthStore()
const route = useRoute()
const resting = ref(nudgeResting())
const steps = ref(false)
const mode = computed(() => { void install.deferred; void install.installed; return installMode() })
const show = computed(() => !resting.value && !tour.active
  && (route.name === 'i-home' || route.name === 's-home')
  && !!auth.profile?.tour_seen_at && auth.profile?.terms_version === TERMS_VERSION
  && (mode.value === 'prompt' || mode.value === 'ios'))

async function go() {
  if (mode.value === 'prompt') { if (await promptInstall()) resting.value = true }
  else steps.value = true
}
function later() { restNudge(); resting.value = true }
</script>

<template>
  <Transition name="nudge">
    <aside v-if="show" class="nudge night fixed inset-x-3 z-30 mx-auto max-w-md rounded-[1.4rem] p-4" role="complementary" :aria-label="t('device.install.title')" data-testid="install-nudge">
      <div class="flex items-center gap-3">
        <AppLogo :size="40" draw />
        <div class="min-w-0 flex-1">
          <p class="font-bold leading-tight text-white">{{ t('device.install.nudgeTitle') }}</p>
          <p class="text-sm text-white/70">{{ steps ? t('device.install.iosShort') : t('device.install.nudgeText') }}</p>
        </div>
        <button type="button" class="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10" :aria-label="t('device.install.later')" data-testid="install-later" @click="later"><X :size="17" /></button>
      </div>
      <button v-if="!steps" type="button" class="btn btn-plate btn-block mt-3" data-testid="install-nudge-go" @click="go"><Download :size="17" />{{ t('device.install.cta') }}</button>
    </aside>
  </Transition>
</template>

<style scoped>
.nudge { bottom: calc(6rem + env(safe-area-inset-bottom)); box-shadow: var(--shadow-ink), 0 0 0 1px rgb(255 255 255 / 0.1); }
.nudge-enter-active { transition: transform 420ms var(--ease-spring), opacity 260ms; }
.nudge-leave-active { transition: transform 220ms ease-in, opacity 200ms; }
.nudge-enter-from, .nudge-leave-to { transform: translateY(1.5rem); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .nudge-enter-active, .nudge-leave-active { transition: opacity 150ms; } .nudge-enter-from, .nudge-leave-to { transform: none; } }
</style>
