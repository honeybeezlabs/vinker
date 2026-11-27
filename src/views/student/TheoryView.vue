<script setup lang="ts">
// Theory practice on the Ministry's official bank: a cockpit of the student's numbers, practice
// rounds with instant feedback, and a timed mock exam ("מבחן לדוגמה") reviewed at the end.
// Works offline once the bank has loaded; rounds finished offline are saved when the network returns.
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { Flame, Volume2, Square, X, Check, ChevronLeft, ChevronRight, Timer, Languages, WifiOff, BookOpenCheck } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, RTL, locale, t, type Locale } from '@/i18n'
import { LICENCE_CATEGORIES, theoryTag } from '@/lib/domain'
import type { TheoryQuestion } from '@/lib/platform'
import {
  EXAM_MINUTES, EXAM_PASS_MARK, EXAM_QUESTIONS, PRACTICE_SIZES, TOPIC_KEYS, type AttemptLike, type TopicKey,
  attemptsKey, expectedScore, fetchAttempts, flushPending, imageUrl, isMock, loadBank, passedMock, pendingAttempts,
  pickRound, questionsFor, recordAttempt, streakDays, theoryVerdict, topicKey,
} from '@/lib/theory'
import { SPEECH_LANG, canSpeak, speak, stopSpeaking } from '@/lib/speech'
import { humanError } from '@/lib/errors'
import { formatDayShort } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useOnline } from '@/composables/useOnline'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import TopBar from '@/components/ui/TopBar.vue'
import ProgressRing from '@/components/ui/ProgressRing.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'

const auth = useAuthStore()
const toast = useToast()
const { online } = useOnline()
const studentId = computed(() => auth.student?.id ?? null)
const category = computed(() => auth.student?.licence_category ?? 'B')
const tag = computed(() => theoryTag(category.value))

// Answer letters belong to the question's language, not the app's, so they are data here.
const LETTERS: Record<Locale, string[]> = { he: ['א', 'ב', 'ג', 'ד', 'ה', 'ו'], ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و'], ru: ['А', 'Б', 'В', 'Г', 'Д', 'Е'] }

// Read-aloud state (used as soon as the question language is set).
const speechOk = canSpeak()
const speaking = ref(false)

// ---- the bank, in the question language ------------------------------------
const qLang = ref<Locale>(locale.value)
watch(locale, (l) => { if (!round.value) qLang.value = l })
const bank = ref<TheoryQuestion[] | null>(null)
const bankLang = ref<Locale | null>(null)
const bankState = ref<'loading' | 'ready' | 'missing'>('loading')
const heImages = ref<Map<number, string | null> | null>(null)

async function loadQuestions(l: Locale) {
  if (!bank.value) bankState.value = 'loading'
  try {
    const qs = await loadBank(l)
    if (qLang.value !== l) return
    bank.value = qs
    bankLang.value = l
    bankState.value = 'ready'
  } catch (e) {
    if (qLang.value !== l) return
    if (bank.value && bankLang.value) {
      // Keep practising in the language that did load.
      toast.error(t('theory.bank.langMissing'))
      qLang.value = bankLang.value
    } else {
      bankState.value = 'missing'
      if (online.value) toast.error(humanError(e))
    }
  }
  // Some Arabic/Russian rows link their picture over plain http; the Hebrew bank has an https copy.
  if (l !== 'he' && !heImages.value) loadBank('he').then((qs) => { heImages.value = new Map(qs.map((q) => [q.id, q.img])) }).catch(() => {})
}
watch(qLang, (l) => { stopSpeaking(); speaking.value = false; void loadQuestions(l) }, { immediate: true })

const byId = computed(() => new Map((bank.value ?? []).map((q) => [q.id, q])))
const pool = computed(() => (bank.value ? questionsFor(bank.value, tag.value) : []))
const topic = ref<TopicKey | 'all'>('all')
const size = ref<number>(PRACTICE_SIZES[0])
const topicCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const q of pool.value) { const k = topicKey(q.topic); counts[k] = (counts[k] ?? 0) + 1 }
  return counts
})
const topics = computed(() => (['all', ...TOPIC_KEYS] as const).filter((k) => k === 'all' || topicCounts.value[k]))

