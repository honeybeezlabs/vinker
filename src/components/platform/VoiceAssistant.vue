<script setup lang="ts">
// The send arrow is drawn pointing right (forward in LTR); in RTL it is flipped from the template.
// Never do this in CSS with a document-direction selector: the build turned one into a bare
// [dir=rtl] rule that mirrored every Hebrew screen.
// Hands-free help for an instructor who is driving with a student: tap the mic, ask, hear the answer.
// Voice first, glanceable second (one big line on a dark panel), typing as the fallback (e.g. Firefox).
// Calling someone always waits for a tap on the screen.
import { computed, onUnmounted, ref } from 'vue'
import { Keyboard, Mic, MicOff, Phone, Send, VolumeX } from '@lucide/vue'
import { locale, t, isRtl } from '@/i18n'
import { addDaysKey, formatTime, relativeDayLabel, todayKey } from '@/lib/time'
import { lessonsBetween, listNotes, listStudents, type LessonWithStudent } from '@/lib/api'
import type { Student } from '@/lib/supabase'
import { LESSON_KINDS, type LessonKind } from '@/lib/domain'
import { formatIsraeliPhone, telHref } from '@/lib/phone'
import { humanError } from '@/lib/errors'
import { findStudent, parseIntent, type Intent } from '@/lib/voiceIntents'
import { SPEECH_LANG, canSpeak, recognitionCtor, speak, stopSpeaking, type Recognition } from '@/lib/speech'
import { haptics } from '@/composables/useHaptics'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const toast = useToast()
const Rec = recognitionCtor()
const canListen = !!Rec
const canTalk = canSpeak()

const open = ref(false)
const listening = ref(false)
const thinking = ref(false)
const speaking = ref(false)
const heard = ref('')
const typed = ref('')
// The text box stays folded when the mic works: the sheet would focus it and pop the keyboard.
const typing = ref(!canListen)
const notice = ref<string | null>(null)
interface Reply { text: string; lines?: string[]; call?: { name: string; phone: string }; options?: Student[]; intent?: Intent; tone?: 'ok' | 'miss' }
const reply = ref<Reply | null>(null)
let rec: Recognition | null = null

const examples = computed(() => [t('voice.examples.next'), t('voice.examples.today'), t('voice.examples.schedule')])

function openPanel() {
  open.value = true
  reply.value = null
  heard.value = ''
  notice.value = canListen ? null : t('voice.unsupported')
  if (canListen) listen()
}
function closePanel() {
  open.value = false
  rec?.abort()
  rec = null
  listening.value = false
  hush()
}
function hush() { stopSpeaking(); speaking.value = false }

function listen() {
  if (!Rec) return
  if (listening.value) { rec?.stop(); return }
  hush()
  notice.value = null
  heard.value = ''
  let final = ''
  const r = new Rec()
  r.lang = SPEECH_LANG[locale.value]
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1
  r.onresult = (e) => {
    let text = ''
    for (let i = 0; i < e.results.length; i++) text += e.results[i]![0]?.transcript ?? ''
    heard.value = text.trim()
    const lastResult = e.results[e.results.length - 1]
    if (lastResult?.isFinal) final = heard.value
  }
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') notice.value = t('voice.micBlocked')
    else if (e.error === 'no-speech') notice.value = t('voice.noSpeech')
    else if (e.error !== 'aborted') notice.value = t('voice.listenFailed')
  }
  r.onend = () => {
    listening.value = false
    rec = null
    const text = final || heard.value
    if (text && open.value) void run(text)
  }
  try {
    r.start()
    rec = r
    listening.value = true
    haptics.tap()
  } catch {
    notice.value = t('voice.listenFailed')
  }
}

function submitTyped() {
  const text = typed.value.trim()
  if (!text) return
  heard.value = text
  typed.value = ''
  void run(text)
}

// ---- answers ---------------------------------------------------------------

const say = (r: Reply) => {
  reply.value = r
  if (canTalk) speaking.value = speak([r.text, ...(r.lines ?? [])].join('. '), SPEECH_LANG[locale.value], () => { speaking.value = false })
}
const nameOf = (s: Pick<Student, 'full_name'> | null | undefined) => s?.full_name ?? t('voice.someone')
const when = (l: LessonWithStudent) => {
  const day = relativeDayLabel(l.starts_at)
  // Mid-sentence in Russian "Сегодня" reads "сегодня"; Hebrew and Arabic have no case.
  return t('voice.when', { day: locale.value === 'ru' ? day.charAt(0).toLowerCase() + day.slice(1) : day, time: formatTime(l.starts_at) })
}
const scheduled = (rows: LessonWithStudent[]) => rows.filter((l) => l.status === 'scheduled')

let studentsCache: Promise<Student[]> | null = null
const students = () => (studentsCache ??= listStudents().catch((e) => { studentsCache = null; throw e }))

