<script setup lang="ts">
// Money: who owes, who is in credit, and every payment recorded.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, ChevronLeft, Download, MessageCircle, UserPlus, Settings } from '@lucide/vue'
import { accounts, listStudents, listTransactions } from '@/lib/api'
import { PAYMENT_METHODS, TRANSACTION_KINDS, balanceLabel, downloadText, formatMoney, toCsv } from '@/lib/domain'
import { formatDate, todayKey } from '@/lib/time'
import { t } from '@/i18n'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useCountUp } from '@/composables/useCountUp'
import TopBar from '@/components/ui/TopBar.vue'
import SegTabs from '@/components/ui/SegTabs.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import PaymentSheet from '@/components/instructor/PaymentSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SampleDataButton from '@/components/pilot/SampleDataButton.vue'
import QuickMessageSheet from '@/components/quick/QuickMessageSheet.vue'
import { useAuthStore } from '@/stores/auth'

const tab = ref<'balances' | 'ledger'>('balances')
const rows = useAsync(() => 'i:accounts', accounts)
const ledger = useAsync(() => 'i:accounts:ledger', () => listTransactions({ limit: 300 }))
const students = useAsync(() => 'i:students', listStudents)

const auth = useAuthStore()
const router = useRouter()
// An employee without the money permission has nothing to see here (the database returns nothing).
watch(() => auth.may('money'), (ok) => { if (!ok) router.replace('/i/more') }, { immediate: true })
const list = computed(() => rows.data.value ?? [])
// What an empty screen should ask for: a student first, then a lesson price, then a payment.
const noStudents = computed(() => students.ready.value && !students.data.value?.length)
const noPrice = computed(() => !Number(auth.currentInstructor?.lesson_price ?? 0))
const debts = computed(() => list.value.filter((r) => Number(r.balance) < 0))
const credits = computed(() => list.value.filter((r) => Number(r.balance) > 0))
const even = computed(() => list.value.filter((r) => Number(r.balance) === 0 && Number(r.charged) > 0))
const totalDebt = computed(() => debts.value.reduce((n, r) => n - Number(r.balance), 0))
const totalCredit = computed(() => credits.value.reduce((n, r) => n + Number(r.balance), 0))
const monthKey = todayKey().slice(0, 7)
const monthIncome = computed(() => (ledger.data.value ?? []).filter((x) => x.kind === 'payment' && x.occurred_on.startsWith(monthKey)).reduce((n, x) => n + Number(x.amount), 0))
const debtShown = useCountUp(() => Math.round(totalDebt.value))
const incomeShown = useCountUp(() => Math.round(monthIncome.value))
const creditShown = useCountUp(() => Math.round(totalCredit.value))

const payFor = ref<{ id: string | null; suggested: number | null } | null>(null)
const refresh = () => { invalidate('i:accounts'); invalidate('i:student') }
// The nudge opens a payment request ready in the student's language: in the app, on WhatsApp, or both.
const nudgeFor = ref<{ id: string; full_name: string; amount: number } | null>(null)

function exportCsv() {
  const headers = (['date', 'name', 'kind', 'amount', 'method', 'title'] as const).map((k) => t(`finance.csv.${k}`))
  const csv = toCsv(headers,
    (ledger.data.value ?? []).map((x) => [x.occurred_on, x.student?.full_name, TRANSACTION_KINDS[x.kind], x.amount, x.method ? PAYMENT_METHODS[x.method] : '', x.title]))
  downloadText(`${t('finance.csv.file', { date: todayKey() })}.csv`, csv)
}
</script>

