<script setup lang="ts">
// Settings row: put Winker on the home screen. One tap where the browser allows it, the two
// Safari steps on iPhone, nothing once it is installed.
import { computed, ref } from 'vue'
import { Download, Share, SquarePlus, Check } from '@lucide/vue'
import { t } from '@/i18n'
import { install, installMode, promptInstall } from '@/lib/install'
import AppLogo from '@/components/ui/AppLogo.vue'

const mode = computed(() => { void install.deferred; void install.installed; return installMode() })
const showSteps = ref(false)
async function go() {
  if (mode.value === 'prompt') await promptInstall()
  else showSteps.value = !showSteps.value
}
defineOptions({ inheritAttrs: false })
</script>

<template>
  <section v-bind="$attrs" v-if="mode !== 'none'" class="card overflow-hidden" data-testid="install-card">
    <div class="flex items-center gap-4 p-4">
      <AppLogo :size="44" />
      <div class="min-w-0 flex-1">
        <p class="font-bold leading-tight hyphens-auto [overflow-wrap:anywhere]">{{ t('device.install.title') }}</p>
        <p class="text-sm text-muted hyphens-auto [overflow-wrap:anywhere]">{{ mode === 'installed' ? t('device.install.done') : t('device.install.text') }}</p>
      </div>
      <span v-if="mode === 'installed'" class="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-brand"><Check :size="18" /></span>
      <button v-else type="button" class="btn btn-plate btn-sm shrink-0" data-testid="install-go" @click="go">
        <Download :size="16" />{{ t('device.install.cta') }}
      </button>
    </div>
    <ol v-if="showSteps && mode === 'ios'" class="grid gap-2 border-t border-line bg-paper px-4 py-3 text-sm text-ink-2" data-testid="install-steps">
      <li class="flex items-center gap-2"><span class="step">1</span>{{ t('device.install.ios1') }} <Share :size="16" class="text-info" /></li>
      <li class="flex items-center gap-2"><span class="step">2</span>{{ t('device.install.ios2') }} <SquarePlus :size="16" /></li>
      <li class="flex items-center gap-2"><span class="step">3</span>{{ t('device.install.ios3') }}</li>
    </ol>
  </section>
</template>

<style scoped>
.step { display: grid; place-items: center; width: 1.375rem; height: 1.375rem; flex-shrink: 0; border-radius: 999px; background: var(--color-ink); color: var(--color-plate); font-size: 0.75rem; font-weight: 700; }
</style>