/** Lessons from now until `days` ahead, booked and not over. */
async function upcoming(days: number) {
  const today = todayKey()
  const rows = scheduled(await lessonsBetween(today, addDaysKey(today, days)))
  const now = Date.now()
  return rows.filter((l) => new Date(l.ends_at).getTime() > now)
}

async function resolveStudent(name: string, intent: Intent): Promise<Student | null> {
  if (!name) { say({ text: intent.kind === 'call' ? t('voice.answers.callWho') : t('voice.answers.whichStudent'), tone: 'miss' }); return null }
  const { match, options } = findStudent(name, await students())
  if (match) return match
  if (options.length) say({ text: t('voice.answers.which'), options, intent, tone: 'miss' })
  else say({ text: t('voice.answers.notFound', { name }), tone: 'miss' })
  return null
}

async function run(text: string, chosen?: Student) {
  const intent = parseIntent(text)
  thinking.value = true
  try {
    await handle(intent, chosen)
  } catch (e) {
    const msg = humanError(e)
    reply.value = { text: msg, tone: 'miss' }
    toast.error(msg)
  } finally { thinking.value = false }
}

async function handle(intent: Intent, chosen?: Student) {
  switch (intent.kind) {
    case 'next': {
      const next = (await upcoming(14)).find((l) => new Date(l.starts_at).getTime() > Date.now())
      say(next ? { text: t('voice.answers.next', { name: nameOf(next.student), when: when(next) }) } : { text: t('voice.answers.noNext'), tone: 'miss' })
      return
    }
    case 'todayCount': {
      const today = todayKey()
      const rows = scheduled(await lessonsBetween(today, addDaysKey(today, 1)))
      const left = rows.filter((l) => new Date(l.starts_at).getTime() > Date.now()).length
      say({ text: rows.length ? `${t('voice.answers.todayCount', { count: rows.length })} ${t('voice.answers.todayLeft', { count: left })}` : t('voice.answers.todayNone') })
      return
    }
    case 'schedule': {
      const today = todayKey()
      const rows = scheduled(await lessonsBetween(today, addDaysKey(today, 1)))
      if (!rows.length) { say({ text: t('voice.answers.todayNone') }); return }
      const lines = rows.map((l) => {
        const kind = l.kind === 'lesson' ? '' : LESSON_KINDS[l.kind as LessonKind]
        return t(kind ? 'voice.answers.lineKind' : 'voice.answers.line', { time: formatTime(l.starts_at), name: nameOf(l.student), kind })
      })
      say({ text: t('voice.answers.schedule', { count: rows.length }), lines })
      return
    }
    case 'studentNext': {
      const s = chosen ?? (await resolveStudent(intent.name, intent))
      if (!s) return
      const next = (await upcoming(90)).find((l) => l.student_id === s.id)
      say(next ? { text: t('voice.answers.studentNext', { name: s.full_name, when: when(next) }) } : { text: t('voice.answers.studentNone', { name: s.full_name }), tone: 'miss' })
      return
    }
    case 'call': {
      const s = chosen ?? (await resolveStudent(intent.name, intent))
      if (!s) return
      if (!s.phone) { say({ text: t('voice.answers.noPhone', { name: s.full_name }), tone: 'miss' }); return }
      say({ text: t('voice.answers.callConfirm', { name: s.full_name }), call: { name: s.full_name, phone: s.phone } })
      return
    }
    case 'notes': {
      const s = chosen ?? (await resolveStudent(intent.name, intent))
      if (!s) return
      const pinned = (await listNotes(s.id)).filter((n) => n.pinned).map((n) => n.body.trim()).filter(Boolean)
      say(pinned.length ? { text: t('voice.answers.notes', { name: s.full_name }), lines: pinned } : { text: t('voice.answers.notesNone', { name: s.full_name }), tone: 'miss' })
      return
    }
    default:
      say({ text: t('voice.answers.unknown'), tone: 'miss' })
  }
}

function choose(s: Student) {
  const intent = reply.value?.intent
  if (!intent) return
  thinking.value = true
  handle(intent, s).catch((e) => { const msg = humanError(e); reply.value = { text: msg, tone: 'miss' }; toast.error(msg) }).finally(() => { thinking.value = false })
}
function placeCall() { haptics.confirm(); hush() }
function cancelCall() { hush(); reply.value = null }

onUnmounted(() => { rec?.abort(); stopSpeaking() })
</script>

