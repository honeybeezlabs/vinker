<script setup lang="ts">
// The student's own corner: their details, photo and spoken language, their instructor, the rules, feedback, privacy, install, sign out.
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Phone, MessageCircle, LogOut, Camera, X, MessageSquareHeart, ChevronLeft, UserRound, Smartphone, ShieldCheck } from '@lucide/vue'
import { locale, t } from '@/i18n'
import { updateMyDetails } from '@/lib/api'
import { humanError } from '@/lib/errors'
import { formatIsraeliPhone, normalizeIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { useAuthStore } from '@/stores/auth'
import { useStudentContext } from '@/composables/useStudentContext'
import { useToast } from '@/composables/useToast'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import TextField from '@/components/ui/TextField.vue'
import Spinner from '@/components/ui/Spinner.vue'
import PreferencesCard from '@/components/platform/PreferencesCard.vue'
import PrivacyCard from '@/components/pilot/PrivacyCard.vue'
import FeedbackSheet from '@/components/pilot/FeedbackSheet.vue'
import StudentDocsLink from '@/components/platform/StudentDocsLink.vue'
import TourEntry from '@/components/tour/TourEntry.vue'
import InstallCard from '@/components/device/InstallCard.vue'
import DevicePermissionsCard from '@/components/device/DevicePermissionsCard.vue'
import PhotoCropSheet from '@/components/ui/PhotoCropSheet.vue'
import SectionTile from '@/components/ui/SectionTile.vue'
import TopBar from '@/components/ui/TopBar.vue'
import { loadPhotos, photoPathFor, photoUrl, removePhoto, updateMyProfile, uploadPhoto } from '@/lib/profile'
import { SPOKEN_LANGUAGES, languageName } from '@/lib/translate'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
// The account is a short hub; details, the app and privacy each open on their own screen (/s/me/<section>).
const SECTIONS = ['profile', 'app', 'privacy'] as const
type Section = (typeof SECTIONS)[number]
const section = computed<Section | null>(() => ((SECTIONS as readonly string[]).includes(String(route.params.section)) ? (route.params.section as Section) : null))
const tileIcons: Record<Section, unknown> = { profile: UserRound, app: Smartphone, privacy: ShieldCheck }
const toast = useToast()
const { instructor, rules, ensure } = useStudentContext()

const fullName = ref(auth.profile?.full_name ?? '')
const phone = ref(formatIsraeliPhone(auth.profile?.phone))
const pickup = ref(auth.student?.pickup_location ?? '')
const phoneError = ref<string | null>(null)
const saving = ref(false)

const dirty = computed(() => fullName.value.trim() !== (auth.profile?.full_name ?? '') || (normalizeIsraeliPhone(phone.value) ?? '') !== (auth.profile?.phone ?? '') || pickup.value.trim() !== (auth.student?.pickup_location ?? ''))

async function save() {
  phoneError.value = null
  const e164 = phone.value.trim() ? normalizeIsraeliPhone(phone.value) : null
  if (phone.value.trim() && !e164) { phoneError.value = t('student.account.badPhone', { example: t('student.account.phoneExample') }); return }
  saving.value = true
  try {
    await updateMyDetails(fullName.value.trim(), e164, pickup.value.trim())
    await auth.loadContext()
    toast.success(t('student.account.saved'))
  } catch (e) { toast.error(humanError(e)) } finally { saving.value = false }
}
// Profile: spoken language and photo, each saved the moment it changes.
const spoken = ref(auth.student?.spoken_language ?? 'he')
const profileBusy = ref(false)
const photoError = ref<string | null>(null)
const languages = computed(() => SPOKEN_LANGUAGES.map((code) => ({ code, name: languageName(code, locale.value) })))
const myPhoto = computed(() => photoUrl(auth.student?.photo_path))
watch(() => auth.student?.photo_path, (p) => { if (p) void loadPhotos([p]) }, { immediate: true })
async function saveProfile(lang: string | null, photoPath: string | null) {
  profileBusy.value = true
  try {
    await updateMyProfile(lang === 'he' ? null : lang, photoPath)
    await auth.loadContext()
    toast.success(t('profile.account.saved'))
  } catch (e) { toast.error(humanError(e)) } finally { profileBusy.value = false }
}
function onSpoken() { void saveProfile(spoken.value, auth.student?.photo_path ?? null) }
async function onPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  photoError.value = null
  if (!file || !auth.student) return
  if (!file.type.startsWith('image/')) { photoError.value = t('profile.photo.notImage'); return }
  cropFile.value = file // adjust first; saving happens in onCropped
}
// The photo as the person framed it in the adjust screen.
const cropFile = ref<File | null>(null)
async function onCropped(blob: Blob) {
  cropFile.value = null
  if (!auth.student) return
  profileBusy.value = true
  try {
    const path = await uploadPhoto(auth.student, blob)
    // A replaced photo keeps its path, so the watcher below would not fire: fetch the new link now.
    await loadPhotos([path])
    await saveProfile(auth.student.spoken_language, path)
  } catch { photoError.value = t('profile.photo.failed') } finally { profileBusy.value = false }
}
async function dropPhoto() {
  if (!auth.student) return
  await removePhoto(auth.student.photo_path ?? photoPathFor(auth.student)).catch(() => {})
  await saveProfile(auth.student.spoken_language, null)
}

