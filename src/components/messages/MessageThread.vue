<script setup lang="ts">
// One conversation between a student and their instructor. Mine sit at the inline end on
// asphalt; theirs on white with a translate action. Days are separated, the composer stays
// pinned above the dock, new messages arrive live, and opening the thread reads it.
import DictateButton from '@/components/device/DictateButton.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { SendHorizontal, CheckCheck, Check } from '@lucide/vue'
import { isRtl, t } from '@/i18n'
import { MAX_MESSAGE, groupByDay, listMessages, markMessagesRead, onMessages, sendMessage, upsertMessage, type Message } from '@/lib/messages'
import { humanError } from '@/lib/errors'
import { formatDayLong, formatTime, todayKey, addDaysKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import EmptyState from '@/components/ui/EmptyState.vue'
import TranslateText from './TranslateText.vue'

const props = defineProps<{ studentId: string; instructorId: string; counterpartName: string; counterpartJoined?: boolean }>()
const auth = useAuthStore()
const toast = useToast()

const list = useAsync(() => `messages:thread:${props.studentId}`, () => listMessages(props.studentId))
const items = ref<Message[]>([])
watch(() => list.data.value, (v) => { if (v) items.value = v }, { immediate: true })
watch(() => list.error.value, (e) => e && toast.error(humanError(e)))

const meId = computed(() => auth.userId)
// On the instructor side, the instructor's own messages and the school owner's (writing for an employee) are both "ours".
const isMine = (m: Pick<Message, 'sender_id'>) => m.sender_id === meId.value || (auth.role === 'instructor' && m.sender_id === props.instructorId)
const isStudent = computed(() => auth.role === 'student')
const days = computed(() => groupByDay(items.value))
const lastMine = computed(() => [...items.value].reverse().find((m) => isMine(m)) ?? null)

function dayLabel(key: string) {
  const today = todayKey()
  if (key === today) return t('common.today')
  if (key === addDaysKey(today, -1)) return t('messages.yesterday')
  return formatDayLong(`${key}T12:00:00`)
}

// ---- reading
let readTimer: number | undefined
function markRead() {
  window.clearTimeout(readTimer)
  readTimer = window.setTimeout(async () => {
    if (document.visibilityState !== 'visible') return
    if (!items.value.some((m) => !isMine(m) && !m.read_at)) return
    try { await markMessagesRead(props.studentId); invalidate('messages:unread'); invalidate('notifications:') } catch { /* next view retries */ }
  }, 400)
}
const onVisible = () => { if (document.visibilityState === 'visible') markRead() }

// ---- scrolling: the page scrolls, the thread sits at the bottom of it
async function toBottom(smooth = false) {
  await nextTick()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !reduce ? 'smooth' : 'auto' })
}
watch(() => list.data.value, (v) => { if (v) { void toBottom(); markRead() } }, { immediate: true })

let unsub: (() => void) | null = null
onMounted(() => {
  unsub = onMessages((m) => {
    const isNew = !items.value.some((x) => x.id === m.id)
    items.value = upsertMessage(items.value, m)
    if (isNew) {
      if (!isMine(m)) { haptics.tap(); markRead() }
      void toBottom(true)
    }
  }, props.studentId)
  document.addEventListener('visibilitychange', onVisible)
})
onUnmounted(() => { unsub?.(); window.clearTimeout(readTimer); document.removeEventListener('visibilitychange', onVisible) })

// ---- composing
const draft = ref('')
const sending = ref(false)
const box = ref<HTMLTextAreaElement | null>(null)
const canSend = computed(() => !!draft.value.trim() && draft.value.length <= MAX_MESSAGE && !sending.value)
const nearLimit = computed(() => draft.value.length > MAX_MESSAGE - 200)

