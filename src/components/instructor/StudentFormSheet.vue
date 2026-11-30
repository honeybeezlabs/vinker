<script setup lang="ts">
// The student's file. Three fields to start; the rest of the record sits one tap below.
// Every licence class, grouped by vehicle type; gears only where the licence records them.
import { computed, onUnmounted, ref, watch } from 'vue'
import { ChevronDown, Camera, X } from '@lucide/vue'
import { locale, t } from '@/i18n'
import { createStudent, licenceRules, listVehicles, updateStudent, type LicenceRule, type StudentInput } from '@/lib/api'
import { addHeldLicence, licencePaths, type LicencePath } from '@/lib/platform'
import { humanError } from '@/lib/errors'
import { CATEGORY_KEYS, LICENCE_CATEGORIES, STUDENT_STATUS, TRANSMISSIONS, isValidIsraeliId, licenceTrack, normalizeIsraeliId, type Track } from '@/lib/domain'
import { categoryCode, ministryAge, pathStatuses, seniorityLabel } from '@/lib/grades'
import { lessonsCount, todayKey } from '@/lib/time'
import { normalizeIsraeliPhone, formatIsraeliPhone } from '@/lib/phone'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import type { Invitation, Student, Vehicle } from '@/lib/supabase'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import { RESTRICTIONS, loadPhotos, photoUrl, removePhoto, uploadPhoto } from '@/lib/profile'
import { SPOKEN_LANGUAGES, languageName } from '@/lib/translate'
import PhotoCropSheet from '@/components/ui/PhotoCropSheet.vue'

const props = defineProps<{ open: boolean; student?: Student | null }>()
const emit = defineEmits<{ close: []; created: [student: Student, invitation: Invitation]; updated: [student: Student] }>()
const auth = useAuthStore()
const toast = useToast()
const today = todayKey()

const fullName = ref('')
const phone = ref('')
const email = ref('')
const idNumber = ref('')
const birthDate = ref('')
const address = ref('')
const pickup = ref('')
const category = ref('B')
const transmission = ref('automatic')
const status = ref('active')
const vehicleId = ref<string | null>(null)
const price = ref('')
const target = ref('')
const canBook = ref(true)
const heldCategory = ref('')
const heldDate = ref('')
const more = ref(false)
const vehicles = ref<Vehicle[]>([])
const busy = ref(false)
const error = ref<string | null>(null)
const phoneError = ref<string | null>(null)
const idError = ref<string | null>(null)
const heldError = ref<string | null>(null)
// profile: spoken language, restrictions, photo (uploaded on save, resized in the browser)
const spoken = ref('he')
const restrictions = ref<string[]>([])
const restrictionsNote = ref('')
const photoBlob = ref<Blob | null>(null)
const photoPreview = ref<string | null>(null)
const photoRemoved = ref(false)
const photoError = ref<string | null>(null)
const languages = computed(() => SPOKEN_LANGUAGES.map((code) => ({ code, name: languageName(code, locale.value) })))
const shownPhoto = computed(() => photoPreview.value ?? (photoRemoved.value ? null : photoUrl(props.student?.photo_path)))
function toggleRestriction(r: string) {
  restrictions.value = restrictions.value.includes(r) ? restrictions.value.filter((x) => x !== r) : [...restrictions.value, r]
}
function clearPreview() {
  if (photoPreview.value) URL.revokeObjectURL(photoPreview.value)
  photoPreview.value = null
}
async function onPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  photoError.value = null
  if (!file) return
  if (!file.type.startsWith('image/')) { photoError.value = t('profile.photo.notImage'); return }
  cropFile.value = file // adjust first; the framed photo comes back in onCropped
}
const cropFile = ref<File | null>(null)
function onCropped(blob: Blob) {
  cropFile.value = null
  clearPreview()
  photoBlob.value = blob
  photoPreview.value = URL.createObjectURL(blob)
  photoRemoved.value = false
}
function dropPhoto() {
  clearPreview()
  photoBlob.value = null
  photoRemoved.value = true
}
onUnmounted(clearPreview)

