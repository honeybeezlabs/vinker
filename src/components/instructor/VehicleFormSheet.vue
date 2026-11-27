<script setup lang="ts">
// Plate first: type the number and the vehicle fills itself from the ministry's registry
// (make, model, year, colour, annual test date). Everything stays editable.
// The licence class comes next and decides the kind: A* motorcycle, C* truck, D* bus, 1 tractor, B car.
import { computed, ref, watch } from 'vue'
import { BadgeCheck, LoaderCircle, SearchX } from '@lucide/vue'
import { t } from '@/i18n'
import { createVehicle, updateVehicle } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { lookupPlate, type GovVehicle } from '@/lib/govdata'
import { CATEGORY_NAMES, LICENCE_CATEGORIES, TRANSMISSIONS, VEHICLE_KINDS, formatPlate } from '@/lib/domain'
import { CLASS_GROUPS, classCode, kindForCategory } from '@/lib/fleet'
import { DOCS } from '@/lib/vehicleDocs'
import { formatDate } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import type { Vehicle } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import VehiclePlate from '@/components/ui/VehiclePlate.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'

const props = defineProps<{ open: boolean; vehicle?: Vehicle | null }>()
const emit = defineEmits<{ close: []; saved: [vehicle: Vehicle] }>()
const auth = useAuthStore()
const toast = useToast()

const name = ref('')
const plate = ref('')
const kind = ref('car')
const category = ref('B')
const transmission = ref('automatic')
const annualTest = ref('')
const insurance = ref('')
const licence = ref('')
const active = ref(true)
const busy = ref(false)
const error = ref<string | null>(null)

const lookup = ref<'idle' | 'loading' | 'found' | 'missing' | 'offline'>('idle')
const found = ref<GovVehicle | null>(null)
const digits = computed(() => plate.value.replace(/\D/g, ''))
let controller: AbortController | null = null
let timer: number | undefined

const DOC_MODELS = { annual_test_until: annualTest, insurance_until: insurance, licence_until: licence } as const
const namePlaceholder = computed(() => t(`vehicles.form.namePlaceholder.${kindForCategory(category.value)}`))

watch(() => props.open, (open) => {
  if (!open) return
  const v = props.vehicle
  name.value = v?.name ?? ''
  plate.value = formatPlate(v?.plate)
  category.value = v?.licence_category ?? 'B'
  kind.value = v?.kind ?? kindForCategory(category.value)
  transmission.value = v?.transmission ?? 'automatic'
  annualTest.value = v?.annual_test_until ?? ''
  insurance.value = v?.insurance_until ?? ''
  licence.value = v?.licence_until ?? ''
  active.value = v?.active ?? true
  error.value = null
  lookup.value = 'idle'
  found.value = null
})
// The class decides the kind of vehicle.
watch(category, (c) => { kind.value = kindForCategory(c) })

function pickClass(c: string) {
  if (c === category.value) return
  haptics.tap()
  category.value = c
}

// Look the plate up once it has 7 or 8 digits and the typing has paused.
watch(digits, (d) => {
  window.clearTimeout(timer)
  controller?.abort()
  if (d.length < 7) { lookup.value = 'idle'; found.value = null; return }
  timer = window.setTimeout(async () => {
    controller = new AbortController()
    lookup.value = 'loading'
    try {
      const v = await lookupPlate(d, controller.signal)
      found.value = v
      lookup.value = v ? 'found' : 'missing'
      if (v) apply(v)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') lookup.value = 'offline'
    }
  }, 450)
})

/** Fill what is still empty; never overwrite what the instructor chose. */
function apply(v: GovVehicle) {
  if (!name.value.trim()) name.value = v.label
  // A plate from the two-wheeler registry on a new vehicle still set to the default class: start at A2.
  if (!props.vehicle && v.source === 'motorcycle' && kindForCategory(category.value) !== 'motorcycle') category.value = 'A2'
  if (v.testUntil && !annualTest.value) annualTest.value = v.testUntil
}

async function save() {
  error.value = null
  if (!name.value.trim()) { error.value = t('vehicles.form.nameRequired', { example: namePlaceholder.value }); return }
  if (digits.value && (digits.value.length < 5 || digits.value.length > 8)) { error.value = t('vehicles.form.plateInvalid'); return }
  busy.value = true
  try {
    const input = {
      name: name.value.trim(), plate: digits.value || null, kind: kind.value, licence_category: category.value, transmission: transmission.value,
      annual_test_until: annualTest.value || null, insurance_until: insurance.value || null, licence_until: licence.value || null, active: active.value,
    }
    const saved = props.vehicle ? await updateVehicle(props.vehicle.id, input) : await createVehicle(auth.instructorId!, input)
    toast.success(props.vehicle ? t('vehicles.form.updated') : t('vehicles.form.added'))
    emit('saved', saved)
    emit('close')
  } catch (e) { error.value = humanError(e) } finally { busy.value = false }
}
</script>