function grow() {
  const el = box.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`
}
async function send() {
  if (!canSend.value || !meId.value) return
  sending.value = true
  const body = draft.value
  try {
    const m = await sendMessage(props.studentId, props.instructorId, meId.value, body)
    items.value = upsertMessage(items.value, m)
    draft.value = ''
    await nextTick(); grow()
    haptics.confirm()
    void toBottom(true)
    invalidate(`messages:thread:${props.studentId}`)
  } catch (e) {
    haptics.error()
    toast.error(humanError(e, t('messages.failed')))
  } finally {
    sending.value = false
    box.value?.focus()
  }
}
function onKey(e: KeyboardEvent) {
  // Enter sends on a keyboard-and-mouse device; on a phone Enter is a new line and the button sends.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); void send() }
}
</script>

<template>
  <section class="thread grid min-w-0 grid-cols-1" :aria-label="t('messages.thread', { name: counterpartName })" data-testid="message-thread">
    <div v-if="list.loading.value" class="grid gap-3 pb-4" aria-busy="true">
      <div class="skeleton h-12 w-2/3 rounded-2xl" />
      <div class="skeleton ms-auto h-16 w-3/5 rounded-2xl" />
      <div class="skeleton h-10 w-1/2 rounded-2xl" />
    </div>

    <template v-else>
      <p v-if="!isStudent && counterpartJoined === false" class="mb-4 rounded-xl bg-amber-100 px-4 py-3 text-sm text-ink-2">{{ t('messages.notJoined', { name: counterpartName }) }}</p>

      <EmptyState v-if="!items.length" :title="t('messages.empty.title')" :text="isStudent ? t('messages.empty.textStudent') : t('messages.empty.textInstructor', { name: counterpartName })" />

      <ol v-else class="grid gap-1.5 pb-4" aria-live="polite" aria-relevant="additions">
        <template v-for="d in days" :key="d.day">
          <li class="day my-3 flex items-center gap-3 text-xs font-bold text-muted" role="separator">
            <span class="h-px flex-1 bg-line" aria-hidden="true" /><span>{{ dayLabel(d.day) }}</span><span class="h-px flex-1 bg-line" aria-hidden="true" />
          </li>
          <li
            v-for="m in d.items" :key="m.id" class="flex" :class="isMine(m) ? 'justify-end' : 'justify-start'"
            :data-testid="isMine(m) ? 'message-mine' : 'message-theirs'"
          >
            <div
              class="bubble max-w-[85%] min-w-0 px-3.5 py-2.5 text-[0.9375rem]"
              :class="isMine(m) ? 'mine rounded-2xl rounded-ee-md bg-asphalt text-white' : 'theirs rounded-2xl rounded-es-md bg-surface'"
            >
              <span class="sr-only">{{ isMine(m) ? t('messages.mine') : t('messages.theirs', { name: counterpartName }) }}</span>
              <p v-if="isMine(m)" dir="auto" class="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{{ m.body }}</p>
              <TranslateText v-else :text="m.body" />
              <p class="mt-1 flex items-center justify-end gap-1 text-[0.6875rem]" :class="isMine(m) ? 'text-white/55' : 'text-muted'">
                <span class="num" dir="ltr">{{ formatTime(m.created_at) }}</span>
                <template v-if="lastMine && m.id === lastMine.id">
                  <CheckCheck v-if="m.read_at" :size="13" class="text-plate" aria-hidden="true" /><Check v-else :size="13" aria-hidden="true" />
                  <span>{{ m.read_at ? t('messages.read') : t('messages.sent') }}</span>
                </template>
              </p>
            </div>
          </li>
        </template>
      </ol>
    </template>

    <form class="composer sticky z-20 -mx-1 flex items-end gap-2 rounded-[1.4rem] bg-surface p-1.5" @submit.prevent="send">
      <label class="sr-only" for="message-box">{{ t('messages.placeholder') }}</label>
      <textarea
        id="message-box" ref="box" v-model="draft" rows="1" dir="auto" :maxlength="MAX_MESSAGE" :placeholder="t('messages.placeholder')"
        class="min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[0.9375rem] leading-snug outline-none"
        data-testid="message-input" @input="grow" @keydown="onKey"
      />
      <DictateButton v-model="draft" :max="MAX_MESSAGE" />
      <button type="submit" class="btn btn-plate btn-icon shrink-0" :disabled="!canSend" :aria-label="sending ? t('messages.sending') : t('messages.send')" data-testid="message-send">
        <SendHorizontal :size="20" :class="isRtl ? '-scale-x-100' : ''" />
      </button>
    </form>
    <p v-if="nearLimit" class="mt-1 text-end text-xs text-muted num">{{ t('messages.counter', { n: draft.length, max: MAX_MESSAGE }) }}</p>
  </section>
</template>

<style scoped>
.composer { bottom: calc(5.6rem + env(safe-area-inset-bottom)); box-shadow: 0 0 0 1px var(--color-line), 0 10px 30px -12px rgb(11 13 18 / 0.35); }
.composer:focus-within { box-shadow: 0 0 0 1.5px var(--color-ink), 0 10px 30px -12px rgb(11 13 18 / 0.35); }
.theirs { box-shadow: 0 0 0 1px var(--color-line), var(--shadow-card); }
.bubble { animation: pop-in 220ms var(--ease-out-soft) both; }
@keyframes pop-in { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .bubble { animation: none; } }
</style>
