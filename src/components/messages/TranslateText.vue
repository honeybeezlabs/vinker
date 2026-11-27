<script setup lang="ts">
// A piece of someone else's writing, with a "translate" action when it is probably in another
// language than the reader's. On Chrome desktop it translates on the device; elsewhere it is a
// link to Google Translate's free page. Nothing is sent anywhere until the reader taps.
import { computed, ref, watch } from 'vue'
import { Languages, ExternalLink } from '@lucide/vue'
import { t } from '@/i18n'
import { TranslateUnavailable, googleTranslateUrl, languageName, likelyDiffers, translateOnDevice, translatorSupport } from '@/lib/translate'
import { useReaderLanguage } from '@/composables/useReaderLanguage'

const props = defineProps<{ text: string; textClass?: string }>()
const target = useReaderLanguage()

const native = translatorSupport() === 'native'
const state = ref<'idle' | 'working' | 'done' | 'failed'>('idle')
const progress = ref<number | null>(null)
const translation = ref<string | null>(null)
const showing = ref(true)
watch(() => [props.text, target.value], () => { state.value = 'idle'; translation.value = null; progress.value = null })

const offer = computed(() => !!props.text.trim() && likelyDiffers(props.text, target.value))
const lang = computed(() => languageName(target.value))
const webUrl = computed(() => googleTranslateUrl(props.text, target.value))

async function translate() {
  if (translation.value) { showing.value = true; state.value = 'done'; return }
  state.value = 'working'
  progress.value = null
  try {
    translation.value = await translateOnDevice(props.text, target.value, (loaded) => { progress.value = Math.round(loaded * 100) })
    showing.value = true
    state.value = 'done'
  } catch (e) {
    state.value = e instanceof TranslateUnavailable && e.reason === 'same_language' ? 'idle' : 'failed'
  }
}
</script>

<template>
  <div class="min-w-0">
    <p dir="auto" class="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]" :class="textClass">{{ text }}</p>

    <div v-if="state === 'done' && translation && showing" class="mt-2 rounded-xl bg-info-100/60 px-3 py-2" data-testid="translation">
      <p class="flex items-center gap-1 text-[0.6875rem] font-bold text-info"><Languages :size="12" />{{ t('translate.label') }} · {{ lang }}</p>
      <p dir="auto" class="mt-0.5 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{{ translation }}</p>
      <p class="mt-1 text-[0.6875rem] text-muted">{{ t('translate.onDevice') }}</p>
    </div>

    <div v-if="offer" class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <template v-if="native">
        <button v-if="state === 'idle' || (state === 'done' && !showing)" type="button" class="tr-action" data-testid="translate-button" @click="translate">
          <Languages :size="14" />{{ state === 'done' ? t('translate.showTranslation') : t('translate.to', { lang }) }}
        </button>
        <span v-else-if="state === 'working'" class="tr-action text-muted" role="status">
          <span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden="true" />{{ progress !== null && progress < 100 ? t('translate.downloading', { pct: progress }) : t('translate.working') }}
        </span>
        <button v-else-if="state === 'done'" type="button" class="tr-action" @click="showing = false">{{ t('translate.showOriginal') }}</button>
        <template v-else>
          <span class="text-muted">{{ t('translate.unavailable') }}</span>
          <a :href="webUrl" target="_blank" rel="noopener noreferrer" class="tr-action" :title="t('translate.webHint')" data-testid="translate-link"><ExternalLink :size="13" />{{ t('translate.openWeb') }}</a>
        </template>
      </template>
      <a v-else :href="webUrl" target="_blank" rel="noopener noreferrer" class="tr-action" :title="t('translate.webHint')" :aria-label="`${t('translate.web', { lang })}. ${t('translate.webHint')}`" data-testid="translate-link">
        <Languages :size="14" />{{ t('translate.web', { lang }) }}<ExternalLink :size="12" class="opacity-60" />
      </a>
    </div>
  </div>
</template>

<style scoped>
.tr-action { display: inline-flex; align-items: center; gap: 0.3rem; min-height: 1.75rem; font-weight: 700; color: var(--color-info); border-radius: 0.5rem; text-align: start; }
button.tr-action:hover, a.tr-action:hover { text-decoration: underline; }
</style>
