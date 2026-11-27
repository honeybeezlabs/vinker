<script setup lang="ts">
// Block a whole day or a time range so students cannot book it.
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { addBlockedTime } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { addDaysKey, israelDateTime, todayKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import DayStrip from '@/components/calendar/DayStrip.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ open: boolean; dateKey?: string | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const auth = useAuthStore()
const toast = useToast()

const day = ref(todayKey())
const days = computed(() => Array.from({ length: 60 }, (_, i) => addDaysKey(todayKey(), i)))
const wholeDay = ref(true)
const from = ref('12:00')
const to = ref('14:00')
const reason = ref('')
const busy = ref(false)
const error = ref<string | null>(null)

watch(() => props.open, (open) => {
  if (!open) return
  day.value = props.dateKey ?? todayKey()
  wholeDay.value = true
  reason.value = ''
  error.value = null
})

async function save() {
  busy.value = true
  error.value = null
  try {
    const start = wholeDay.value ? israelDateTime(day.value, '00:00') : israelDateTime(day.value, from.value)
    const end = wholeDay.value ? israelDateTime(addDaysKey(day.value, 1), '00:00') : israelDateTime(day.value, to.value)
    if (end <= start) { error.value = t('calendar.block.endBeforeStart'); return }
    await addBlockedTime(auth.instructorId!, start, end, reason.value.trim() || null)
    toast.success(t('calendar.block.saved'))
    emit('saved')
    emit('close')
  } catch (e) {
    error.value = humanError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="open" :title="t('calendar.blockTime')" @close="emit('close')">
    <div class="grid min-w-0 grid-cols-1 gap-5">
      <DayStrip v-model="day" :days="days" />
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="chip" :aria-pressed="wholeDay" @click="wholeDay = true">{{ t('calendar.block.wholeDay') }}</button>
        <button type="button" class="chip" :aria-pressed="!wholeDay" @click="wholeDay = false">{{ t('calendar.block.range') }}</button>
      </div>
      <div v-if="!wholeDay" class="flex items-center justify-center gap-2" dir="ltr">
        <input v-model="from" type="time" step="900" class="input w-28 text-center" :aria-label="t('calendar.block.from')" />
        <span class="text-muted">–</span>
        <input v-model="to" type="time" step="900" class="input w-28 text-center" :aria-label="t('calendar.block.to')" />
      </div>
      <div class="field">
        <label class="field-label" for="block-reason">{{ t('calendar.block.reason') }}</label>
        <input id="block-reason" v-model="reason" class="input" :placeholder="t('calendar.block.reasonPlaceholder')" maxlength="120" />
      </div>
      <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-semibold text-danger" role="alert">{{ error }}</p>
      <button type="button" class="btn btn-primary btn-lg btn-block" :disabled="busy" @click="save">
        <Spinner v-if="busy" /><template v-else>{{ t('calendar.block.submit') }}</template>
      </button>
    </div>
  </BottomSheet>
</template>