<template>
  <BottomSheet :open="open" :title="vehicle ? t('vehicles.form.editTitle') : t('vehicles.form.newTitle')" @close="emit('close')">
    <form class="grid max-h-[70dvh] gap-4 overflow-y-auto overscroll-contain pb-1" @submit.prevent="save">
      <TextField v-model="plate" :label="t('vehicles.form.plate')" placeholder="12-345-678" inputmode="numeric" ltr name="vehiclePlate" :hint="t('vehicles.form.plateHint')" />

      <!-- what the registry says -->
      <div v-if="lookup !== 'idle'" class="lookup rounded-2xl border px-4 py-3" :class="lookup === 'found' ? 'border-brand-100 bg-brand-50' : 'border-line bg-paper'" role="status" aria-live="polite" data-testid="plate-lookup">
        <p v-if="lookup === 'loading'" class="flex items-center gap-2 text-sm font-bold text-ink-2"><LoaderCircle :size="16" class="animate-spin" />{{ t('vehicles.form.lookupLoading') }}</p>
        <template v-else-if="lookup === 'found' && found">
          <div class="flex items-start gap-3">
            <BadgeCheck :size="20" class="mt-0.5 shrink-0 text-brand" />
            <div class="min-w-0 flex-1">
              <p class="font-bold">{{ found.label }}</p>
              <p class="text-sm text-ink-2">
                {{ [found.color, found.fuel].filter(Boolean).join(' · ') }}<template v-if="found.testUntil">{{ found.color || found.fuel ? ' · ' : '' }}{{ t('vehicles.form.lookupTestUntil', { date: formatDate(found.testUntil + 'T12:00:00') }) }}</template>
              </p>
            </div>
            <VehiclePlate :plate="found.plate" size="sm" />
          </div>
          <p class="mt-1.5 text-xs text-muted">{{ t('vehicles.form.lookupFilled') }}</p>
        </template>
        <p v-else-if="lookup === 'missing'" class="flex items-center gap-2 text-sm text-ink-2"><SearchX :size="16" class="shrink-0" />{{ t('vehicles.form.lookupMissing') }}</p>
        <p v-else class="text-sm text-ink-2">{{ t('vehicles.form.lookupOffline') }}</p>
      </div>

      <TextField v-model="name" :label="t('vehicles.form.name')" :placeholder="namePlaceholder" name="vehicleName" />

      <!-- The class picker: one row per kind of vehicle, the class codes as chips. -->
      <fieldset class="grid gap-2">
        <legend class="field-label mb-2">{{ t('vehicles.form.class') }}</legend>
        <div v-for="g in CLASS_GROUPS" :key="g.kind" class="class-row flex items-center gap-3 rounded-2xl px-3 py-2" :class="{ 'is-on': kind === g.kind }">
          <span class="kind-dot grid h-9 w-9 shrink-0 place-items-center rounded-xl"><VehicleKindIcon :kind="g.kind" :size="19" /></span>
          <span class="min-w-0 flex-1 text-sm font-bold" :class="kind === g.kind ? 'text-ink' : 'text-ink-2'">{{ VEHICLE_KINDS[g.kind] }}</span>
          <span class="flex shrink-0 flex-wrap justify-end gap-1.5">
            <button
              v-for="c in g.classes" :key="c" type="button" class="chip class-chip num" :aria-pressed="category === c"
              :aria-label="LICENCE_CATEGORIES[c]" dir="ltr" @click="pickClass(c)"
            >{{ classCode(c) }}</button>
          </span>
        </div>
        <p class="field-hint" aria-live="polite">{{ t('vehicles.form.classHint', { name: CATEGORY_NAMES[category] }) }}</p>
      </fieldset>

      <div class="field">
        <label class="field-label" for="v-trans">{{ t('vehicles.form.transmission') }}</label>
        <select id="v-trans" v-model="transmission" class="input"><option v-for="(label, k) in TRANSMISSIONS" :key="k" :value="k">{{ label }}</option></select>
      </div>

      <p class="eyebrow -mb-1 mt-1">{{ t('vehicles.form.docsEyebrow') }}</p>
      <div class="grid grid-cols-3 gap-2">
        <div v-for="d in DOCS" :key="d.key" class="field">
          <label class="field-label" :for="`v-${d.key}`">{{ d.label }}</label>
          <input :id="`v-${d.key}`" v-model="DOC_MODELS[d.key].value" type="date" class="input px-2 text-sm" />
        </div>
      </div>

      <label v-if="vehicle" class="flex items-center justify-between gap-3 rounded-xl bg-paper-2 px-4 py-3 text-sm font-bold">
        {{ t('vehicles.form.active') }}
        <input v-model="active" type="checkbox" class="h-5 w-5 shrink-0 accent-[var(--color-ink)]" />
      </label>

      <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-bold text-danger" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="busy"><Spinner v-if="busy" /><template v-else>{{ vehicle ? t('common.actions.save') : t('vehicles.form.submitNew') }}</template></button>
    </form>
  </BottomSheet>
</template>

<style scoped>
.lookup { animation: fade-up var(--dur) var(--ease-out-soft) both; }
.class-row { background: var(--color-paper); transition: background-color var(--dur), box-shadow var(--dur); }
.class-row.is-on { background: var(--color-surface); box-shadow: 0 0 0 1.5px var(--color-ink); }
.kind-dot { background: var(--color-paper-2); color: var(--color-ink-2); transition: background-color var(--dur), color var(--dur); }
.is-on .kind-dot { background: var(--color-asphalt); color: var(--color-plate); }
.class-chip { min-height: 2.5rem; min-width: 2.75rem; padding-inline: 0.6rem; font-size: 0.9375rem; }
@media (prefers-reduced-motion: reduce) {
  .lookup { animation: none; }
  .class-row, .kind-dot { transition: none; }
}
</style>