const feedbackOpen = ref(false)
async function signOut() { await auth.signOut(); router.replace('/auth') }
onMounted(() => { void ensure() })
</script>

<template>
  <main class="screen">
    <TopBar v-if="section" :title="t(`student.account.hub.${section}.title`)" back="/s/me" />
    <template v-if="!section">
    <header class="fade-up mb-7 flex items-center gap-4">
      <PlateAvatar :name="auth.profile?.full_name || '?'" :size="64" joined :photo="myPhoto" />
      <div class="min-w-0">
        <h1 class="h1 clamp-2">{{ auth.profile?.full_name }}</h1>
        <p class="text-sm text-muted [overflow-wrap:anywhere]" dir="ltr" style="text-align: start">{{ auth.session?.user.email }}</p>
      </div>
    </header>

    <section v-if="instructor" class="fade-up-2 mb-8 overflow-hidden rounded-[1.5rem] bg-asphalt text-white" style="box-shadow: var(--shadow-ink)">
      <div class="flex items-center gap-3 p-5">
        <div class="min-w-0 flex-1">
          <p class="text-[0.6875rem] font-bold text-white/50">{{ t('student.account.yourInstructor') }}</p>
          <p class="clamp-2 text-xl font-bold">{{ instructor.full_name }}</p>
          <p v-if="instructor.phone" class="text-sm text-white/60" dir="ltr" style="text-align: start">{{ formatIsraeliPhone(instructor.phone) }}</p>
        </div>
        <template v-if="instructor.phone">
          <a :href="telHref(instructor.phone)" class="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20" :aria-label="t('student.account.callInstructor')"><Phone :size="19" /></a>
          <a :href="whatsappHref(instructor.phone)" target="_blank" rel="noopener" class="grid h-11 w-11 place-items-center rounded-full bg-plate text-ink transition-colors hover:bg-plate-2" :aria-label="t('student.account.whatsappInstructor')"><MessageCircle :size="19" /></a>
        </template>
      </div>
      <div class="lane mx-5" aria-hidden="true" />
      <dl v-if="rules" class="grid grid-cols-3 text-center">
        <div class="px-2 py-3.5"><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('student.account.lesson') }}</dt><dd class="num font-bold">{{ t('common.minutesShort', { n: rules.lesson_minutes }) }}</dd></div>
        <div class="px-2 py-3.5"><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('student.account.bookAhead') }}</dt><dd class="num font-bold">{{ t('student.account.days', { count: rules.max_days_ahead }) }}</dd></div>
        <div class="px-2 py-3.5"><dt class="text-[0.6875rem] font-bold text-white/50">{{ t('student.account.cancelUntil') }}</dt><dd class="num font-bold">{{ rules.cancel_notice_hours ? t('student.account.hoursBefore', { count: rules.cancel_notice_hours }) : t('student.account.always') }}</dd></div>
      </dl>
    </section>

    <nav class="card fade-up-2 mb-8 overflow-hidden" data-testid="account-hub">
      <SectionTile v-for="x in SECTIONS" :key="x" :to="`/s/me/${x}`" :icon="tileIcons[x] as never" :title="t(`student.account.hub.${x}.title`)" :text="t(`student.account.hub.${x}.text`)" :testid="`account-tile-${x}`" />
    </nav>
    </template>

    <section v-if="section === 'profile'" class="fade-up-2 mb-8">
      <p class="eyebrow mb-2">{{ t('student.account.myDetails') }}</p>
      <form class="grid gap-3" @submit.prevent="save">
        <TextField v-model="fullName" :label="t('student.account.fullName')" autocomplete="name" />
        <TextField v-model="phone" :label="t('student.account.mobile')" inputmode="tel" ltr :placeholder="t('student.account.phoneExample')" :error="phoneError" />
        <TextField v-model="pickup" :label="t('student.account.pickup')" :placeholder="t('student.account.pickupExample')" :hint="t('student.account.pickupHint')" />
        <button type="submit" class="btn btn-secondary" :disabled="!dirty || saving"><Spinner v-if="saving" /><template v-else>{{ t('student.account.saveDetails') }}</template></button>
      </form>
    </section>

    <section v-if="section === 'profile'" class="fade-up-2 mb-8" data-testid="my-profile">
      <p class="eyebrow mb-2">{{ t('profile.account.title') }}</p>
      <div class="card grid gap-4 p-4">
        <div class="flex items-center gap-4">
          <img v-if="myPhoto" :src="myPhoto" :alt="t('profile.photo.alt', { name: auth.profile?.full_name ?? '' })" class="h-16 w-16 shrink-0 rounded-full bg-paper-2 object-cover" />
          <span v-else class="grid h-16 w-16 shrink-0 place-items-center rounded-full border-[1.5px] border-dashed border-line-2 bg-paper text-muted" aria-hidden="true"><Camera :size="22" /></span>
          <div class="min-w-0 flex-1">
            <p class="field-label">{{ t('profile.photo.label') }}</p>
            <div class="mt-1.5 flex flex-wrap gap-2">
              <label class="btn btn-secondary btn-sm cursor-pointer" :aria-disabled="profileBusy">
                <Spinner v-if="profileBusy" /><Camera v-else :size="16" />{{ myPhoto ? t('profile.photo.change') : t('profile.photo.add') }}
                <input type="file" accept="image/*" class="sr-only" :disabled="profileBusy" data-testid="my-photo-input" @change="onPhoto" />
              </label>
              <button v-if="myPhoto" type="button" class="btn btn-ghost btn-sm" :disabled="profileBusy" @click="dropPhoto"><X :size="16" />{{ t('profile.photo.remove') }}</button>
            </div>
            <p class="field-hint mt-1">{{ t('profile.photo.hint') }}</p>
            <p v-if="photoError" class="field-error" role="alert">{{ photoError }}</p>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="my-spoken">{{ t('profile.spoken.label') }}</label>
          <select id="my-spoken" v-model="spoken" class="input" :disabled="profileBusy" data-testid="my-spoken" @change="onSpoken">
            <option v-for="l in languages" :key="l.code" :value="l.code">{{ l.name }}</option>
          </select>
          <p class="field-hint">{{ t('profile.spoken.hint') }}</p>
        </div>
      </div>
    </section>

    <template v-if="!section">
    <StudentDocsLink class="fade-up-2 mb-8" />

    <button type="button" class="card card-press fade-up-3 mb-8 flex w-full items-center gap-4 p-4 text-start" data-testid="feedback-entry" @click="feedbackOpen = true">
      <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-plate text-ink"><MessageSquareHeart :size="21" /></span>
      <span class="min-w-0 flex-1">
        <span class="clamp-2 font-bold leading-tight">{{ t('pilot.entry.title') }}</span>
        <span class="clamp-2 text-sm text-muted">{{ t('pilot.entry.text') }}</span>
      </span>
      <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
    </button>
</template>

    <template v-if="section === 'app'">
      <PreferencesCard class="fade-up-3 mb-8" />
      <TourEntry role="student" class="fade-up-3 mb-8" />
      <InstallCard class="fade-up-3 mb-8" />
      <DevicePermissionsCard class="fade-up-3 mb-8" />
    </template>

    <PrivacyCard v-if="section === 'privacy'" class="fade-up-3 mb-8" />


    <button v-if="!section" type="button" class="btn btn-ghost btn-block" @click="signOut"><LogOut :size="18" />{{ t('student.account.signOut') }}</button>

    <FeedbackSheet :open="feedbackOpen" @close="feedbackOpen = false" />
    <PhotoCropSheet :file="cropFile" @done="onCropped" @cancel="cropFile = null" />
  </main>
</template>
