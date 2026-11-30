<script setup lang="ts">
// Dictate into a text box: tap, speak, the words are appended. Hands busy, eyes on the road in the
// car park: an instructor says the lesson summary instead of typing it. Hidden where the browser
// has no speech recognition (Firefox). Language follows the app.
import { onBeforeUnmount, ref } from 'vue'
import { Mic, Square } from '@lucide/vue'
import { locale, t } from '@/i18n'
import { SPEECH_LANG, recognitionCtor, type Recognition } from '@/lib/speech'
import { haptics } from '@/composables/useHaptics'

const text = defineModel<string>({ default: '' })
const props = defineProps<{ max?: number }>()
const Ctor = recognitionCtor()
const listening = ref(false)
let rec: Recognition | null = null

function toggle() {
  if (listening.value) { rec?.stop(); return }
  if (!Ctor) return
  rec = new Ctor()
  rec.lang = SPEECH_LANG[locale.value]
  rec.interimResults = false
  rec.continuous = true
  rec.maxAlternatives = 1
  rec.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (!r?.isFinal) continue
      const said = r[0]?.transcript.trim()
      if (!said) continue
      const next = text.value ? `${text.value.replace(/\s+$/, '')} ${said}` : said
      text.value = props.max ? next.slice(0, props.max) : next
    }
  }
  rec.onerror = () => { listening.value = false }
  rec.onend = () => { listening.value = false }
  rec.start()
  listening.value = true
  haptics.tap()
}
onBeforeUnmount(() => rec?.abort())
</script>

<template>
  <button
    v-if="Ctor" type="button" class="dictate btn btn-icon shrink-0" :class="listening ? 'on' : 'btn-ghost'"
    :aria-label="listening ? t('device.dictate.stop') : t('device.dictate.start')" :aria-pressed="listening" data-testid="dictate" @click="toggle"
  >
    <Square v-if="listening" :size="16" fill="currentColor" /><Mic v-else :size="19" />
  </button>
</template>

<style scoped>
.dictate.on { background: var(--color-danger); color: #fff; animation: rec 1.2s ease-in-out infinite; }
@keyframes rec { 50% { box-shadow: 0 0 0 6px rgb(229 56 59 / 0.2); } }
@media (prefers-reduced-motion: reduce) { .dictate.on { animation: none; } }
</style>
