<script setup lang="ts">
// Tap a lesson: who, where, which vehicle (car, motorcycle, truck, bus or tractor). After it starts: did they show, how it went,
// the result of a test, a summary the student reads, and a private note.
import { mapsLink, wazeLink } from '@/lib/nav'
import DictateButton from '@/components/device/DictateButton.vue'
import { computed, ref, watch, type Component } from 'vue'
import { Phone, MessageCircle, CalendarClock, XCircle, CarFront, Motorbike, Truck, BusFront, Tractor, MapPin, Navigation, Check, UserX, NotebookPen, BellRing, Send } from '@lucide/vue'
import { isRtl, t } from '@/i18n'
import type { LessonWithStudent } from '@/lib/api'
import { addNote, cancelLesson, editLesson } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { LESSON_KINDS, formatMoney, licenceTrack, type LessonKind, type Track } from '@/lib/domain'
import { formatDayLong, formatTime, timeRange } from '@/lib/time'
import { telHref, whatsappHref } from '@/lib/phone'
import { useAuthStore } from '@/stores/auth'
import { haptics } from '@/composables/useHaptics'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import Spinner from '@/components/ui/Spinner.vue'
import QuickMessageSheet from '@/components/quick/QuickMessageSheet.vue'
import type { QuickContext } from '@/lib/quickMessages'

const props = defineProps<{ open: boolean; lesson: LessonWithStudent | null }>()
const emit = defineEmits<{ close: []; reschedule: [lesson: LessonWithStudent]; changed: [] }>()
const auth = useAuthStore()
const toast = useToast()
const confirmCancel = ref(false)
const busy = ref<string | null>(null)
const summary = ref('')
const privateNote = ref('')
const local = ref<LessonWithStudent | null>(null)

watch(() => [props.open, props.lesson] as const, ([open, lesson]) => {
  if (!open || !lesson) return
  local.value = { ...lesson }
  summary.value = lesson.summary ?? ''
  privateNote.value = ''
})

const l = computed(() => local.value)
const started = computed(() => !!l.value && new Date(l.value.starts_at) <= new Date())
const isTest = computed(() => l.value?.kind === 'test' || l.value?.kind === 'internal_test')
const whatsappText = (x: LessonWithStudent) => t('lessonDetail.whatsapp', { name: x.student?.full_name?.split(' ')[0] ?? '', kind: LESSON_KINDS[x.kind as LessonKind], day: formatDayLong(x.starts_at), time: formatTime(x.starts_at) })
// The vehicle tag shows the kind of vehicle the lesson's licence class is taught on.
const TRACK_ICON: Record<Track, Component> = { car: CarFront, moto: Motorbike, heavy: Truck, bus: BusFront, tractor: Tractor }
const vehicleIcon = computed(() => TRACK_ICON[licenceTrack(l.value?.licence_category ?? 'B')])

async function patch(key: string, body: Parameters<typeof editLesson>[1], done: string) {
  if (!l.value) return
  busy.value = key
  try {
    const saved = await editLesson(l.value.id, body)
    local.value = { ...l.value, ...saved }
    haptics.tap()
    toast.success(done)
    emit('changed')
  } catch (e) { haptics.error(); toast.error(humanError(e)) } finally { busy.value = null }
}
const setAttendance = (status: 'scheduled' | 'no_show') => patch('status', { status }, status === 'no_show' ? t('lessonDetail.markedNoShow') : t('lessonDetail.markedAttended'))
const setResult = (result: 'pass' | 'fail') => patch('result', { result }, result === 'pass' ? t('lessonDetail.recordedPass') : t('lessonDetail.recordedFail'))
const saveSummary = () => patch('summary', { summary: summary.value.trim() }, t('lessonDetail.summarySaved'))
const waive = () => patch('price', { price: 0 }, t('lessonDetail.waived'))