// Classes grouped by vehicle type, in the order instructors think of them.
const TRACK_ORDER: Track[] = ['car', 'moto', 'heavy', 'bus', 'tractor']
const groups = computed(() => TRACK_ORDER.map((track) => ({
  track, label: t(`students.tracks.${track}`), keys: CATEGORY_KEYS.filter((k) => licenceTrack(k) === track),
})))
// The licence records automatic or manual gears for cars, trucks and buses; not for motorcycles or tractors.
const gearsMatter = computed(() => ['car', 'heavy', 'bus'].includes(licenceTrack(category.value)))

const defaultPrice = computed(() => Number(auth.currentInstructor?.lesson_price ?? 0))
const rules = ref<LicenceRule[]>([])
const paths = ref<LicencePath[]>([])
const rule = computed(() => rules.value.find((r) => r.category === category.value) ?? null)
const classPaths = computed(() => paths.value.filter((p) => p.category === category.value))
// What the licence entered here (on a new file) does to the minimum.
const heldRows = computed(() => (heldCategory.value && heldDate.value ? [{ category: heldCategory.value, obtained_on: heldDate.value }] : []))
const reduced = computed(() => {
  const met = pathStatuses(classPaths.value.filter((p) => p.min_lessons != null), heldRows.value, today).filter((p) => p.state === 'met')
  return met.length ? Math.min(...met.map((p) => p.min_lessons!)) : null
})
const requires = computed(() => classPaths.value.filter((p) => p.required).map((p) => (p.months
  ? t('grades.pre.needFor', { held: categoryCode(p.held), time: seniorityLabel(p.months) })
  : t('grades.pre.need', { held: categoryCode(p.held) }))))
// The target a student gets when none is set: the instructor's for B, then what a held licence earns, then the official minimum.
const defaultTarget = computed(() => (category.value === 'B' ? auth.currentInstructor?.target_lessons : reduced.value ?? rule.value?.min_lessons) ?? auth.currentInstructor?.target_lessons ?? 28)
const showNote = computed(() => locale.value === 'he' && !!rule.value?.lessons_note && !/^\d+(\.0)?$/.test(rule.value.lessons_note) && !!rule.value.min_lessons)

// Only vehicles of this class can be booked for this student.
const fitting = computed(() => vehicles.value.filter((v) => v.licence_category === category.value))
const heldOptions = computed(() => CATEGORY_KEYS.filter((k) => k !== category.value))

function onCategory() {
  if (vehicleId.value && !fitting.value.some((v) => v.id === vehicleId.value)) vehicleId.value = null
  if (heldCategory.value === category.value) heldCategory.value = ''
}

watch(() => props.open, async (open) => {
  if (!open) return
  const s = props.student
  fullName.value = s?.full_name ?? ''
  phone.value = formatIsraeliPhone(s?.phone)
  email.value = s?.email ?? ''
  idNumber.value = s?.id_number ?? ''
  birthDate.value = s?.birth_date ?? ''
  address.value = s?.address ?? ''
  pickup.value = s?.pickup_location ?? ''
  category.value = s?.licence_category ?? 'B'
  transmission.value = s?.transmission ?? 'automatic'
  status.value = s?.status ?? 'active'
  vehicleId.value = s?.default_vehicle_id ?? null
  price.value = s?.lesson_price != null ? String(s.lesson_price) : ''
  target.value = s?.target_lessons != null ? String(s.target_lessons) : ''
  canBook.value = s?.can_book ?? true
  heldCategory.value = ''
  heldDate.value = ''
  spoken.value = s?.spoken_language ?? 'he'
  restrictions.value = [...(s?.restrictions ?? [])]
  restrictionsNote.value = s?.restrictions_note ?? ''
  clearPreview()
  photoBlob.value = null
  photoRemoved.value = false
  photoError.value = null
  if (s?.photo_path) void loadPhotos([s.photo_path])
  more.value = !!s
  error.value = phoneError.value = idError.value = heldError.value = null
  const [vs, rs, ps] = await Promise.all([
    listVehicles().catch(() => []),
    rules.value.length ? rules.value : licenceRules().catch(() => []),
    paths.value.length ? paths.value : licencePaths().catch(() => []),
  ])
  vehicles.value = vs.filter((v) => v.active || v.id === vehicleId.value)
  rules.value = rs
  paths.value = ps
})