// ---- the student's numbers -------------------------------------------------
const attempts = useAsync(() => attemptsKey(studentId.value ?? 'none'), () => (studentId.value ? fetchAttempts(studentId.value) : Promise.resolve([])))
watch(() => attempts.error.value, (e) => { if (e && online.value) toast.error(humanError(e)) })
const pendingTick = ref(0)
const mine = computed<AttemptLike[]>(() => {
  void pendingTick.value
  const pending = studentId.value ? pendingAttempts(studentId.value) : []
  return [...pending, ...(attempts.data.value ?? [])].filter((a) => a.category === tag.value).sort((a, b) => b.created_at.localeCompare(a.created_at))
})
const expected = computed(() => expectedScore(mine.value))
const streak = computed(() => streakDays(mine.value))
const verdict = computed(() => theoryVerdict(mine.value))
const lastMock = computed(() => mine.value.find(isMock) ?? null)
const recent = computed(() => mine.value.slice(0, 5))
const verdictText = computed(() => t(`theory.verdict.${verdict.value}`, { n: lastMock.value?.correct ?? 0, total: EXAM_QUESTIONS, pass: EXAM_PASS_MARK }))

async function flush() {
  if (!studentId.value || !pendingAttempts(studentId.value).length) return
  const sent = await flushPending(studentId.value)
  if (sent) { pendingTick.value++; invalidate(attemptsKey(studentId.value)) }
}
watch(online, (on) => { if (on) void flush() })
onMounted(() => { void flush() })

// ---- a round ---------------------------------------------------------------
interface Answer { pick: number; lang: Locale; correct: boolean; text: string }
interface Round { exam: boolean; ids: number[]; first: Map<number, TheoryQuestion>; answers: Record<number, Answer>; index: number; startedAt: number }
interface Result { exam: boolean; total: number; correct: number; seconds: number; passed: boolean; timeUp: boolean; save: 'saved' | 'queued' | 'failed' | 'skipped'; mistakes: number[]; answers: Record<number, Answer> }

const phase = ref<'home' | 'round' | 'result'>('home')
const round = ref<Round | null>(null)
const result = ref<Result | null>(null)
const confirmExit = ref(false)
const imgFailed = reactive<Record<number, boolean>>({})
const now = ref(Date.now())
let timer: number | null = null

/** A round's question in the current language, else as it was when the round began. */
const question = (id: number) => byId.value.get(id) ?? round.value?.first.get(id) ?? null
const current = computed(() => (round.value ? question(round.value.ids[round.value.index]!) : null))
const currentAnswer = computed(() => (round.value && current.value ? round.value.answers[current.value.id] ?? null : null))
const answeredCount = computed(() => (round.value ? Object.keys(round.value.answers).length : 0))
const correctCount = computed(() => (round.value ? Object.values(round.value.answers).filter((a) => a.correct).length : 0))
const qDir = computed(() => (RTL[qLang.value] ? 'rtl' : 'ltr'))

const elapsed = computed(() => (round.value ? Math.max(0, Math.floor((now.value - round.value.startedAt) / 1000)) : 0))
const remaining = computed(() => Math.max(0, EXAM_MINUTES * 60 - elapsed.value))
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

function start(exam: boolean) {
  const source = exam ? pool.value : questionsFor(bank.value ?? [], tag.value, topic.value)
  const picked = pickRound(source, exam ? EXAM_QUESTIONS : size.value)
  if (!picked.length) { toast.error(t('theory.bank.emptyTopic')); return }
  round.value = { exam, ids: picked.map((q) => q.id), first: new Map(picked.map((q) => [q.id, q])), answers: {}, index: 0, startedAt: Date.now() }
  result.value = null
  phase.value = 'round'
  now.value = Date.now()
  stopTimer()
  timer = window.setInterval(() => {
    now.value = Date.now()
    if (round.value?.exam && remaining.value <= 0) void finish(true)
  }, 1000)
  window.scrollTo({ top: 0 })
}
function stopTimer() { if (timer !== null) { window.clearInterval(timer); timer = null } }

