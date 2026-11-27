<script setup lang="ts">
// Three short steps: who you are; the lesson, the price and the first vehicle; when you work.
// Then the invite link. The vehicle is any class (car, motorcycle, truck, bus, tractor) and optional.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '@/i18n'
import { supabase } from '@/lib/supabase'
import { createVehicle, listVehicles } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { normalizeIsraeliPhone, formatIsraeliPhone } from '@/lib/phone'
import { CATEGORY_NAMES, LICENCE_CATEGORIES, KIND_FOR_TRACK, VEHICLE_KINDS, licenceTrack, type Track } from '@/lib/domain'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import WorkingHoursEditor, { type DayHours } from '@/components/instructor/WorkingHoursEditor.vue'

const auth = useAuthStore()
const router = useRouter()

/** The classes, grouped by the kind of vehicle they are taught on. */
const GROUPS: Array<{ track: Track; classes: string[] }> = [
  { track: 'car', classes: ['B'] },
  { track: 'moto', classes: ['A2', 'A1', 'A'] },
  { track: 'heavy', classes: ['C1', 'C', 'CE'] },
  { track: 'bus', classes: ['D', 'D1', 'D2', 'D3'] },
  { track: 'tractor', classes: ['1'] },
]
const code = (c: string) => (c === 'CE' ? 'C+E' : c)

const step = ref(1)
const fullName = ref(auth.profile?.full_name ?? '')
const phone = ref(formatIsraeliPhone(auth.profile?.phone))
const lessonMinutes = ref(40)
const lessonPrice = ref('')
const vehicleClass = ref<string | null>(null)
const vehicleName = ref('')
const vehiclePlate = ref('')
const days = ref<DayHours[]>(Array.from({ length: 7 }, (_, weekday) => ({ weekday, on: weekday < 5, start: '08:00', end: '18:00' })))
const busy = ref(false)
const error = ref<string | null>(null)
const phoneError = ref<string | null>(null)
const plateError = ref<string | null>(null)

const onDays = computed(() => days.value.filter((d) => d.on))
const track = computed<Track | null>(() => (vehicleClass.value ? licenceTrack(vehicleClass.value) : null))
const plateDigits = computed(() => vehiclePlate.value.replace(/\D/g, ''))

function pickClass(c: string) {
  vehicleClass.value = vehicleClass.value === c ? null : c
  plateError.value = null
}

function next() {
  error.value = phoneError.value = plateError.value = null
  if (step.value === 1) {
    if (!fullName.value.trim()) { error.value = t('onboarding.errors.name'); return }
    if (phone.value.trim() && !normalizeIsraeliPhone(phone.value)) { phoneError.value = t('onboarding.errors.phone'); return }
  }
  if (step.value === 2 && vehicleClass.value) {
    if (plateDigits.value && (plateDigits.value.length < 5 || plateDigits.value.length > 8)) { plateError.value = t('onboarding.errors.plate'); return }
  }
  step.value++
}

async function addFirstVehicle() {
  const category = vehicleClass.value
  const userId = auth.userId
  if (!category || !userId) return
  // A retry after a half-finished setup must not add the vehicle twice.
  if ((await listVehicles()).length) return
  await createVehicle(userId, {
    // No name typed: the class name ("אופנוע קל") is a fine first label.
    name: (vehicleName.value.trim() || CATEGORY_NAMES[category] || category).slice(0, 60),
    plate: plateDigits.value || null,
    licence_category: category,
    kind: KIND_FOR_TRACK[licenceTrack(category)],
  })
}