<template>
  <button type="button" class="relative grid h-11 w-11 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper-2" :aria-label="t('voice.open')" data-testid="voice-open" @click="openPanel">
    <Mic :size="22" />
  </button>

  <BottomSheet :open="open" :title="t('voice.title')" @close="closePanel">
    <div class="grid gap-4" data-testid="voice-panel">
      <!-- the mic: big enough to hit without looking -->
      <div v-if="canListen" class="flex items-center gap-4">
        <button
          type="button" class="mic grid h-20 w-20 shrink-0 place-items-center rounded-full" :class="listening ? 'is-on bg-danger text-white' : 'bg-plate text-ink'"
          :aria-pressed="listening" :aria-label="listening ? t('voice.stopListening') : t('voice.listen')" data-testid="voice-mic" @click="listen"
        >
          <MicOff v-if="listening" :size="30" /><Mic v-else :size="32" :stroke-width="2.2" />
        </button>
        <div class="min-w-0 flex-1" aria-live="polite">
          <p class="font-bold">{{ listening ? t('voice.listening') : thinking ? t('voice.thinking') : t('voice.tapToSpeak') }}</p>
          <p v-if="heard" class="clamp-2 mt-0.5 text-sm text-muted">{{ t('voice.heard', { text: heard }) }}</p>
        </div>
      </div>
      <p v-else-if="heard" class="clamp-2 text-sm text-muted">{{ t('voice.heard', { text: heard }) }}</p>

      <p v-if="notice" class="rounded-xl bg-paper-2 px-4 py-3 text-sm text-ink-2" role="status">{{ notice }}</p>

      <!-- the answer, readable at a glance -->
      <section v-if="reply || thinking" class="cockpit p-5" aria-live="polite" data-testid="voice-reply">
        <div class="relative">
          <div v-if="thinking" class="flex items-center gap-3 text-white/70"><Spinner />{{ t('voice.thinking') }}</div>
          <template v-else-if="reply">
            <p class="text-xl font-bold leading-snug" :class="reply.tone === 'miss' ? 'text-white/85' : ''">{{ reply.text }}</p>
            <ul v-if="reply.lines?.length" class="mt-3 grid gap-1.5">
              <li v-for="(line, i) in reply.lines" :key="i" class="flex gap-2 text-base leading-snug"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-plate" aria-hidden="true" /><span class="min-w-0 flex-1">{{ line }}</span></li>
            </ul>
            <div v-if="reply.call" class="mt-4 grid grid-cols-2 gap-2">
              <a :href="telHref(reply.call.phone)" class="btn btn-plate btn-lg" data-testid="voice-call" @click="placeCall"><Phone :size="20" />{{ t('voice.callNow') }}</a>
              <button type="button" class="btn btn-lg bg-white/10 text-white" @click="cancelCall">{{ t('common.actions.cancel') }}</button>
              <p class="col-span-2 text-center text-sm text-white/55" dir="ltr">{{ formatIsraeliPhone(reply.call.phone) }}</p>
            </div>
            <div v-if="reply.options?.length" class="mt-4 grid gap-2">
              <button v-for="s in reply.options" :key="s.id" type="button" class="btn btn-block bg-white/10 text-white" @click="choose(s)">{{ s.full_name }}</button>
            </div>
            <button v-if="speaking" type="button" class="btn btn-sm mt-4 bg-white/10 text-white" @click="hush"><VolumeX :size="16" />{{ t('voice.stopSpeaking') }}</button>
          </template>
        </div>
      </section>

      <!-- one-tap questions -->
      <div>
        <p class="eyebrow mb-2">{{ t('voice.tryThese') }}</p>
        <div class="flex flex-wrap gap-2">
          <button v-for="ex in examples" :key="ex" type="button" class="chip min-h-10 text-sm" :disabled="thinking" @click="heard = ex; run(ex)">{{ ex }}</button>
        </div>
        <p class="mt-2 text-xs leading-relaxed text-muted">{{ t('voice.hints') }}</p>
      </div>

      <!-- typing, for browsers that cannot listen or a noisy cab -->
      <button v-if="!typing" type="button" class="btn btn-ghost btn-sm justify-self-start" data-testid="voice-type" @click="typing = true"><Keyboard :size="16" />{{ t('voice.typeInstead') }}</button>
      <form v-else class="flex items-center gap-2" @submit.prevent="submitTyped">
        <input v-model="typed" class="input min-w-0 flex-1" :placeholder="t('voice.typePlaceholder')" :aria-label="t('voice.typeLabel')" enterkeyhint="send" data-testid="voice-input" />
        <button type="submit" class="btn btn-primary btn-icon shrink-0" :disabled="!typed.trim() || thinking" :aria-label="t('common.actions.send')"><Send :size="18" :class="isRtl ? '-scale-x-100' : ''" /></button>
      </form>
    </div>
  </BottomSheet>
</template>

<style scoped>
.mic { transition: transform var(--dur-fast) var(--ease-spring), background-color var(--dur-fast); box-shadow: var(--shadow-float); }
.mic:active { transform: scale(0.94); }
.mic.is-on { animation: pulse 1.4s var(--ease-out-soft) infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgb(229 56 59 / 0.45); } 100% { box-shadow: 0 0 0 18px rgb(229 56 59 / 0); } }
@media (prefers-reduced-motion: reduce) { .mic { transition: none; } .mic.is-on { animation: none; } }
</style>