async function savePhoto(s: Student): Promise<string> {
  try { return await uploadPhoto(s, photoBlob.value!) } catch (e) { throw new Error(humanError(e, t('profile.photo.failed'))) }
}

async function save() {
  error.value = phoneError.value = idError.value = heldError.value = null
  const name = fullName.value.trim()
  if (!name) { error.value = t('students.form.nameRequired'); return }
  let e164: string | null = null
  if (phone.value.trim()) {
    e164 = normalizeIsraeliPhone(phone.value)
    if (!e164) { phoneError.value = t('students.form.phoneInvalid'); return }
  }
  if (idNumber.value.trim() && !isValidIsraeliId(idNumber.value)) { idError.value = t('students.form.idInvalid'); more.value = true; return }
  if (!props.student && heldCategory.value && !heldDate.value) { heldError.value = t('grades.held.needDate'); return }
  if (!props.student && heldDate.value > today) { heldError.value = t('grades.held.futureDate'); return }
  busy.value = true
  try {
    const input: StudentInput & { full_name: string } = {
      full_name: name, phone: e164, email: email.value.trim() || null,
      id_number: idNumber.value.trim() ? normalizeIsraeliId(idNumber.value) : null,
      birth_date: birthDate.value || null, address: address.value.trim() || null, pickup_location: pickup.value.trim() || null,
      licence_category: category.value, transmission: transmission.value, status: status.value,
      default_vehicle_id: fitting.value.some((v) => v.id === vehicleId.value) ? vehicleId.value : null,
      lesson_price: price.value === '' ? null : Number(price.value), target_lessons: target.value === '' ? null : Number(target.value), can_book: canBook.value,
      spoken_language: spoken.value === 'he' ? null : spoken.value,
      restrictions: RESTRICTIONS.filter((r) => restrictions.value.includes(r)),
      restrictions_note: restrictionsNote.value.trim() || null,
    }
    if (props.student) {
      if (photoBlob.value) input.photo_path = await savePhoto(props.student)
      else if (photoRemoved.value && props.student.photo_path) {
        await removePhoto(props.student.photo_path).catch(() => {})
        input.photo_path = null
      }
      const updated = await updateStudent(props.student.id, input)
      toast.success(t('students.form.saved'))
      emit('updated', updated)
    } else {
      const { student: made, invitation } = await createStudent(input, auth.instructorId!)
      let student = made
      if (photoBlob.value) {
        // The file exists either way; a photo that failed can be added again from the file.
        try { student = await updateStudent(made.id, { photo_path: await savePhoto(made) }) } catch { toast.error(t('profile.photo.failed')) }
      }
      if (heldCategory.value && heldDate.value) {
        // The file exists either way; a failed licence can be added again from the file.
        try { await addHeldLicence(student.id, heldCategory.value, heldDate.value) } catch { toast.error(t('students.form.heldFailed')) }
      }
      emit('created', student, invitation)
    }
    emit('close')
  } catch (e) {
    error.value = humanError(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="open" :title="student ? t('students.form.titleEdit') : t('students.form.titleNew')" @close="emit('close')">
    <form class="grid max-h-[72dvh] gap-4 overflow-y-auto overscroll-contain pb-1" @submit.prevent="save">
      <TextField v-model="fullName" :label="t('students.form.fullName')" required autocomplete="off" name="studentName" />
      <TextField v-model="phone" :label="t('students.form.phone')" :placeholder="t('students.form.phonePlaceholder')" inputmode="tel" ltr :error="phoneError" name="studentPhone" />
      <div class="grid gap-3">
        <div class="field">
          <label class="field-label" for="st-cat">{{ t('students.form.category') }}</label>
          <select id="st-cat" v-model="category" class="input" @change="onCategory">
            <optgroup v-for="g in groups" :key="g.track" :label="g.label">
              <option v-for="k in g.keys" :key="k" :value="k">{{ LICENCE_CATEGORIES[k] }}</option>
            </optgroup>
          </select>
        </div>
        <div v-if="gearsMatter" class="field">
          <label class="field-label" for="st-trans">{{ t('students.form.transmission') }}</label>
          <select id="st-trans" v-model="transmission" class="input"><option v-for="(label, k) in TRANSMISSIONS" :key="k" :value="k">{{ label }}</option></select>
        </div>
      </div>
      <p v-if="rule" class="-mt-2 rounded-xl bg-paper-2 px-3 py-2 text-xs leading-relaxed text-ink-2" data-testid="licence-rule">
        <span class="font-bold">{{ t('students.form.rule.source') }}</span>
        <template v-if="rule.min_lessons">{{ ' ' }}{{ t('students.form.rule.min', { lessons: lessonsCount(rule.min_lessons) }) }}</template>
        <template v-else>{{ ' ' }}{{ t('students.form.rule.noMin') }}</template>
        <template v-if="rule.min_age_test">{{ ' ' }}{{ t('students.form.rule.age', { age: ministryAge(rule.min_age_test) }) }}</template>
        <template v-if="showNote">{{ ' ' }}{{ rule.lessons_note }}</template>
        <span v-if="requires.length" class="mt-1 block">{{ t('students.form.rule.requires', { need: requires.join(t('students.form.rule.or')) }) }}</span>
        <span v-if="reduced !== null && heldCategory" class="mt-1 block font-bold text-brand-700">
          {{ reduced === 0 ? t('students.form.rule.reducedNone', { held: categoryCode(heldCategory) }) : t('students.form.rule.reduced', { held: categoryCode(heldCategory), lessons: lessonsCount(reduced) }) }}
        </span>
      </p>

      <!-- a licence the student already holds: it can cut the minimum or meet a precondition -->
      <div v-if="!student" class="grid gap-3">
        <div class="field">
          <label class="field-label" for="st-held">{{ t('students.form.held') }}</label>
          <select id="st-held" v-model="heldCategory" class="input">
            <option value="">{{ t('students.form.heldNone') }}</option>
            <option v-for="k in heldOptions" :key="k" :value="k">{{ LICENCE_CATEGORIES[k] }}</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="st-held-date">{{ t('grades.held.date') }}</label>
          <input id="st-held-date" v-model="heldDate" type="date" class="input px-2" :max="today" :disabled="!heldCategory" :aria-invalid="!!heldError" />
        </div>
        <p v-if="heldError" class="field-error col-span-2" role="alert">{{ heldError }}</p>
      </div>

      <button type="button" class="flex items-center justify-between rounded-xl bg-paper-2 px-4 py-3 text-sm font-bold" :aria-expanded="more" @click="more = !more">
        {{ t('students.form.more') }}
        <ChevronDown :size="18" class="transition-transform duration-200" :class="{ 'rotate-180': more }" />
      </button>

      <div v-if="more" class="fade-up grid gap-4">
        <!-- profile: photo, spoken language, what to know on the road -->
        <div class="flex items-center gap-4" data-testid="student-photo">
          <img v-if="shownPhoto" :src="shownPhoto" :alt="t('profile.photo.alt', { name: fullName || '?' })" class="h-[4.5rem] w-[4.5rem] shrink-0 rounded-full bg-paper-2 object-cover" />
          <span v-else class="grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-line-2 bg-paper text-muted" aria-hidden="true"><Camera :size="24" /></span>
          <div class="min-w-0 flex-1">
            <p class="field-label">{{ t('profile.photo.label') }}</p>
            <div class="mt-1.5 flex flex-wrap gap-2">
              <label class="btn btn-secondary btn-sm cursor-pointer">
                <Camera :size="16" />{{ shownPhoto ? t('profile.photo.change') : t('profile.photo.add') }}
                <input type="file" accept="image/*" class="sr-only" data-testid="student-photo-input" @change="onPhoto" />
              </label>
              <button v-if="shownPhoto" type="button" class="btn btn-ghost btn-sm" @click="dropPhoto"><X :size="16" />{{ t('profile.photo.remove') }}</button>
            </div>
            <p class="field-hint mt-1">{{ t('profile.photo.hintInstructor') }}</p>
            <p v-if="photoError" class="field-error" role="alert">{{ photoError }}</p>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="st-spoken">{{ t('profile.spoken.label') }}</label>
          <select id="st-spoken" v-model="spoken" class="input" data-testid="student-spoken">
            <option v-for="l in languages" :key="l.code" :value="l.code">{{ l.name }}</option>
          </select>
          <p class="field-hint">{{ t('profile.spoken.hintInstructor') }}</p>
        </div>
        <fieldset class="grid gap-2">
          <legend class="field-label mb-2">{{ t('profile.restrictions.label') }}</legend>
          <div class="flex flex-wrap gap-2" data-testid="student-restriction-chips">
            <button v-for="r in RESTRICTIONS" :key="r" type="button" class="chip min-h-10 px-3 text-sm" :aria-pressed="restrictions.includes(r)" @click="toggleRestriction(r)">{{ t(`profile.restrictions.items.${r}`) }}</button>
          </div>
          <label class="sr-only" for="st-restr-note">{{ t('profile.restrictions.note') }}</label>
          <textarea id="st-restr-note" v-model="restrictionsNote" rows="2" maxlength="500" class="input min-h-[4.5rem] py-2.5" :placeholder="t('profile.restrictions.notePlaceholder')" />
        </fieldset>
        <div class="grid grid-cols-2 gap-3">
          <TextField v-model="idNumber" :label="t('students.form.idNumber')" inputmode="numeric" ltr :error="idError" name="studentId" />
          <div class="field"><label class="field-label" for="st-birth">{{ t('students.form.birthDate') }}</label><input id="st-birth" v-model="birthDate" type="date" class="input px-2" :max="today" /></div>
        </div>
        <TextField v-model="email" :label="t('students.form.email')" type="email" inputmode="email" ltr name="studentEmail" />
        <TextField v-model="address" :label="t('students.form.address')" name="studentAddress" />
        <TextField v-model="pickup" :label="t('students.form.pickup')" :placeholder="t('students.form.pickupPlaceholder')" name="studentPickup" />
        <div v-if="fitting.length" class="field">
          <label class="field-label" for="st-vehicle">{{ t('students.form.vehicle') }}</label>
          <select id="st-vehicle" v-model="vehicleId" class="input"><option :value="null">{{ t('students.form.noVehicle') }}</option><option v-for="v in fitting" :key="v.id" :value="v.id">{{ v.name }}</option></select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <TextField v-model="price" :label="t('students.form.price')" type="number" inputmode="decimal" ltr :placeholder="String(defaultPrice)" :hint="t('students.form.priceHint')" name="studentPrice" />
          <TextField v-model="target" :label="t('students.form.target')" type="number" inputmode="numeric" ltr :placeholder="String(defaultTarget)" :hint="t('students.form.targetHint')" name="studentTarget" />
        </div>
        <div v-if="student" class="field">
          <label class="field-label" for="st-status">{{ t('students.form.status') }}</label>
          <select id="st-status" v-model="status" class="input"><option v-for="(label, k) in STUDENT_STATUS" :key="k" :value="k">{{ label }}</option></select>
        </div>
        <label class="flex items-center justify-between gap-3 rounded-xl bg-paper-2 px-4 py-3 text-sm font-bold">
          {{ t('students.form.canBook') }}
          <input v-model="canBook" type="checkbox" class="h-5 w-5 shrink-0 accent-[var(--color-ink)]" />
        </label>
      </div>

      <p v-if="error" class="rounded-xl bg-danger-100 px-4 py-3 text-sm font-bold text-danger" role="alert">{{ error }}</p>
      <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="busy">
        <Spinner v-if="busy" /><template v-else>{{ student ? t('common.actions.save') : t('students.form.submitNew') }}</template>
      </button>
    </form>
    <PhotoCropSheet :file="cropFile" @done="onCropped" @cancel="cropFile = null" />
  </BottomSheet>
</template>