async function finish() {
  error.value = null
  if (!onDays.value.length) { error.value = t('onboarding.errors.noDays'); return }
  busy.value = true
  try {
    const { error: e } = await supabase.rpc('setup_instructor', {
      p_full_name: fullName.value.trim(),
      p_phone: normalizeIsraeliPhone(phone.value) ?? '',
      p_lesson_minutes: lessonMinutes.value,
      p_days: onDays.value.map((d) => ({ weekday: d.weekday, start: d.start, end: d.end })),
      p_lesson_price: Number(lessonPrice.value) || 0,
    })
    if (e) throw e
    await addFirstVehicle()
    await auth.loadContext()
    // Land on the dashboard: the first-steps card takes it from here, with one short celebration.
    router.replace({ path: '/i', query: { welcome: '1' } })
  } catch (e) {
    error.value = humanError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="screen screen--bare flex flex-col">
    <div class="mb-7 mt-4 flex items-center justify-between">
      <AppLogo :size="40" draw />
      <!-- three stops on a short road -->
      <div class="relative flex w-28 items-center justify-between" role="img" :aria-label="t('onboarding.stepOf', { step, total: 3 })">
        <span class="absolute inset-x-2 top-1/2 h-1 -translate-y-1/2 rounded-full bg-asphalt" aria-hidden="true" />
        <span v-for="n in 3" :key="n" class="relative h-4 w-4 rounded-full border-[3px] border-asphalt transition-colors duration-300" :class="n < step ? 'bg-asphalt' : n === step ? 'bg-plate' : 'bg-paper'" aria-hidden="true" />
      </div>
    </div>

    <template v-if="step === 1">
      <h1 class="display fade-up mb-2">{{ t('onboarding.step1.title') }}</h1>
      <p class="fade-up mb-6 text-sm text-muted">{{ t('onboarding.step1.lead') }}</p>
      <div class="fade-up-2 grid gap-4">
        <TextField v-model="fullName" :label="t('onboarding.fields.fullName')" autocomplete="name" required />
        <TextField v-model="phone" :label="t('onboarding.fields.phone')" :placeholder="t('onboarding.fields.phonePlaceholder')" inputmode="tel" ltr :error="phoneError" :hint="t('onboarding.fields.phoneHint')" />
      </div>
    </template>

    <template v-else-if="step === 2">
      <h1 class="display fade-up mb-2 whitespace-pre-line">{{ t('onboarding.step2.title') }}</h1>
      <p class="fade-up mb-6 text-sm text-muted">{{ t('onboarding.step2.lead') }}</p>

      <p class="field-label fade-up-2 mb-2">{{ t('onboarding.step2.length') }}</p>
      <div class="fade-up-2 grid grid-cols-3 gap-2">
        <button v-for="m in [40, 45, 60]" :key="m" type="button" class="chip h-16 text-xl" :aria-pressed="lessonMinutes === m" @click="lessonMinutes = m">{{ t('common.minutesShort', { n: m }) }}</button>
      </div>

      <div class="fade-up-3 mt-5">
        <TextField v-model="lessonPrice" :label="t('onboarding.fields.price')" type="number" inputmode="decimal" ltr placeholder="180" :hint="t('onboarding.fields.priceHint')" name="lessonPrice" />
      </div>

      <section class="fade-up-4 mt-7" aria-labelledby="vehicle-title">
        <div class="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="vehicle-title" class="h2">{{ t('onboarding.step2.vehicle') }}</h2>
          <span class="tag tag-muted">{{ t('onboarding.step2.optional') }}</span>
        </div>
        <p class="mb-3 text-pretty text-sm text-muted">{{ t('onboarding.step2.vehicleLead') }}</p>

        <div class="card divide-y divide-line">
          <div v-for="g in GROUPS" :key="g.track" class="flex items-center gap-2.5 py-2.5 pe-2.5 ps-3.5">
            <span class="w-[4.5rem] shrink-0 text-[0.8125rem] font-semibold leading-tight text-ink-2">{{ t(`onboarding.tracks.${g.track}`) }}</span>
            <div class="flex flex-1 flex-wrap gap-1.5">
              <button
                v-for="c in g.classes" :key="c" type="button" class="chip class-chip" dir="ltr"
                :aria-pressed="vehicleClass === c" :aria-label="LICENCE_CATEGORIES[c]" @click="pickClass(c)"
                v-text="code(c)"
              />
            </div>
          </div>
        </div>

        <div v-if="vehicleClass && track" class="fade-up mt-4 grid gap-4">
          <p class="flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <span class="tag tag-plate">{{ LICENCE_CATEGORIES[vehicleClass] }}</span>
            <span>{{ t('onboarding.step2.kind', { kind: VEHICLE_KINDS[KIND_FOR_TRACK[track]] }) }}</span>
          </p>
          <div class="grid grid-cols-[1fr_8.5rem] items-start gap-3">
            <TextField v-model="vehicleName" :label="t('onboarding.fields.vehicleName')" :placeholder="t(`onboarding.placeholders.${track}`)" name="vehicleName" />
            <TextField v-model="vehiclePlate" :label="t('onboarding.fields.plate')" placeholder="12-345-67" inputmode="numeric" ltr :error="plateError" :hint="t('onboarding.step2.optional')" name="vehiclePlate" />
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <h1 class="display fade-up mb-2 whitespace-pre-line">{{ t('onboarding.step3.title') }}</h1>
      <p class="fade-up mb-6 text-sm text-muted">{{ t('onboarding.step3.lead') }}</p>
      <div class="fade-up-2"><WorkingHoursEditor v-model="days" /></div>
    </template>

    <p v-if="error" class="mt-4 rounded-xl bg-danger-100 px-4 py-3 text-sm font-semibold text-danger" role="alert">{{ error }}</p>

    <div class="mt-auto grid gap-2 pt-8">
      <button v-if="step < 3" type="button" class="btn btn-primary btn-lg btn-block" @click="next">{{ t('common.actions.next') }}</button>
      <button v-else type="button" class="btn btn-plate btn-lg btn-block" :disabled="busy" @click="finish">
        <Spinner v-if="busy" /><template v-else>{{ t('onboarding.finish') }}</template>
      </button>
      <button v-if="step > 1" type="button" class="btn btn-ghost btn-block" @click="step--; error = null">{{ t('common.actions.back') }}</button>
    </div>
  </main>
</template>

<style scoped>
.class-chip { min-width: 2.75rem; min-height: 2.5rem; padding-inline: 0.5rem; font-size: 1rem; }
</style>
