<script setup lang="ts">
// The privacy policy (a draft pending legal review). Public: readable before sign-up, in any of the three languages.
import { onUnmounted, watchEffect } from 'vue'
import { ChevronLeft } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, locale, setLocale, t } from '@/i18n'
import TopBar from '@/components/ui/TopBar.vue'
import LegalDocument from '@/components/pilot/LegalDocument.vue'

// The page names the tab while it is open; App.vue's title comes back on the way out.
watchEffect(() => { document.title = `${t('legal.privacy.title')} · ${t('ui.meta.title')}` })
onUnmounted(() => { document.title = t('ui.meta.title') })
</script>

<template>
  <main class="screen screen--bare">
    <TopBar back>
      <template #end>
        <div class="flex gap-1" role="group" :aria-label="t('legal.language')">
          <button
            v-for="l in LOCALES" :key="l" type="button" class="btn btn-sm lang" :class="locale === l ? 'btn-primary' : 'btn-ghost'"
            :aria-pressed="locale === l" :lang="l" @click="setLocale(l)"
          >
            {{ LOCALE_NAMES[l] }}
          </button>
        </div>
      </template>
    </TopBar>

    <LegalDocument doc="privacy" />

    <footer class="mt-6 grid gap-2">
      <p class="eyebrow">{{ t('legal.seeAlso') }}</p>
      <RouterLink to="/terms" class="card card-press flex items-center gap-3 p-4">
        <span class="min-w-0 flex-1 font-bold">{{ t('legal.terms.title') }}</span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
      </RouterLink>
      <RouterLink to="/accessibility" class="card card-press flex items-center gap-3 p-4">
        <span class="min-w-0 flex-1 font-bold">{{ t('legal.accessibility.title') }}</span>
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
      </RouterLink>
      <RouterLink to="/" class="btn btn-secondary btn-block mt-2">{{ t('legal.home') }}</RouterLink>
    </footer>
  </main>
</template>

<style scoped>
.lang { padding-inline: 0.625rem; }
</style>