<template>
  <main class="screen">
    <TopBar :title="t('finance.title')" back="/i/more">
      <template #end><button type="button" class="btn btn-plate btn-icon" :aria-label="t('finance.recordPayment')" @click="payFor = { id: null, suggested: null }"><Plus :size="24" :stroke-width="2.6" /></button></template>
    </TopBar>

    <section class="fade-up mb-5 grid grid-cols-3 overflow-hidden rounded-[1.25rem] bg-asphalt text-center text-white" style="box-shadow: var(--shadow-ink)">
      <div class="px-2 py-3.5"><p class="num text-xl font-bold leading-none text-plate">{{ formatMoney(incomeShown) }}</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('finance.summary.incomeMonth') }}</p></div>
      <div class="border-x border-white/10 px-2 py-3.5"><p class="num text-xl font-bold leading-none text-[#ff8a85]">{{ formatMoney(debtShown) }}</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('finance.summary.owedToMe') }}</p></div>
      <div class="px-2 py-3.5"><p class="num text-xl font-bold leading-none">{{ formatMoney(creditShown) }}</p><p class="mt-1 text-[0.6875rem] font-bold text-white/55">{{ t('finance.summary.prepaid') }}</p></div>
    </section>

    <SegTabs v-model="tab" :tabs="[{ key: 'balances', label: t('finance.tabs.balances'), badge: debts.length }, { key: 'ledger', label: t('finance.tabs.ledger') }]" class="mb-5" />

    <template v-if="tab === 'balances'">
      <div v-if="rows.loading.value" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
      <template v-else-if="debts.length || credits.length || even.length">
        <section v-if="debts.length" class="mb-6">
          <h2 class="h2 mb-2">{{ t('finance.sections.debts') }}</h2>
          <div class="stagger grid gap-2">
            <div v-for="r in debts" :key="r.student_id" class="card flex items-center gap-3 p-3 ps-4" data-testid="debt-row">
              <PlateAvatar :name="r.full_name" :size="40" joined />
              <RouterLink :to="{ path: `/i/students/${r.student_id}`, query: { tab: 'money' } }" class="min-w-0 flex-1">
                <span class="clamp-2 font-bold">{{ r.full_name }}</span>
                <span class="num block text-sm font-bold text-danger">{{ balanceLabel(r.balance).text }}</span>
              </RouterLink>
              <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('quick.finance.nudgeAria', { name: r.full_name })" data-testid="debt-nudge" @click="nudgeFor = { id: r.student_id, full_name: r.full_name, amount: -Number(r.balance) }"><MessageCircle :size="18" /></button>
              <button type="button" class="btn btn-plate btn-sm" @click="payFor = { id: r.student_id, suggested: -Number(r.balance) }">{{ t('finance.paid') }}</button>
            </div>
          </div>
        </section>
        <section v-if="credits.length" class="mb-6">
          <h2 class="h2 mb-2">{{ t('finance.sections.prepaid') }}</h2>
          <div class="card overflow-hidden">
            <RouterLink v-for="r in credits" :key="r.student_id" :to="{ path: `/i/students/${r.student_id}`, query: { tab: 'money' } }" class="row">
              <span class="min-w-0 flex-1 clamp-2 font-bold">{{ r.full_name }}</span>
              <span class="num font-bold text-brand">{{ balanceLabel(r.balance).text }}</span>
              <ChevronLeft :size="18" class="dir-icon text-line-2" />
            </RouterLink>
          </div>
        </section>
        <section v-if="even.length">
          <h2 class="h2 mb-2">{{ t('finance.sections.even') }}</h2>
          <div class="card overflow-hidden">
            <RouterLink v-for="r in even" :key="r.student_id" :to="{ path: `/i/students/${r.student_id}`, query: { tab: 'money' } }" class="row">
              <span class="min-w-0 flex-1 clamp-2 font-bold">{{ r.full_name }}</span>
              <span class="num text-sm text-muted">{{ t('finance.paidAmount', { amount: formatMoney(r.paid) }) }}</span>
              <ChevronLeft :size="18" class="dir-icon text-line-2" />
            </RouterLink>
          </div>
        </section>
      </template>
      <EmptyState v-else-if="noStudents" :title="t('start.empty.financeTitle')" :text="t('start.empty.financeText')" data-testid="finance-empty">
        <div class="flex flex-wrap justify-center gap-2">
          <RouterLink to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
          <SampleDataButton />
        </div>
      </EmptyState>
      <EmptyState v-else :title="t('finance.empty.title')" :text="noPrice ? t('start.empty.noPriceText') : t('finance.empty.balancesText')">
        <RouterLink v-if="noPrice" to="/i/settings/prices" class="btn btn-plate btn-sm"><Settings :size="16" />{{ t('start.actions.setPrice') }}</RouterLink>
        <button v-else type="button" class="btn btn-plate btn-sm" @click="payFor = { id: null, suggested: null }"><Plus :size="16" :stroke-width="2.6" />{{ t('start.actions.recordPayment') }}</button>
      </EmptyState>
    </template>

    <template v-else>
      <div class="mb-3 flex justify-end"><button type="button" class="btn btn-ghost btn-sm" @click="exportCsv"><Download :size="15" />{{ t('finance.export') }}</button></div>
      <div v-if="ledger.loading.value" class="grid gap-2" aria-busy="true"><div class="skeleton h-14" /><div class="skeleton h-14" /></div>
      <div v-else-if="ledger.data.value?.length" class="card overflow-hidden">
        <RouterLink v-for="tx in ledger.data.value" :key="tx.id" :to="{ path: `/i/students/${tx.student_id}`, query: { tab: 'money' } }" class="row">
          <span class="min-w-0 flex-1">
            <span class="clamp-2 font-bold">{{ tx.student?.full_name }}</span>
            <span class="clamp-2 text-sm text-muted">{{ formatDate(tx.occurred_on + 'T12:00:00') }} · {{ tx.method ? PAYMENT_METHODS[tx.method] : TRANSACTION_KINDS[tx.kind] }}<template v-if="tx.title"> · {{ tx.title }}</template></span>
          </span>
          <span class="num font-bold" :class="tx.kind === 'charge' ? 'text-danger' : 'text-brand'"><bdi>{{ tx.kind === 'charge' ? '−' : '+' }}{{ formatMoney(tx.amount) }}</bdi></span>
        </RouterLink>
      </div>
      <EmptyState v-else :title="t('finance.empty.title')" :text="t('finance.empty.ledgerText')">
        <RouterLink v-if="noStudents" to="/i/students" class="btn btn-plate btn-sm"><UserPlus :size="16" />{{ t('start.actions.addStudent') }}</RouterLink>
        <button v-else type="button" class="btn btn-plate btn-sm" @click="payFor = { id: null, suggested: null }"><Plus :size="16" :stroke-width="2.6" />{{ t('start.actions.recordPayment') }}</button>
      </EmptyState>
    </template>

    <QuickMessageSheet :open="!!nudgeFor" :student="nudgeFor" :amount="nudgeFor?.amount" context="debt" @close="nudgeFor = null" />
    <PaymentSheet :open="!!payFor" :student-id="payFor?.id" :suggested="payFor?.suggested" @close="payFor = null" @saved="refresh" />
  </main>
</template>
