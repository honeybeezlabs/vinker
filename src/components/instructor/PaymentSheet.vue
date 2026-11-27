<script setup lang="ts">
// Record money: a payment received, a one-off charge, or a discount.
import { computed, ref, watch } from 'vue'
import { addTransaction, listStudents } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { PAYMENT_METHODS, TRANSACTION_KINDS, formatMoney } from '@/lib/domain'
import { todayKey } from '@/lib/time'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { haptics } from '@/composables/useHaptics'
import { useToast } from '@/composables/useToast'
import type { Student } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ open: boolean; studentId?: string | null; suggested?: number | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const auth = useAuthStore()
const toast = useToast()

const students = ref<Student[]>([])
const student = ref<string | null>(null)
const kind = ref<'payment' | 'charge' | 'discount'>('payment')
const amount = ref('')
const method = ref('bit')
const title = ref('')
const date = ref(todayKey())
const busy = ref(false)
const error = ref<string | null>(null)

const lessonPrice = computed(() => Number(auth.currentInstructor?.lesson_price ?? 0))
const quick = computed(() => {
  const base = lessonPrice.value
  const list = base > 0 ? [base, base * 5, base * 10] : [100, 500, 1000]
  if (props.suggested && props.suggested > 0 && !list.includes(props.suggested)) list.unshift(props.suggested)
  return list
})

watch(() => props.open, async (open) => {
  if (!open) return
  student.value = props.studentId ?? null
  kind.value = 'payment'
  amount.value = props.suggested && props.suggested > 0 ? String(props.suggested) : ''
  title.value = ''
  date.value = todayKey()
  error.value = null
  if (!props.studentId && !students.value.length) students.value = await listStudents().catch(() => [])
})

async function save() {
  error.value = null
  const value = Number(amount.value)
  if (!student.value) { error.value = t('finance.sheet.needWho'); return }
  if (!value || value <= 0) { error.value = t('finance.sheet.needAmount'); return }
  busy.value = true
  try {
    await addTransaction(auth.instructorId!, { student_id: student.value, kind: kind.value, amount: value, method: kind.value === 'payment' ? method.value : null, title: title.value.trim() || null, occurred_on: date.value })
    haptics.confirm()
    toast.success(t('finance.sheet.saved', { kind: TRANSACTION_KINDS[kind.value], amount: formatMoney(value) }))
    emit('saved')
    emit('close')
  } catch (e) { error.value = humanError(e) } finally { busy.value = false }
}
</script>

<template>
  <BottomSheet :open="open" :title="t('finance.sheet.title')" @close="emit('close')">
    <form class="grid gap-4" @submit.prevent="save">
      <div class="grid grid-cols-3 gap-2">
        <button v-for="(label, k) in TRANSACTION_KINDS" :key="k" type="button" class="chip" :aria-pressed="kind === k" @click="kind = k as typeof kind">{{ label }}</button>
      </div>

      <div v-if="!studentId" class="field">
        <label class="field-label" for="pay-student">{{ t('finance.sheet.who') }}</label>
        <select id="pay-student" v-model="student" class="input">
          <option :value="null" disabled>{{ t('finance.sheet.pick') }}</option>
          <option v-for="s in students" :key="s.id" :value="s.id">{{ s.full_name }}</option>
        </select>
      </div>

      <div class="field">
        <label class="field-label" for="pay-amount">{{ t('finance.sheet.amount') }}</label>
        <div class="relative">
          <!-- ₪ sits at the inline end and the digits lean toward it, so the field reads "500 ₪" in every language. -->
          <input id="pay-amount" v-model="amount" type="number" inputmode="decimal" min="0" step="0.01" class="input num h-16 pe-11 text-end text-3xl font-bold" placeholder="0" />
          <span class="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-muted" aria-hidden="true">₪</span>
        </div>
        <div class="mt-1 flex gap-2">
          <button v-for="q in quick" :key="q" type="button" class="tag tag-muted num px-3 py-1.5" @click="amount = String(q)">{{ formatMoney(q) }}</button>
        </div>
      </div>

      <div v-if="kind === 'payment'" class="field">
        <p class="field-label">{{ t('finance.sheet.method') }}</p>
        <div class="flex gap-2 flex-wrap">
          <button v-for="(label, k) in PAYMENT_METHODS" :key="k" type="button" class="chip px-4" :aria-pressed="method === k" @click="method = k">{{ label }}</button>
        </div>
      </div>

      <div class="grid grid-cols-[1fr_9.5rem] gap-3">
        <div class="field"><label class="field-label" for="pay-title">{{ t('finance.sheet.what') }}</label><input id="pay-title" v-model="title" class="input" :placeholder="t(`finance.sheet.whatPlaceholder.${kind}`)" maxlength="120" /></div>
        <div class="field"><label class="field-label" for="pay-date">{{ t('finance.sheet.date') }}</label><input id="pay-date" v-model="date" type="date" class="input px-2" /></div>
      </div>

      <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-bold text-danger" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="busy"><Spinner v-if="busy" /><template v-else>{{ t('finance.sheet.submit') }}</template></button>
    </form>
  </BottomSheet>
</template>