function answer(i: number) {
  const r = round.value
  const q = current.value
  if (!r || !q) return
  if (!r.exam && r.answers[q.id]) return // practice: the first answer counts
  r.answers[q.id] = { pick: i, lang: qLang.value, correct: i === q.c, text: q.a[i] ?? '' }
  if (r.exam) haptics.tap()
  else if (i === q.c) haptics.confirm()
  else haptics.error()
}
function go(index: number) {
  const r = round.value
  if (!r) return
  r.index = Math.min(r.ids.length - 1, Math.max(0, index))
}
function next() {
  const r = round.value
  if (!r) return
  if (r.index < r.ids.length - 1) go(r.index + 1)
  else void finish()
}

async function finish(timeUp = false) {
  const r = round.value
  if (!r || phase.value !== 'round') return
  stopTimer()
  stopSpeaking()
  speaking.value = false
  const total = r.exam ? r.ids.length : answeredCount.value
  const correct = Object.values(r.answers).filter((a) => a.correct).length
  const seconds = Math.min(r.exam ? EXAM_MINUTES * 60 : 7200, elapsed.value)
  const mistakes = r.ids.filter((id) => (r.exam || r.answers[id]) && !r.answers[id]?.correct)
  const res: Result = {
    exam: r.exam, total, correct, seconds, timeUp, mistakes, answers: { ...r.answers }, save: 'skipped',
    passed: r.exam && total === EXAM_QUESTIONS && correct >= EXAM_PASS_MARK,
  }
  if (!total) { phase.value = 'home'; round.value = null; return }
  result.value = res
  phase.value = 'result'
  window.scrollTo({ top: 0 })
  if (r.exam) haptics[res.passed ? 'confirm' : 'error']()
  if (!studentId.value) return
  try {
    res.save = await recordAttempt(studentId.value, { category: tag.value, total, correct, exam: r.exam, seconds })
    if (res.save === 'queued') { pendingTick.value++; toast.info(t('theory.result.queued')) }
    else invalidate(attemptsKey(studentId.value))
  } catch (e) {
    res.save = 'failed'
    toast.error(humanError(e))
  }
  result.value = { ...res }
}

function leave() {
  stopTimer()
  stopSpeaking()
  speaking.value = false
  confirmExit.value = false
  round.value = null
  phase.value = 'home'
}
function again() {
  const exam = result.value?.exam ?? false
  round.value = null
  start(exam)
}
function home() { round.value = null; result.value = null; phase.value = 'home'; window.scrollTo({ top: 0 }) }

// ---- read aloud ------------------------------------------------------------
function readAloud(q: TheoryQuestion | null) {
  if (!q) return
  if (speaking.value) { stopSpeaking(); speaking.value = false; return }
  const letters = LETTERS[qLang.value]
  const text = [q.q, ...q.a.map((a, i) => `${letters[i] ?? i + 1}. ${a}`)].join('. \n')
  speaking.value = speak(text, SPEECH_LANG[qLang.value], () => { speaking.value = false })
}
watch(() => current.value?.id, () => { if (speaking.value) { stopSpeaking(); speaking.value = false } })

// ---- pictures ---------------------------------------------------------------
const hasPicture = (q: TheoryQuestion) => typeof q.img === 'string' && /^https?:\/\//.test(q.img)
const pictureOf = (q: TheoryQuestion) => imageUrl(q, heImages.value)

// ---- the answer buttons -----------------------------------------------------
function answerState(q: TheoryQuestion, i: number): 'idle' | 'picked' | 'right' | 'wrong' | 'dim' {
  const a = round.value?.answers[q.id]
  if (round.value?.exam) return a && a.lang === qLang.value && a.pick === i ? 'picked' : 'idle'
  if (!a) return 'idle'
  if (i === q.c) return 'right'
  if (a.lang === qLang.value && a.pick === i) return 'wrong'
  return 'dim'
}
const yourAnswer = (id: number) => {
  const a = result.value?.answers[id]
  if (!a) return null
  const q = question(id)
  return a.lang === qLang.value && q ? q.a[a.pick] ?? a.text : a.text
}

