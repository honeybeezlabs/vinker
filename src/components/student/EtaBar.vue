<script setup lang="ts">
// Before a lesson: "on my way", "5 min late", "10 min late", "I'm here". One tap tells the
// instructor (a message in their language, and the status on their next-lesson card). Shown from
// two hours before the lesson until it ends; the server holds the same window.
import { computed, onBeforeUnmount, ref } from 'vue'
import { Car, Clock3, MapPinCheck } from '@lucide/vue'
import { t } from '@/i18n'
import { lessonEta, type EtaStatus, type LessonWithStudent } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'

const props = defineProps<{ lesson: LessonWithStudent }>()
const toast = useToast()
const now = ref(Date.now())
const timer = window.setInterval(() => (now.value = Date.now()), 30_000)
onBeforeUnmount(() => window.clearInterval(timer))

const open = computed(() => now.value >= Date.parse(props.lesson.starts_at) - 2 * 3600_000 && now.value <= Date.parse(props.lesson.ends_at))
const sent = ref<EtaStatus | null>((props.lesson.student_status as EtaStatus | null) ?? null)
const busy = ref<EtaStatus | null>(null)
const OPTIONS: Array<{ key: EtaStatus; icon: unknown }> = [
  { key: 'on_way', icon: Car }, { key: 'late5', icon: Clock3 }, { key: 'late10', icon: Clock3 }, { key: 'arrived', icon: MapPinCheck },
]

async function send(s: EtaStatus) {
  busy.value = s
  try {
    await lessonEta(props.lesson.id, s)
    sent.value = s
    haptics.confirm()
    toast.success(t('eta.sent'))
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
</script>

<template>
  <section v-if="open" class="fade-up mt-3" :aria-label="t('eta.title')" data-testid="eta-bar">
    <p class="mb-2 text-sm font-semibold text-ink-2">{{ sent ? t('eta.told', { status: t(`eta.${sent}`) }) : t('eta.title') }}</p>
    <div class="grid grid-cols-4 gap-2">
      <button
        v-for="o in OPTIONS" :key="o.key" type="button" class="eta-btn" :class="{ on: sent === o.key }" :disabled="busy !== null"
        :aria-pressed="sent === o.key" :data-testid="`eta-${o.key}`" @click="send(o.key)"
      >
        <component :is="o.icon" :size="19" />
        <span class="text-[0.75rem] font-bold leading-tight">{{ t(`eta.${o.key}`) }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.eta-btn { display: grid; justify-items: center; gap: 0.25rem; padding: 0.625rem 0.25rem; border-radius: 1rem; background: var(--color-surface); box-shadow: 0 0 0 1px var(--color-line), var(--shadow-card); color: var(--color-ink-2); text-align: center; transition: transform 120ms, background-color 180ms, color 180ms; }
.eta-btn:active { transform: scale(0.95); }
.eta-btn.on { background: var(--color-ink); color: var(--color-plate); box-shadow: var(--shadow-float); }
.eta-btn:disabled { opacity: 0.6; }
@media (prefers-reduced-motion: reduce) { .eta-btn { transition: none; } }
</style>
