<script setup lang="ts">
// One vehicle: its class, its papers, its odometer, its service book, and who drives it this week.
// In a school, the owner can share it; then other instructors' bookings of it show here too.
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Pencil, Plus, Wrench, Gauge, Fuel, Receipt, Trash2, Share2 } from '@lucide/vue'
import { locale, t } from '@/i18n'
import { addVehicleLog, deleteVehicle, deleteVehicleLog, getVehicle, lessonsForVehicle, listVehicleLogs } from '@/lib/api'
import { schoolOverview, shareVehicle, vehicleBoard } from '@/lib/platform'
import { humanError } from '@/lib/errors'
import { CATEGORY_NAMES, TRANSMISSIONS, VEHICLE_KINDS, formatMoney } from '@/lib/domain'
import { addDaysKey, formatDateShort, formatDayShort, formatTime, relativeDayLabel, timeRange, todayKey } from '@/lib/time'
import { docState } from '@/lib/vehicleDocs'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useCountUp } from '@/composables/useCountUp'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import VehiclePlate from '@/components/ui/VehiclePlate.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'
import VehicleFormSheet from '@/components/instructor/VehicleFormSheet.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import ClassBadge from '@/components/instructor/ClassBadge.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToast()
const id = String(route.params.id)
const today = todayKey()

const vehicle = useAsync(() => `i:vehicles:${id}`, () => getVehicle(id))
const logs = useAsync(() => `i:vehicles:${id}:logs`, () => listVehicleLogs(id))
const week = useAsync(() => `i:lessons:vehicle:${id}`, () => lessonsForVehicle(id, today, addDaysKey(today, 7)))
const school = useAsync(() => 'i:school', schoolOverview)
const board = useAsync(() => `i:school:board:vehicle:${id}:${today}`, () => (vehicle.data.value?.school_id ? vehicleBoard(today, addDaysKey(today, 6)) : Promise.resolve([])))

watch(() => vehicle.error.value ?? logs.error.value, (e) => { if (e) toast.error(humanError(e)) })
// The board depends on whether the vehicle is shared; once that is known, load it.
watch(() => vehicle.data.value?.school_id, () => { void board.reload() })

const v = computed(() => vehicle.data.value ?? null)
watchEffect(() => { document.title = `${v.value?.name ?? t('vehicles.title')} · ${t('common.appName')}` })
const isMine = computed(() => !!v.value && v.value.instructor_id === auth.instructorId)
const docs = computed(() => (v.value ? docState(v.value, today) : []))
const km = useCountUp(() => v.value?.odometer_km ?? 0, 1000)
const yearCost = computed(() => (logs.data.value ?? []).filter((l) => l.occurred_on >= addDaysKey(today, -365)).reduce((n, l) => n + Number(l.cost ?? 0), 0))
const othersThisWeek = computed(() => (board.data.value ?? []).filter((b) => b.vehicle_id === id && !b.mine))

const NUMBER_LOCALE = { he: 'he-IL', ar: 'ar-IL-u-nu-latn', ru: 'ru-RU' } as const
const fmtNum = (n: number) => n.toLocaleString(NUMBER_LOCALE[locale.value])

const editOpen = ref(false)
const logOpen = ref(false)
const confirmDelete = ref(false)
const busy = ref(false)
const sharing = ref(false)
const logKind = ref<'odometer' | 'service' | 'fuel' | 'other'>('service')
const logTitle = ref('')
const logKm = ref('')
const logCost = ref('')
const logDate = ref(today)
const LOG_ICONS = { service: Wrench, odometer: Gauge, fuel: Fuel, other: Receipt } as const
type LogKind = keyof typeof LOG_ICONS
const LOG_KEYS = Object.keys(LOG_ICONS) as LogKind[]
// 'other' is a plural category name, so its label lives under 'misc'.
const logLabel = (k: string) => t(`vehicles.log.kinds.${k === 'other' ? 'misc' : k}`)
const logIcon = (k: string) => LOG_ICONS[k as LogKind] ?? Receipt