onUnmounted(() => { stopTimer(); stopSpeaking() })
</script>

<template>
  <main class="screen">
    <!-- ============ home: the cockpit and the two ways in -->
    <template v-if="phase === 'home'">
      <TopBar :title="t('theory.title')" :subtitle="t('theory.subtitle', { category: LICENCE_CATEGORIES[category] ?? category })" />

      <div v-if="attempts.loading.value" class="skeleton mb-5 h-56 rounded-[1.75rem]" aria-busy="true" />
      <section v-else class="cockpit fade-up mb-5 p-5" data-testid="theory-cockpit" :aria-label="t('theory.cockpit.label')">
        <div class="relative flex items-center gap-4">
          <div class="shrink-0" aria-hidden="true">
            <ProgressRing :value="expected ?? 0" :target="expected === null ? 0 : EXAM_QUESTIONS" :size="116" dark :label="t('theory.cockpit.expected')" />
          </div>
          <p class="sr-only">{{ expected === null ? t('theory.cockpit.noScore') : t('theory.cockpit.expectedSr', { n: expected, total: EXAM_QUESTIONS }) }}</p>
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold text-white/55">{{ t('theory.cockpit.eyebrow') }}</p>
            <p class="mt-1 text-lg font-bold leading-snug" data-testid="theory-verdict">{{ verdictText }}</p>
            <p class="mt-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold" :class="streak ? 'bg-plate text-ink' : 'bg-white/10 text-white/70'">
              <Flame :size="14" :stroke-width="2.4" />{{ streak ? t('theory.cockpit.streak', { count: streak }) : t('theory.cockpit.noStreak') }}
            </p>
          </div>
        </div>
        <div class="lane relative my-4" aria-hidden="true" />
        <div v-if="recent.length" class="relative grid grid-cols-5 gap-2" role="list" :aria-label="t('theory.cockpit.recent')">
          <div v-for="(a, i) in recent" :key="i" class="text-center" role="listitem">
            <div class="mx-auto flex h-12 w-4 items-end overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <span class="bar block w-full rounded-full" :class="isMock(a) ? (passedMock(a) ? 'bg-brand' : 'bg-plate') : 'bg-white/60'" :style="{ height: `${Math.max(6, (a.correct / a.total) * 100)}%` }" />
            </div>
            <p class="num mt-1.5 text-sm font-bold" dir="ltr">{{ a.correct }}/{{ a.total }}</p>
            <p class="text-[0.6875rem] font-semibold text-white/50">{{ isMock(a) ? t('theory.cockpit.mockShort') : t('theory.cockpit.practiceShort') }}</p>
          </div>
        </div>
        <p v-else class="relative text-sm text-white/60">{{ t('theory.cockpit.recentEmpty') }}</p>
      </section>

      <!-- question language -->
      <div class="fade-up-2 mb-5 flex items-center gap-2" role="group" :aria-label="t('theory.lang.label')">
        <Languages :size="18" class="shrink-0 text-muted" aria-hidden="true" />
        <span class="text-sm font-semibold text-ink-2">{{ t('theory.lang.label') }}</span>
        <div class="ms-auto flex gap-1.5">
          <button v-for="l in LOCALES" :key="l" type="button" class="chip min-h-9 px-3 text-sm" :lang="l" :aria-pressed="qLang === l" :data-testid="`theory-lang-${l}`" @click="qLang = l">{{ LOCALE_NAMES[l] }}</button>
        </div>
      </div>

      <p v-if="!online && bankState === 'ready'" class="mb-4 flex items-center gap-2 rounded-xl bg-paper-2 px-4 py-3 text-sm text-ink-2"><WifiOff :size="16" class="shrink-0" />{{ t('theory.offline') }}</p>

      <div v-if="bankState === 'loading'" class="grid gap-4" aria-busy="true"><div class="skeleton h-52" /><div class="skeleton h-40" /></div>

      <EmptyState v-else-if="bankState === 'missing'" :title="t('theory.bank.missingTitle')" :text="t('theory.bank.missingText')">
        <button type="button" class="btn btn-secondary btn-sm" @click="loadQuestions(qLang)">{{ t('common.actions.retry') }}</button>
      </EmptyState>

      <EmptyState v-else-if="!pool.length" :title="t('theory.bank.emptyClass')" :text="t('theory.bank.emptyClassText')" />

      <template v-else>
        <section class="card fade-up-3 mb-4 p-5" data-testid="theory-practice">
          <p class="eyebrow">{{ t('theory.practice.eyebrow') }}</p>
          <h2 class="h2 mt-0.5">{{ t('theory.practice.title') }}</h2>
          <p class="mt-1 text-sm text-muted">{{ t('theory.practice.text') }}</p>

          <p class="field-label mb-2 mt-4">{{ t('theory.practice.topic') }}</p>
          <div class="flex flex-wrap gap-2" role="group" :aria-label="t('theory.practice.topic')">
            <button v-for="k in topics" :key="k" type="button" class="chip min-h-10 gap-1.5 text-sm" :aria-pressed="topic === k" @click="topic = k">
              {{ t(`theory.topics.${k}`) }}<span class="num text-xs font-semibold opacity-60">{{ k === 'all' ? pool.length : topicCounts[k] }}</span>
            </button>
          </div>

          <p class="field-label mb-2 mt-4">{{ t('theory.practice.length') }}</p>
          <div class="grid grid-cols-2 gap-2" role="group" :aria-label="t('theory.practice.length')">
            <button v-for="n in PRACTICE_SIZES" :key="n" type="button" class="chip text-sm" :aria-pressed="size === n" @click="size = n">{{ t('theory.practice.size', { count: n }) }}</button>
          </div>

          <button type="button" class="btn btn-primary btn-block mt-5" data-testid="theory-start-practice" @click="start(false)"><BookOpenCheck :size="18" />{{ t('theory.practice.start') }}</button>
        </section>

        <section class="cockpit fade-up-4 p-5" data-testid="theory-exam">
          <div class="relative">
            <p class="text-xs font-semibold text-white/55">{{ t('theory.exam.eyebrow') }}</p>
            <h2 class="h2 mt-0.5">{{ t('theory.exam.title') }}</h2>
            <div class="mt-3 grid grid-cols-3 text-center">
              <div><p class="num text-2xl font-bold">{{ EXAM_QUESTIONS }}</p><p class="text-[0.6875rem] font-semibold text-white/55">{{ t('theory.exam.questions') }}</p></div>
              <div class="border-x border-white/10"><p class="num text-2xl font-bold">{{ EXAM_MINUTES }}</p><p class="text-[0.6875rem] font-semibold text-white/55">{{ t('theory.exam.minutes') }}</p></div>
              <div><p class="num text-2xl font-bold text-plate">{{ EXAM_PASS_MARK }}</p><p class="text-[0.6875rem] font-semibold text-white/55">{{ t('theory.exam.toPass') }}</p></div>
            </div>
            <p class="mt-3 text-xs leading-relaxed text-white/55">{{ t('theory.exam.disclaimer') }}</p>
            <button type="button" class="btn btn-plate btn-block mt-4" data-testid="theory-start-exam" @click="start(true)"><Timer :size="18" />{{ t('theory.exam.start') }}</button>
          </div>
        </section>
      </template>
    </template>

    <!-- ============ a round -->
    <template v-else-if="phase === 'round' && round && current">
      <header class="mb-4 flex min-h-11 items-center gap-2">
        <button v-if="round.exam" type="button" class="btn btn-secondary btn-icon shrink-0" :aria-label="t('theory.round.exit')" @click="confirmExit = true"><X :size="20" /></button>
        <div class="min-w-0 flex-1">
          <p class="eyebrow">{{ round.exam ? t('theory.exam.title') : t('theory.practice.title') }}</p>
          <p class="num text-lg font-bold">{{ t('theory.round.position', { n: round.index + 1, total: round.ids.length }) }}</p>
        </div>
        <p v-if="round.exam" class="num inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold" :class="remaining <= 300 ? 'bg-danger-100 text-danger' : 'bg-asphalt text-white'" role="timer" :aria-label="t('theory.exam.timeLeft', { time: clock(remaining) })" dir="ltr" data-testid="theory-timer">
          <Timer :size="15" />{{ clock(remaining) }}
        </p>
        <p v-else class="num rounded-full bg-brand-100 px-3 py-1.5 text-sm font-bold text-brand-700" :aria-label="t('theory.round.scoreSr', { n: correctCount, total: answeredCount })"><span dir="ltr">{{ correctCount }}/{{ answeredCount }}</span></p>
        <button v-if="!round.exam" type="button" class="btn btn-ghost btn-sm shrink-0" data-testid="theory-finish" @click="finish()">{{ t('theory.round.finish') }}</button>
      </header>

      <div class="mb-4 h-1.5 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
        <div class="progress h-full rounded-full bg-ink" :style="{ width: `${((round.exam ? answeredCount : round.index + (currentAnswer ? 1 : 0)) / round.ids.length) * 100}%` }" />
      </div>

      <div class="mb-3 flex flex-wrap items-center gap-2">
        <span class="tag tag-muted">{{ t(`theory.topics.${topicKey(current.topic)}`) }}</span>
        <div class="ms-auto flex gap-1" role="group" :aria-label="t('theory.lang.label')">
          <button v-for="l in LOCALES" :key="l" type="button" class="chip min-h-8 px-2.5 text-xs" :lang="l" :aria-pressed="qLang === l" @click="qLang = l">{{ LOCALE_NAMES[l] }}</button>
        </div>
      </div>

      <article :key="`${current.id}-${qLang}`" class="card fade-up p-5" :dir="qDir" :lang="qLang" data-testid="theory-question">
        <div class="flex items-start gap-3">
          <p class="min-w-0 flex-1 text-lg font-bold leading-snug">{{ current.q }}</p>
          <button v-if="speechOk" type="button" class="btn btn-secondary btn-icon shrink-0" :aria-pressed="speaking" :aria-label="speaking ? t('theory.round.stopReading') : t('theory.round.readAloud')" data-testid="theory-read" @click="readAloud(current)">
            <Square v-if="speaking" :size="16" /><Volume2 v-else :size="19" />
          </button>
        </div>

        <figure v-if="hasPicture(current)" class="mt-4 overflow-hidden rounded-2xl bg-paper-2">
          <img v-if="pictureOf(current) && !imgFailed[current.id]" :src="pictureOf(current)!" :alt="t('theory.round.imageAlt', { n: round.index + 1 })" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="mx-auto block max-h-64 w-full object-contain" @error="imgFailed[current.id] = true" />
          <figcaption v-else class="px-4 py-6 text-center text-sm text-muted">{{ t('theory.round.imageMissing') }}</figcaption>
        </figure>

        <div class="mt-4 grid gap-2" role="group" :aria-label="t('theory.round.answers')">
          <button
            v-for="(a, i) in current.a" :key="i" type="button" class="answer" :class="`is-${answerState(current, i)}`"
            :aria-pressed="currentAnswer?.lang === qLang && currentAnswer?.pick === i" :data-testid="`theory-answer-${i}`"
            :disabled="!round.exam && !!currentAnswer"
            @click="answer(i)"
          >
            <span class="letter" aria-hidden="true">{{ LETTERS[qLang][i] ?? i + 1 }}</span>
            <span class="min-w-0 flex-1 text-start leading-snug">{{ a }}</span>
            <Check v-if="answerState(current, i) === 'right'" :size="18" :stroke-width="3" class="shrink-0" />
            <X v-else-if="answerState(current, i) === 'wrong'" :size="18" :stroke-width="3" class="shrink-0" />
          </button>
        </div>
      </article>

      <!-- practice: what the answer meant -->
      <div v-if="!round.exam && currentAnswer" class="fade-up mt-4" aria-live="polite">
        <p class="rounded-2xl px-4 py-3 text-sm font-semibold" :class="currentAnswer.correct ? 'bg-brand-100 text-brand-700' : 'bg-danger-100 text-danger'" data-testid="theory-feedback">
          {{ currentAnswer.correct ? t('theory.round.right') : t('theory.round.wrong') }}
        </p>
        <button type="button" class="btn btn-primary btn-lg btn-block mt-3" data-testid="theory-next" @click="next">
          {{ round.index < round.ids.length - 1 ? t('theory.round.next') : t('theory.round.toSummary') }}<ChevronLeft :size="18" class="dir-icon" />
        </button>
      </div>

      <!-- mock exam: move freely, then hand in -->
      <div v-if="round.exam" class="mt-4">
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="btn btn-secondary" :disabled="round.index === 0" @click="go(round.index - 1)"><ChevronRight :size="18" class="dir-icon" />{{ t('theory.round.prev') }}</button>
          <button type="button" class="btn btn-secondary" :disabled="round.index === round.ids.length - 1" data-testid="theory-exam-next" @click="go(round.index + 1)">{{ t('theory.round.nextShort') }}<ChevronLeft :size="18" class="dir-icon" /></button>
        </div>
        <nav class="mt-4 grid grid-cols-10 gap-1.5" :aria-label="t('theory.exam.map')">
          <button
            v-for="(id, i) in round.ids" :key="id" type="button" class="dot num" :class="{ 'is-current': i === round.index, 'is-done': !!round.answers[id] }"
            :aria-current="i === round.index ? 'step' : undefined" :aria-label="t(round.answers[id] ? 'theory.exam.goToDone' : 'theory.exam.goTo', { n: i + 1 })" @click="go(i)"
          >
            {{ i + 1 }}
          </button>
        </nav>
        <button type="button" class="btn btn-plate btn-lg btn-block mt-5" data-testid="theory-submit" @click="finish()">
          {{ answeredCount < round.ids.length ? t('theory.exam.submitPartial', { count: round.ids.length - answeredCount }) : t('theory.exam.submit') }}
        </button>
      </div>
    </template>

    <!-- ============ the result -->
    <template v-else-if="phase === 'result' && result">
      <section class="cockpit fade-up mb-5 p-6 text-center" data-testid="theory-result" aria-live="polite">
        <div class="relative">
          <p class="text-xs font-semibold text-white/55">{{ result.exam ? t('theory.exam.title') : t('theory.practice.title') }}<template v-if="result.timeUp"> · {{ t('theory.result.timeUp') }}</template></p>
          <p class="display mt-2" :class="result.exam ? (result.passed ? 'text-brand-100' : 'text-plate') : ''">
            {{ result.exam ? (result.passed ? t('theory.result.passed') : t('theory.result.notPassed')) : t('theory.result.practiceDone') }}
          </p>
          <p class="num mt-3 text-5xl font-bold" dir="ltr">{{ result.correct }}<span class="text-white/45">/{{ result.total }}</span></p>
          <p class="mt-2 text-sm text-white/65">
            <template v-if="result.exam">{{ t('theory.result.examLine', { pass: EXAM_PASS_MARK, total: EXAM_QUESTIONS, time: clock(result.seconds) }) }}</template>
            <template v-else>{{ t('theory.result.practiceLine', { count: result.mistakes.length }) }}</template>
          </p>
          <p v-if="result.save === 'queued'" class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold"><WifiOff :size="13" />{{ t('theory.result.queuedShort') }}</p>
          <p v-else-if="result.save === 'failed'" class="mt-3 inline-flex rounded-full bg-danger px-3 py-1 text-xs font-bold text-white">{{ t('theory.result.notSaved') }}</p>
        </div>
      </section>

      <section v-if="result.mistakes.length" class="mb-6">
        <h2 class="h2 mb-3">{{ t('theory.result.review', { count: result.mistakes.length }) }}</h2>
        <div class="stagger grid gap-3">
          <article v-for="id in result.mistakes" :key="id" class="card p-4" :dir="qDir" :lang="qLang" data-testid="theory-mistake">
            <p class="font-semibold leading-snug">{{ question(id)?.q }}</p>
            <img v-if="question(id) && pictureOf(question(id)!) && !imgFailed[id]" :src="pictureOf(question(id)!)!" :alt="t('theory.round.imageAltShort')" loading="lazy" decoding="async" referrerpolicy="no-referrer" class="mt-3 max-h-36 rounded-xl object-contain" @error="imgFailed[id] = true" />
            <p class="mt-3 flex items-start gap-2 text-sm" :class="yourAnswer(id) === null ? 'text-muted' : 'text-danger'">
              <X :size="16" class="mt-0.5 shrink-0" />
              <span><span class="font-bold">{{ t('theory.result.yours') }}</span> {{ yourAnswer(id) ?? t('theory.result.unanswered') }}</span>
            </p>
            <p class="mt-1.5 flex items-start gap-2 text-sm text-brand-700">
              <Check :size="16" class="mt-0.5 shrink-0" />
              <span><span class="font-bold">{{ t('theory.result.correct') }}</span> {{ question(id)?.a[question(id)!.c] }}</span>
            </p>
          </article>
        </div>
      </section>
      <p v-else class="mb-6 rounded-2xl bg-brand-100 px-4 py-3 text-center text-sm font-semibold text-brand-700">{{ t('theory.result.noMistakes') }}</p>

      <div class="grid gap-2">
        <button type="button" class="btn btn-primary btn-lg btn-block" data-testid="theory-again" @click="again">{{ result.exam ? t('theory.result.anotherExam') : t('theory.result.anotherRound') }}</button>
        <button type="button" class="btn btn-ghost btn-block" @click="home">{{ t('theory.result.backHome') }}</button>
      </div>
      <p v-if="lastMock && !result.exam" class="mt-4 text-center text-xs text-muted">{{ t('theory.result.lastMock', { n: lastMock.correct, total: EXAM_QUESTIONS, date: formatDayShort(lastMock.created_at) }) }}</p>
    </template>

    <ConfirmSheet :open="confirmExit" :title="t('theory.round.exitTitle')" :text="t('theory.round.exitText')" :confirm-label="t('theory.round.exitConfirm')" danger @close="confirmExit = false" @confirm="leave" />
  </main>