async function savePrivateNote() {
  if (!l.value || !privateNote.value.trim()) return
  busy.value = 'note'
  try {
    await addNote(auth.instructorId!, l.value.student_id, privateNote.value.trim(), l.value.id)
    privateNote.value = ''
    toast.success(t('lessonDetail.noteSaved'))
    emit('changed')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
// A ready reminder or summary for the student. This sheet steps aside (like reschedule) and keeps its own copy of the lesson.
const quick = ref<{ lesson: LessonWithStudent; context: QuickContext } | null>(null)
function openQuick(context: QuickContext) {
  if (!l.value) return
  quick.value = { lesson: { ...l.value }, context }
  emit('close')
}
function onQuickSent(info: { lessonId: string | null }) {
  if (info.lessonId) emit('changed')
}

async function doCancel() {
  if (!l.value) return
  busy.value = 'cancel'
  try {
    await cancelLesson(l.value.id)
    toast.success(t('lessonDetail.cancelledToast'))
    confirmCancel.value = false
    emit('changed')
    emit('close')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
</script>

<template>
  <BottomSheet :open="open && !!lesson" @close="emit('close')">
    <div v-if="l" class="grid max-h-[72dvh] gap-4 overflow-y-auto overscroll-contain pb-1">
      <div class="flex items-center gap-3">
        <PlateAvatar :name="l.student?.full_name ?? '?'" :size="52" joined />
        <div class="min-w-0 flex-1">
          <RouterLink v-if="l.student" :to="`/i/students/${l.student.id}`" class="clamp-2 text-xl font-bold" @click="emit('close')">{{ l.student.full_name }}</RouterLink>
          <p class="text-sm text-ink-2">{{ formatDayLong(l.starts_at) }} · <span class="num">{{ timeRange(formatTime(l.starts_at), formatTime(l.ends_at)) }}</span></p>
        </div>
        <template v-if="l.student?.phone">
          <a :href="telHref(l.student.phone)" class="btn btn-secondary btn-icon" :aria-label="t('common.actions.call')"><Phone :size="18" /></a>
          <a :href="whatsappHref(l.student.phone, whatsappText(l))" target="_blank" rel="noopener" class="btn btn-secondary btn-icon" :aria-label="t('lessonDetail.whatsappAria')"><MessageCircle :size="18" /></a>
        </template>
      </div>

      <div class="flex flex-wrap gap-2">
        <span class="tag" :class="isTest ? 'tag-plate' : 'tag-brand'">{{ LESSON_KINDS[l.kind as LessonKind] }}</span>
        <span v-if="l.status === 'cancelled'" class="tag tag-muted">{{ t('calendar.status.cancelled') }}</span>
        <span v-if="l.status === 'no_show'" class="tag tag-danger">{{ t('calendar.status.noShow') }}</span>
        <span v-if="l.result" class="tag" :class="l.result === 'pass' ? 'tag-plate' : 'tag-danger'">{{ l.result === 'pass' ? t('lessonDetail.pass') : t('lessonDetail.fail') }}</span>
        <span v-if="l.vehicle" class="tag tag-muted"><component :is="vehicleIcon" :size="12" />{{ l.vehicle.name }}</span>
        <span v-if="l.pickup_location" class="tag tag-muted"><MapPin :size="12" />{{ l.pickup_location }}</span>
        <a v-if="l.pickup_location && l.status === 'scheduled'" :href="wazeLink(l.pickup_location)" target="_blank" rel="noopener" class="tag tag-plate" data-testid="lesson-navigate"><Navigation :size="12" />{{ t('nav.drive.waze') }}</a>
        <a v-if="l.pickup_location && l.status === 'scheduled'" :href="mapsLink(l.pickup_location)" target="_blank" rel="noopener" class="tag tag-muted"><Navigation :size="12" />{{ t('nav.drive.maps') }}</a>
        <span class="tag tag-muted num"><bdi>{{ formatMoney(l.price) }}</bdi></span>
        <span v-if="l.student_rating" class="tag tag-amber num">{{ t('lessonDetail.rating', { rating: l.student_rating }) }}</span>
        <span v-if="l.reminder_sent_at && l.status === 'scheduled' && !started" class="tag tag-brand" data-testid="lesson-reminded"><BellRing :size="12" />{{ t('quick.lesson.reminded', { time: formatTime(l.reminder_sent_at) }) }}</span>
      </div>
      <p v-if="l.note" class="rounded-xl bg-paper-2 px-4 py-2.5 text-sm text-ink-2">{{ l.note }}</p>

      <!-- After the lesson has started: what happened. -->
      <template v-if="started && l.status !== 'cancelled'">
        <div>
          <p class="field-label mb-2">{{ t('lessonDetail.attendance') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="chip gap-1.5" :aria-pressed="l.status === 'scheduled'" :disabled="busy === 'status'" @click="setAttendance('scheduled')"><Check :size="16" />{{ t('lessonDetail.attended') }}</button>
            <button type="button" class="chip gap-1.5" :aria-pressed="l.status === 'no_show'" :disabled="busy === 'status'" @click="setAttendance('no_show')"><UserX :size="16" />{{ t('calendar.status.noShow') }}</button>
          </div>
          <button v-if="l.status === 'no_show' && Number(l.price) > 0" type="button" class="btn btn-ghost btn-sm mt-2" :disabled="busy === 'price'" @click="waive">{{ t('lessonDetail.waive') }}</button>
        </div>

        <div v-if="isTest && l.status === 'scheduled'">
          <p class="field-label mb-2">{{ t('lessonDetail.result') }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="chip" :aria-pressed="l.result === 'pass'" :disabled="busy === 'result'" @click="setResult('pass')">{{ t('lessonDetail.pass') }}</button>
            <button type="button" class="chip" :aria-pressed="l.result === 'fail'" :disabled="busy === 'result'" @click="setResult('fail')">{{ t('lessonDetail.fail') }}</button>
          </div>
        </div>

        <div v-if="l.status === 'scheduled'" class="field">
          <label class="field-label" for="lesson-summary">{{ t('lessonDetail.summaryLabel') }} <span class="font-normal text-muted">· {{ t('lessonDetail.summaryHint') }}</span></label>
          <textarea id="lesson-summary" v-model="summary" class="input min-h-20 resize-y py-3" :placeholder="t('lessonDetail.summaryPlaceholder')" maxlength="2000" />
          <div class="flex flex-wrap items-center gap-2">
            <DictateButton v-model="summary" :max="2000" />
            <button type="button" class="btn btn-secondary btn-sm" :disabled="busy === 'summary' || summary.trim() === (l.summary ?? '')" @click="saveSummary"><Spinner v-if="busy === 'summary'" /><template v-else>{{ t('lessonDetail.saveSummary') }}</template></button>
            <button v-if="l.summary?.trim() && summary.trim() === l.summary.trim()" type="button" class="btn btn-ghost btn-sm" data-testid="lesson-send-summary" @click="openQuick('summary')"><Send :size="15" :class="{ '-scale-x-100': isRtl }" />{{ t('quick.lesson.sendSummary') }}</button>
          </div>
        </div>
      </template>

      <div class="field">
        <label class="field-label" for="lesson-private"><NotebookPen :size="14" class="inline align-[-2px]" /> {{ t('lessonDetail.privateLabel') }} <span class="font-normal text-muted">· {{ t('lessonDetail.privateHint') }}</span></label>
        <div class="flex gap-2">
          <input id="lesson-private" v-model="privateNote" class="input" :placeholder="t('lessonDetail.privatePlaceholder')" maxlength="4000" @keydown.enter.prevent="savePrivateNote" />
          <button type="button" class="btn btn-secondary shrink-0" :disabled="!privateNote.trim() || busy === 'note'" @click="savePrivateNote">{{ t('common.actions.add') }}</button>
        </div>
      </div>

      <div v-if="l.status === 'scheduled' && !started" class="grid gap-2">
        <button type="button" class="btn btn-plate btn-block" data-testid="lesson-send-reminder" @click="openQuick('reminder')"><BellRing :size="18" />{{ t('quick.lesson.sendReminder') }}</button>
        <button type="button" class="btn btn-primary btn-block" @click="emit('reschedule', l)"><CalendarClock :size="18" />{{ t('lessonDetail.reschedule') }}</button>
        <button type="button" class="btn btn-ghost btn-block text-danger" @click="confirmCancel = true"><XCircle :size="18" />{{ t('lessonDetail.cancel') }}</button>
      </div>
    </div>
  </BottomSheet>
  <QuickMessageSheet
    :open="!!quick" :student="quick ? { id: quick.lesson.student_id, full_name: quick.lesson.student?.full_name } : null"
    :lesson="quick?.lesson" :context="quick?.context" @close="quick = null" @sent="onQuickSent"
  />
  <ConfirmSheet :open="confirmCancel" :title="t('lessonDetail.confirmTitle')" :text="l ? t('lessonDetail.confirmText', { name: l.student?.full_name ?? '', day: formatDayLong(l.starts_at), time: formatTime(l.starts_at) }) : ''" :confirm-label="t('lessonDetail.confirmYes')" danger :busy="busy === 'cancel'" @close="confirmCancel = false" @confirm="doCancel" />
</template>