function openLog() {
  logKind.value = 'service'; logTitle.value = ''; logKm.value = ''; logCost.value = ''; logDate.value = today
  logOpen.value = true
}
async function saveLog() {
  busy.value = true
  try {
    await addVehicleLog(auth.instructorId!, id, { kind: logKind.value, title: logTitle.value.trim() || null, odometer_km: logKm.value ? Number(logKm.value) : null, cost: logCost.value ? Number(logCost.value) : null, occurred_on: logDate.value })
    toast.success(t('vehicles.log.saved'))
    logOpen.value = false
    invalidate(`i:vehicles:${id}`)
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
async function removeLog(logId: string) {
  try { await deleteVehicleLog(logId); invalidate(`i:vehicles:${id}:logs`) } catch (e) { toast.error(humanError(e)) }
}
async function remove() {
  busy.value = true
  try {
    await deleteVehicle(id)
    invalidate('i:vehicles'); invalidate('i:school')
    toast.success(t('vehicles.detail.removed'))
    router.replace('/i/vehicles')
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
async function toggleShare() {
  if (!v.value || sharing.value) return
  const next = !v.value.school_id
  sharing.value = true
  try {
    await shareVehicle(id, next)
    toast.success(next ? t('vehicles.share.on') : t('vehicles.share.off'))
    invalidate('i:vehicles'); invalidate('i:school')
  } catch (e) { toast.error(humanError(e)) } finally { sharing.value = false }
}
</script>

<template>
  <main class="screen">
    <TopBar back="/i/vehicles">
      <template v-if="isMine" #end>
        <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('common.actions.edit')" :title="t('common.actions.edit')" @click="editOpen = true"><Pencil :size="20" /></button>
      </template>
    </TopBar>

    <div v-if="vehicle.loading.value || !v" class="grid gap-3" aria-busy="true"><div class="skeleton h-48 rounded-[1.5rem]" /><div class="skeleton h-24" /></div>
    <template v-else>
      <!-- The cockpit: class first, then the name and the plate, then the odometer. -->
      <section class="cockpit fade-up mb-5 p-5">
        <div class="flex items-start gap-4">
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-1.5 text-xs font-bold text-white/60">
              <VehicleKindIcon :kind="v.kind" :size="15" />
              <span>{{ VEHICLE_KINDS[v.kind] }} · {{ TRANSMISSIONS[v.transmission] }}</span>
            </p>
            <h1 class="display mt-1.5 clamp-2">{{ v.name }}</h1>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <VehiclePlate :plate="v.plate" />
              <span v-if="v.school_id" class="tag bg-white/10 text-white"><Share2 :size="12" />{{ t('vehicles.sharedTag') }}</span>
              <span v-if="!v.active" class="tag bg-white/10 text-white/70">{{ t('vehicles.inactive') }}</span>
            </div>
          </div>
          <div class="flex shrink-0 flex-col items-center gap-1.5">
            <ClassBadge :category="v.licence_category" size="lg" tone="plate" />
            <span class="max-w-[6rem] text-center text-[0.6875rem] font-bold leading-tight text-white/60">{{ CATEGORY_NAMES[v.licence_category] }}</span>
          </div>
        </div>
        <div class="lane my-4" aria-hidden="true" />
        <div class="flex items-end justify-between gap-4">
          <div>
            <p class="text-[0.6875rem] font-bold text-white/50">{{ t('vehicles.detail.odometer') }}</p>
            <p class="num text-3xl font-bold leading-none"><bdi>{{ fmtNum(km) }}</bdi> <span class="text-sm font-bold text-white/60">{{ t('vehicles.detail.kmUnit') }}</span></p>
          </div>
          <div class="text-end">
            <p class="text-[0.6875rem] font-bold text-white/50">{{ t('vehicles.detail.yearCost') }}</p>
            <p class="num text-xl font-bold leading-none">{{ formatMoney(yearCost) }}</p>
          </div>
        </div>
      </section>

      <!-- Share with the school (owner of the vehicle, member of a school). -->
      <section v-if="isMine && school.data.value" class="fade-up-2 card mb-5 flex items-center gap-4 p-4">
        <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" :class="v.school_id ? 'bg-info-100 text-info' : 'bg-paper-2 text-ink-2'"><Share2 :size="20" /></span>
        <span class="min-w-0 flex-1">
          <span id="share-label" class="block font-bold leading-tight">{{ t('vehicles.share.label') }}</span>
          <span class="mt-0.5 block text-sm text-muted">{{ v.school_id ? t('vehicles.share.onText', { school: school.data.value.name }) : t('vehicles.share.offText') }}</span>
        </span>
        <button
          type="button" role="switch" class="switch shrink-0" :aria-checked="!!v.school_id" aria-labelledby="share-label"
          :disabled="sharing" @click="toggleShare"
        >
          <span class="switch-knob" />
        </button>
      </section>

      <section class="fade-up-2 mb-6 grid grid-cols-3 gap-2">
        <div v-for="d in docs" :key="d.key" class="card p-3 text-center">
          <p class="text-[0.6875rem] font-bold text-muted">{{ d.label }}</p>
          <p class="num mt-1 text-sm font-bold">{{ d.date ? formatDateShort(d.date + 'T12:00:00') : '—' }}</p>
          <p class="tag mt-1.5 whitespace-normal" :class="d.tone === 'expired' ? 'tag-danger' : d.tone === 'soon' ? 'tag-amber' : d.tone === 'ok' ? 'tag-brand' : 'tag-muted'">{{ d.text }}</p>
        </div>
      </section>

      <section v-if="week.data.value?.length" class="fade-up-3 mb-6">
        <h2 class="h2 mb-2">{{ t('vehicles.detail.thisWeek') }} <span class="font-semibold text-muted">· <bdi>{{ week.data.value.length }}</bdi></span></h2>
        <div class="card overflow-hidden">
          <RouterLink v-for="l in week.data.value" :key="l.id" :to="`/i/students/${l.student?.id}`" class="row">
            <span class="num w-12 shrink-0 font-bold" dir="ltr">{{ formatTime(l.starts_at) }}</span>
            <span class="min-w-0 flex-1 clamp-2 font-bold">{{ l.student?.full_name }}</span>
            <span class="text-sm text-muted">{{ relativeDayLabel(l.starts_at) }}</span>
          </RouterLink>
        </div>
      </section>

      <section v-if="othersThisWeek.length" class="fade-up-3 mb-6">
        <h2 class="h2 mb-2">{{ t('vehicles.detail.othersThisWeek') }}</h2>
        <div class="card overflow-hidden">
          <div v-for="b in othersThisWeek" :key="b.starts_at + b.instructor_id" class="row">
            <span class="num shrink-0 font-bold">{{ timeRange(formatTime(b.starts_at), formatTime(b.ends_at)) }}</span>
            <span class="min-w-0 flex-1 clamp-2 font-bold">{{ b.instructor_name }}</span>
            <span class="text-sm text-muted">{{ relativeDayLabel(b.starts_at) }}</span>
          </div>
        </div>
      </section>

      <section v-if="isMine" class="fade-up-4">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="h2">{{ t('vehicles.log.title') }}</h2>
          <button type="button" class="btn btn-plate btn-sm" @click="openLog"><Plus :size="16" :stroke-width="2.6" />{{ t('vehicles.log.add') }}</button>
        </div>
        <div v-if="logs.loading.value" class="skeleton h-20" aria-busy="true" />
        <div v-else-if="logs.data.value?.length" class="card overflow-hidden">
          <div v-for="l in logs.data.value" :key="l.id" class="row">
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-2 text-ink-2"><component :is="logIcon(l.kind)" :size="16" /></span>
            <span class="min-w-0 flex-1">
              <span class="clamp-2 font-bold">{{ l.title || logLabel(l.kind) }}</span>
              <span class="block text-sm text-muted">{{ formatDayShort(l.occurred_on + 'T12:00:00') }}<template v-if="l.odometer_km"> · <bdi>{{ fmtNum(l.odometer_km) }}</bdi> {{ t('vehicles.detail.kmUnit') }}</template></span>
            </span>
            <span v-if="l.cost" class="num font-bold">{{ formatMoney(l.cost) }}</span>
            <button type="button" class="btn btn-ghost btn-sm px-2" :aria-label="t('vehicles.log.delete')" :title="t('vehicles.log.delete')" @click="removeLog(l.id)"><Trash2 :size="15" /></button>
          </div>
        </div>
        <p v-else class="rounded-2xl border border-dashed border-line-2 px-5 py-6 text-sm text-muted">{{ t('vehicles.log.empty') }}</p>
      </section>

      <button v-if="isMine" type="button" class="btn btn-ghost btn-block mt-6 text-danger" @click="confirmDelete = true"><Trash2 :size="16" />{{ t('vehicles.detail.remove') }}</button>
    </template>

    <VehicleFormSheet :open="editOpen" :vehicle="v" @close="editOpen = false" @saved="invalidate('i:vehicles'); invalidate('i:school')" />
    <BottomSheet :open="logOpen" :title="t('vehicles.log.sheetTitle')" @close="logOpen = false">
      <form class="grid gap-4" @submit.prevent="saveLog">
        <div class="grid grid-cols-4 gap-2">
          <button v-for="key in LOG_KEYS" :key="key" type="button" class="chip flex-col gap-1 py-2 text-xs" :aria-pressed="logKind === key" @click="logKind = key"><component :is="LOG_ICONS[key]" :size="18" />{{ logLabel(key) }}</button>
        </div>
        <div v-if="logKind !== 'odometer'" class="field"><label class="field-label" for="log-title">{{ t('vehicles.log.what') }}</label><input id="log-title" v-model="logTitle" class="input" :placeholder="t('vehicles.log.whatPlaceholder')" maxlength="120" /></div>
        <div class="grid grid-cols-2 gap-3">
          <div class="field"><label class="field-label" for="log-km">{{ t('vehicles.log.km') }}</label><input id="log-km" v-model="logKm" type="number" inputmode="numeric" min="0" class="input input-ltr num" /></div>
          <div v-if="logKind !== 'odometer'" class="field"><label class="field-label" for="log-cost">{{ t('vehicles.log.cost') }}</label><input id="log-cost" v-model="logCost" type="number" inputmode="decimal" min="0" class="input input-ltr num" /></div>
        </div>
        <div class="field"><label class="field-label" for="log-date">{{ t('vehicles.log.date') }}</label><input id="log-date" v-model="logDate" type="date" class="input" /></div>
        <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="busy"><Spinner v-if="busy" /><template v-else>{{ t('common.actions.save') }}</template></button>
      </form>
    </BottomSheet>
    <ConfirmSheet
      :open="confirmDelete" :title="t('vehicles.detail.removeTitle', { name: v?.name ?? '' })" :text="t('vehicles.detail.removeText')"
      :confirm-label="t('vehicles.detail.removeConfirm')" danger :busy="busy" @close="confirmDelete = false" @confirm="remove"
    />
  </main>
</template>

<style scoped>
.switch {
  position: relative; width: 3.25rem; height: 2rem; border-radius: 999px; background: var(--color-line-2);
  transition: background-color var(--dur) var(--ease-out-soft); cursor: pointer;
}
.switch[aria-checked='true'] { background: var(--color-ink); }
.switch:disabled { opacity: 0.6; cursor: progress; }
.switch-knob {
  position: absolute; top: 0.25rem; inset-inline-start: 0.25rem; width: 1.5rem; height: 1.5rem; border-radius: 999px;
  background: #fff; box-shadow: 0 1px 3px rgb(11 13 18 / 0.3);
  transition: inset-inline-start var(--dur) var(--ease-spring), background-color var(--dur);
}
.switch[aria-checked='true'] .switch-knob { inset-inline-start: 1.5rem; background: var(--color-plate); }
@media (prefers-reduced-motion: reduce) { .switch, .switch-knob { transition: none; } }
</style>