</template>

<style scoped>
.answer {
  display: flex; align-items: center; gap: 0.75rem; width: 100%; min-height: 3.25rem; padding: 0.75rem 0.875rem;
  border-radius: 1rem; background: var(--color-surface); border: 1.5px solid var(--color-line);
  font-weight: 500; cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-spring), background-color var(--dur-fast), border-color var(--dur-fast), opacity var(--dur);
}
.answer:not(:disabled):hover { border-color: var(--color-line-2); }
.answer:not(:disabled):active { transform: scale(0.98); }
.answer:disabled { cursor: default; }
.letter {
  display: grid; place-items: center; flex-shrink: 0; width: 1.75rem; height: 1.75rem; border-radius: 999px;
  background: var(--color-paper-2); font-size: 0.8125rem; font-weight: 700;
}
.answer.is-picked { background: #fff7d1; border-color: var(--color-plate-2); }
.answer.is-picked .letter { background: var(--color-plate); }
.answer.is-right { background: var(--color-brand-50); border-color: var(--color-brand); color: var(--color-brand-900); animation: pop 360ms var(--ease-spring); }
.answer.is-right .letter { background: var(--color-brand); color: #fff; }
.answer.is-wrong { background: var(--color-danger-100); border-color: var(--color-danger); color: var(--color-danger); }
.answer.is-wrong .letter { background: var(--color-danger); color: #fff; }
.answer.is-dim { opacity: 0.55; }
.dot {
  display: grid; place-items: center; height: 2rem; border-radius: 0.625rem; font-size: 0.75rem; font-weight: 700;
  background: var(--color-paper-2); color: var(--color-muted); transition: background-color var(--dur-fast), transform var(--dur-fast);
}
.dot.is-done { background: var(--color-asphalt); color: #fff; }
.dot.is-current { background: var(--color-plate); color: var(--color-ink); transform: scale(1.08); }
.progress { transition: width var(--dur) var(--ease-out-soft); }
.bar { animation: grow var(--dur-slow) var(--ease-out-soft) both; transform-origin: bottom; }
@keyframes grow { from { transform: scaleY(0); } }
@media (prefers-reduced-motion: reduce) {
  .answer, .dot, .progress { transition: none; }
  .answer.is-right, .bar { animation: none; }
}
</style>
