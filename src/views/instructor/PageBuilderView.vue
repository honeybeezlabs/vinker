<script setup lang="ts">
// The business page builder, /i/page: a short conversation instead of a form. Winker asks one thing
// at a time, the instructor answers with a tap or a line, and the business card at the top fills in
// live. Every answer stays a bubble that can be tapped to change it. Ends with publish or save as a
// draft (the draft previews at /<slug>). Re-opening it walks an existing page with every answer filled.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Check, Copy, ExternalLink, ImagePlus, MessageCircle, Plus, QrCode, Sparkles, Trash2, X } from '@lucide/vue'
import { t } from '@/i18n'
import { CATEGORY_KEYS, CATEGORY_NAMES } from '@/lib/domain'
import { errorCode, humanError } from '@/lib/errors'
import { updateInstructorRules, updateProfile } from '@/lib/api'
import { cleanSlugInput, isValidSlug, nextSlug, suggestSlug } from '@/lib/slug'
import { myPage, myPageClasses, pageImageUrl, pageUrl, savePage, slugAvailable, uploadPageImage, PAGE_TEMPLATES, type InstructorPage, type PageService, type PageTemplate } from '@/lib/publicPage'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import Spinner from '@/components/ui/Spinner.vue'
import AppLogo from '@/components/ui/AppLogo.vue'
import PhotoCropSheet from '@/components/ui/PhotoCropSheet.vue'
import BusinessCard from '@/components/biz/BusinessCard.vue'

const auth = useAuthStore()
const toast = useToast()
const uid = computed(() => auth.userId ?? '')

type Step = 'intro' | 'name' | 'area' | 'headline' | 'services' | 'about' | 'photo' | 'contact' | 'template' | 'slug' | 'publish'
const STEPS: Step[] = ['intro', 'name', 'area', 'headline', 'services', 'about', 'photo', 'contact', 'template', 'slug', 'publish']
const LANGS = ['he', 'ar', 'ru', 'en', 'am', 'fr', 'es', 'ti'] as const
const SERVICE_KINDS = ['lesson', 'double', 'test', 'refresh', 'internal'] as const
type ServiceKind = (typeof SERVICE_KINDS)[number]

const loading = ref(true)
const existing = ref<InstructorPage | null>(null)
const classes = ref<string[]>([])
const at = ref(0) // the step being answered
const typing = ref(false)
const saving = ref(false)
const done = ref<null | 'live' | 'draft'>(null)

const a = ref({
  name: '', business: '', area: '', headline: '',
  services: [] as (PageService & { kind?: ServiceKind })[], showPrices: true,
  languages: ['he'] as string[], years: null as number | null, about: '',
  photo: null as string | null, cover: null as string | null,
  showPhone: false, whatsapp: true, email: '', website: '', instagram: '', facebook: '', tiktok: '',
  template: 'night' as PageTemplate, slug: '',
})

const me = computed(() => auth.instructor)
const lessonPrice = computed(() => Number(me.value?.lesson_price ?? 0))
const testPrice = computed(() => Number(me.value?.test_price ?? 0))
const minutes = computed(() => me.value?.lesson_minutes ?? 40)
const phone = computed(() => auth.profile?.phone ?? null)
const firstName = computed(() => (auth.profile?.full_name ?? '').trim().split(/\s+/)[0] ?? '')

function serviceFor(kind: ServiceKind): PageService & { kind: ServiceKind } {
  const p = kind === 'lesson' ? lessonPrice.value : kind === 'double' ? lessonPrice.value * 2 : kind === 'test' ? testPrice.value : kind === 'refresh' ? lessonPrice.value : null
  const note = kind === 'lesson' ? t('builder.services.minutes', { n: minutes.value }) : kind === 'double' ? t('builder.services.minutes', { n: minutes.value * 2 }) : null
  return { kind, title: t(`builder.services.${kind}`), price: p && p > 0 ? p : null, note }
}

onMounted(async () => {
  if (!uid.value || auth.acting) { loading.value = false; return }
  try {
    const [p, cls] = await Promise.all([myPage(uid.value), myPageClasses(uid.value).catch(() => [])])
    existing.value = p
    classes.value = cls
    const prof = auth.profile
    a.value.name = prof?.full_name ?? ''
    a.value.business = me.value?.business_name ?? ''
    if (p) {
      Object.assign(a.value, {
        area: p.area ?? '', headline: p.headline ?? '', services: (p.services ?? []).map((s) => ({ ...s })), showPrices: p.show_price,
        languages: p.languages?.length ? [...p.languages] : ['he'], years: p.years_experience, about: p.about ?? '',
        photo: p.photo_path, cover: p.cover_path, showPhone: p.show_phone, whatsapp: p.whatsapp,
        email: p.email ?? '', website: p.website ?? '', instagram: p.instagram ?? '', facebook: p.facebook ?? '', tiktok: p.tiktok ?? '',
        template: p.template as PageTemplate, slug: p.slug,
      })
    } else {
      a.value.services = (['lesson', 'double', ...(testPrice.value > 0 ? ['test'] : [])] as ServiceKind[]).map(serviceFor)
      a.value.showPrices = lessonPrice.value > 0
      a.value.whatsapp = !!phone.value
      a.value.slug = suggestSlug(a.value.name, { fallback: a.value.business })
    }
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    loading.value = false
  }
})

// ---- the conversation

const chat = ref<HTMLElement | null>(null)
const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
async function scrollDown() {
  await nextTick()
  const last = chat.value?.querySelector<HTMLElement>('[data-current]')
  last?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
}
async function next() {
  if (!valid.value) return
  typing.value = true
  at.value = Math.min(STEPS.length - 1, at.value + 1)
  await scrollDown()
  setTimeout(() => { typing.value = false; void scrollDown() }, reduced ? 0 : 520)
}
function goTo(i: number) {
  if (saving.value) return
  done.value = null
  at.value = i
  void scrollDown()
}
const step = computed(() => STEPS[at.value]!)

const question = (s: Step) => s === 'intro'
  ? t(existing.value ? 'builder.q.introEdit' : 'builder.q.intro', { name: firstName.value })
  : t(`builder.q.${s}`)

const ORDER = CATEGORY_KEYS as readonly string[]
const classNames = computed(() => [...classes.value].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y)).map((c) => CATEGORY_NAMES[c]).filter(Boolean))
const headlineIdeas = computed(() => {
  const out = [t('builder.headlines.patient'), t('builder.headlines.first')]
  if (classNames.value.length) out.unshift(t('builder.headlines.classes', { classes: classNames.value.slice(0, 3).join(', ') }))
  if (a.value.area.trim()) out.unshift(t('builder.headlines.area', { area: a.value.area.trim() }))
  return out.slice(0, 4)
})

const contactBits = computed(() => {
  const v = a.value
  return [v.showPhone && t('biz.call'), v.whatsapp && t('biz.whatsapp'), v.instagram && t('biz.instagram'), v.facebook && t('biz.facebook'), v.tiktok && t('biz.tiktok'), v.website && t('biz.website'), v.email && t('biz.email')].filter(Boolean) as string[]
})
/** What my answer to a step says, as the bubble shows it. */
function answer(s: Step): string {
  const v = a.value
  switch (s) {
    case 'intro': return t('builder.yes')
    case 'name': return [v.business.trim(), v.name.trim()].filter(Boolean).join(' · ')
    case 'area': return v.area.trim() || t('builder.skip')
    case 'headline': return v.headline.trim() || t('builder.skip')
    case 'services': return v.services.filter((x) => x.title.trim()).map((x) => x.title).join(' · ') || t('builder.skip')
    case 'about': return [v.languages.map((l) => t(`biz.langs.${l}`)).join(', '), v.years ? `\u2066${v.years}+\u2069 ${t('biz.years')}` : ''].filter(Boolean).join(' · ') || t('builder.skip')
    case 'photo': return v.photo || v.cover ? '' : t('builder.skip')
    case 'contact': return contactBits.value.join(' · ') || t('builder.skip')
    case 'template': return t(`builder.templates.${v.template}`)
    case 'slug': return pageUrl(v.slug).replace(/^https?:\/\//, '')
    default: return ''
  }
}

// ---- checks per step

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const HANDLE_RE = /^[A-Za-z0-9._]{1,30}$/
/** "@dana.drive", "instagram.com/dana.drive/" → "dana.drive". */
function handle(raw: string, host: string): string {
  const s = raw.trim().replace(new RegExp(`^(https?://)?(www\\.)?${host}/@?`, 'i'), '').replace(/^@/, '').replace(/[/?#].*$/, '')
  return s
}
const linkErrors = computed(() => {
  const v = a.value
  const e: Record<string, boolean> = {}
  if (v.email.trim() && !EMAIL_RE.test(v.email.trim())) e.email = true
  if (v.website.trim() && !/^https:\/\/\S+\.\S+/.test(v.website.trim())) e.website = true
  if (v.instagram.trim() && !HANDLE_RE.test(handle(v.instagram, 'instagram\\.com'))) e.instagram = true
  if (v.tiktok.trim() && !HANDLE_RE.test(handle(v.tiktok, 'tiktok\\.com'))) e.tiktok = true
  if (v.facebook.trim() && !/^https:\/\/(www\.|m\.)?facebook\.com\/\S+/.test(v.facebook.trim())) e.facebook = true
  return e
})

const slugState = ref<'idle' | 'checking' | 'free' | 'taken' | 'invalid'>('idle')
let slugTimer: ReturnType<typeof setTimeout> | undefined
watch(() => a.value.slug, (s) => {
  clearTimeout(slugTimer)
  if (!isValidSlug(s)) { slugState.value = s ? 'invalid' : 'idle'; return }
  if (existing.value && s === existing.value.slug) { slugState.value = 'free'; return }
  slugState.value = 'checking'
  slugTimer = setTimeout(async () => {
    try { slugState.value = (await slugAvailable(s)) ? 'free' : 'taken' } catch { slugState.value = 'idle' }
  }, 350)
})
function onSlugInput(e: Event) {
  const el = e.target as HTMLInputElement
  a.value.slug = cleanSlugInput(el.value)
  el.value = a.value.slug
}

const valid = computed(() => {
  switch (step.value) {
    case 'name': return a.value.name.trim().length >= 2
    case 'contact': return !Object.keys(linkErrors.value).length
    case 'slug': return slugState.value === 'free'
    case 'publish': return false
    default: return !uploading.value
  }
})

// ---- services

const hasKind = (k: ServiceKind) => a.value.services.some((s) => s.kind === k || s.title === t(`builder.services.${k}`))
function toggleKind(k: ServiceKind) {
  const i = a.value.services.findIndex((s) => s.kind === k || s.title === t(`builder.services.${k}`))
  if (i >= 0) a.value.services.splice(i, 1)
  else if (a.value.services.length < 8) a.value.services.push(serviceFor(k))
}
function addService() { if (a.value.services.length < 8) a.value.services.push({ title: '', price: null, note: null }) }

// ---- about

function toggleLang(l: string) {
  const i = a.value.languages.indexOf(l)
  if (i >= 0) a.value.languages.splice(i, 1)
  else a.value.languages.push(l)
}

// ---- photos

const cropFile = ref<Blob | null>(null)
const uploading = ref<null | 'photo' | 'cover'>(null)
const photoInput = ref<HTMLInputElement | null>(null)
const coverInput = ref<HTMLInputElement | null>(null)
function pickPhoto(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (f) cropFile.value = f
}
async function onCropped(blob: Blob) {
  cropFile.value = null
  await upload('photo', blob)
}
/** A cover photo: scaled to at most 1600px wide in the browser, then uploaded as JPEG. */
async function pickCover(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!f) return
  try {
    const bmp = await createImageBitmap(f)
    const k = Math.min(1, 1600 / bmp.width)
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k)
    c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.85))
    await upload('cover', blob)
  } catch (err) {
    toast.error(humanError(err))
  }
}
async function upload(kind: 'photo' | 'cover', blob: Blob) {
  if (!uid.value) return
  uploading.value = kind
  try {
    const path = await uploadPageImage(uid.value, kind, blob)
    if (kind === 'photo') a.value.photo = path
    else a.value.cover = path
  } catch (err) {
    toast.error(humanError(err))
  } finally {
    uploading.value = null
  }
}
const photoUrl = computed(() => pageImageUrl(a.value.photo))
const coverUrl = computed(() => pageImageUrl(a.value.cover))

// ---- save

const url = computed(() => pageUrl(a.value.slug || existing.value?.slug || 'you'))
async function finish(enabled: boolean) {
  if (!uid.value || saving.value) return
  saving.value = true
  const v = a.value
  try {
    if (v.name.trim() !== (auth.profile?.full_name ?? '')) await updateProfile(uid.value, { full_name: v.name.trim() })
    if (v.business.trim() !== (me.value?.business_name ?? '')) await updateInstructorRules(uid.value, { business_name: v.business.trim() || null })
    existing.value = await savePage(uid.value, {
      slug: v.slug, enabled, headline: v.headline.trim() || null, area: v.area.trim() || null, about: v.about.trim() || null,
      show_price: v.showPrices, template: v.template, photo_path: v.photo, cover_path: v.cover,
      show_phone: v.showPhone && !!phone.value, whatsapp: v.whatsapp && !!phone.value,
      email: v.email.trim() || null, website: v.website.trim() || null,
      instagram: v.instagram.trim() ? handle(v.instagram, 'instagram\\.com') : null, facebook: v.facebook.trim() || null,
      tiktok: v.tiktok.trim() ? handle(v.tiktok, 'tiktok\\.com') : null,
      languages: v.languages, years_experience: v.years || null,
      services: v.services.filter((s) => s.title.trim()).map((s) => ({ title: s.title.trim().slice(0, 60), price: s.price && s.price > 0 ? Number(s.price) : null, note: s.note?.trim() || null })),
    })
    await auth.loadContext()
    done.value = enabled ? 'live' : 'draft'
    void scrollDown()
  } catch (e) {
    const c = errorCode(e)
    if (c === 'slug_taken' || c === 'slug_invalid') {
      slugState.value = c === 'slug_taken' ? 'taken' : 'invalid'
      goTo(STEPS.indexOf('slug'))
    } else {
      toast.error(humanError(e))
    }
  } finally {
    saving.value = false
  }
}

const copied = ref(false)
async function copy() {
  try { await navigator.clipboard.writeText(url.value); copied.value = true; setTimeout(() => (copied.value = false), 1800) } catch { /* no clipboard */ }
}
const waShare = computed(() => `https://wa.me/?text=${encodeURIComponent(t('biz.shareText', { name: a.value.name, url: url.value }))}`)
</script>

<template>
  <main class="screen screen--bare builder" :class="`tpl-${a.template}`">
    <TopBar :title="t('builder.title')" :subtitle="t('builder.subtitle')" back="/i/settings" />

    <p v-if="auth.acting" class="card p-5 text-sm font-semibold text-ink-2" data-testid="builder-acting">{{ t('builder.employee') }}</p>

    <div v-else-if="loading" class="grid place-items-center py-20"><Spinner /></div>

    <template v-else>
      <!-- the live card -->
      <div class="live" data-testid="builder-card">
        <BusinessCard
          :name="a.name" :business-name="a.business || null" :tagline="a.headline || null" :photo-url="photoUrl" :categories="classes"
          :phone="a.showPhone ? phone : null" :url="url" :template="a.template" compact
        />
      </div>

      <ol ref="chat" class="chat" aria-live="polite" data-testid="builder-chat">
        <template v-for="(s, i) in STEPS.slice(0, at + 1)" :key="s">
          <!-- Winker asks -->
          <li v-if="!(i === at && typing)" class="msg bot" :data-current="i === at ? '' : undefined" :data-step="s">
            <span class="avatar" aria-hidden="true"><AppLogo :size="22" /></span>
            <p class="bubble">{{ question(s) }}</p>
          </li>
          <li v-else class="msg bot" data-current>
            <span class="avatar" aria-hidden="true"><AppLogo :size="22" /></span>
            <p class="bubble dots" :aria-label="t('builder.typing')"><span /><span /><span /></p>
          </li>

          <!-- my answer: tap to change it -->
          <li v-if="i < at" class="msg me">
            <button type="button" class="bubble mine" :data-testid="`builder-answer-${s}`" :aria-label="`${t('builder.edit')}: ${answer(s)}`" @click="goTo(i)">
              <span v-if="s === 'photo' && (photoUrl || coverUrl)" class="flex items-center gap-2">
                <img v-if="photoUrl" :src="photoUrl" alt="" class="h-9 w-9 rounded-lg object-cover" />
                <img v-if="coverUrl" :src="coverUrl" alt="" class="h-9 w-14 rounded-lg object-cover" />
              </span>
              <span v-else>{{ answer(s) }}</span>
            </button>
          </li>
        </template>

        <!-- the answer box for the current step -->
        <li v-if="!typing && !done" class="composer pop" :data-testid="`builder-step-${step}`">
          <template v-if="step === 'intro'">
            <button type="button" class="btn btn-accent btn-lg btn-block" data-testid="builder-next" @click="next"><Sparkles :size="18" aria-hidden="true" />{{ t('builder.yes') }}</button>
          </template>

          <template v-else-if="step === 'name'">
            <div class="grid gap-3">
              <div class="field"><label class="field-label" for="b-name">{{ t('builder.a.name') }}</label><input id="b-name" v-model="a.name" class="input" maxlength="80" autocomplete="name" data-testid="builder-name" /></div>
              <div class="field">
                <label class="field-label" for="b-biz">{{ t('builder.a.business') }}</label>
                <input id="b-biz" v-model="a.business" class="input" maxlength="80" aria-describedby="b-biz-hint" data-testid="builder-business" />
                <p id="b-biz-hint" class="field-hint">{{ t('builder.a.businessHint') }}</p>
              </div>
            </div>
          </template>

          <template v-else-if="step === 'area'">
            <input v-model="a.area" class="input" maxlength="120" :placeholder="t('builder.a.area')" :aria-label="t('publicPage.page.area')" data-testid="builder-area" @keydown.enter="next" />
          </template>

          <template v-else-if="step === 'headline'">
            <div class="flex flex-wrap gap-2">
              <button v-for="h in headlineIdeas" :key="h" type="button" class="chip idea" :aria-pressed="a.headline === h" @click="a.headline = h">{{ h }}</button>
            </div>
            <input v-model="a.headline" class="input mt-3" maxlength="120" :placeholder="t('builder.a.headlineInput')" :aria-label="t('builder.a.headlineInput')" data-testid="builder-headline" />
          </template>

          <template v-else-if="step === 'services'">
            <div class="flex flex-wrap gap-2">
              <button v-for="k in SERVICE_KINDS" :key="k" type="button" class="chip" :aria-pressed="hasKind(k)" :data-testid="`builder-svc-${k}`" @click="toggleKind(k)">
                <Check v-if="hasKind(k)" :size="14" aria-hidden="true" />{{ t(`builder.services.${k}`) }}
              </button>
            </div>
            <ul class="mt-3 grid gap-2">
              <li v-for="(s, i) in a.services" :key="i" class="svc-row">
                <input v-model="s.title" class="input" maxlength="60" :aria-label="t('builder.a.serviceName')" :placeholder="t('builder.a.serviceName')" />
                <input v-model.number="s.price" class="input num w-24" type="number" inputmode="decimal" min="0" dir="ltr" :aria-label="t('builder.a.price')" placeholder="₪" />
                <button type="button" class="icon-btn" :aria-label="t('builder.a.remove')" @click="a.services.splice(i, 1)"><X :size="16" /></button>
              </li>
            </ul>
            <button v-if="a.services.length < 8" type="button" class="btn btn-ghost mt-1 px-2" @click="addService"><Plus :size="16" aria-hidden="true" />{{ t('builder.a.addService') }}</button>
            <label class="toggle mt-2"><input v-model="a.showPrices" type="checkbox" data-testid="builder-show-prices" /><span>{{ t('builder.a.showPrices') }}</span></label>
          </template>

          <template v-else-if="step === 'about'">
            <div class="flex flex-wrap gap-2" role="group" :aria-label="t('biz.languages')">
              <button v-for="l in LANGS" :key="l" type="button" class="chip" :aria-pressed="a.languages.includes(l)" :data-testid="`builder-lang-${l}`" @click="toggleLang(l)">{{ t(`biz.langs.${l}`) }}</button>
            </div>
            <div class="mt-3 flex items-center gap-3">
              <label class="field-label shrink-0" for="b-years">{{ t('builder.a.years') }}</label>
              <input id="b-years" v-model.number="a.years" class="input num w-24" type="number" min="0" max="60" inputmode="numeric" dir="ltr" data-testid="builder-years" />
            </div>
            <label class="field-label mt-3 block" for="b-about">{{ t('builder.a.aboutInput') }}</label>
            <textarea id="b-about" v-model="a.about" class="input mt-1 py-3" rows="3" maxlength="1000" :placeholder="t('builder.a.aboutPlaceholder')" data-testid="builder-about" />
          </template>

          <template v-else-if="step === 'photo'">
            <div class="grid grid-cols-[auto_1fr] gap-3">
              <button type="button" class="shot portrait" :aria-label="t('builder.a.photo')" data-testid="builder-photo" @click="photoInput?.click()">
                <img v-if="photoUrl" :src="photoUrl" alt="" />
                <Spinner v-else-if="uploading === 'photo'" />
                <span v-else class="grid justify-items-center gap-1 text-xs font-bold"><ImagePlus :size="22" aria-hidden="true" />{{ t('builder.a.photo') }}</span>
              </button>
              <button type="button" class="shot wide" :aria-label="t('builder.a.cover')" data-testid="builder-cover" @click="coverInput?.click()">
                <img v-if="coverUrl" :src="coverUrl" alt="" />
                <Spinner v-else-if="uploading === 'cover'" />
                <span v-else class="grid justify-items-center gap-1 text-xs font-bold"><ImagePlus :size="22" aria-hidden="true" />{{ t('builder.a.cover') }}</span>
              </button>
            </div>
            <div v-if="a.photo || a.cover" class="mt-2 flex gap-2 text-sm">
              <button v-if="a.photo" type="button" class="btn btn-ghost h-9 px-2" @click="a.photo = null"><Trash2 :size="15" aria-hidden="true" />{{ t('builder.a.photo') }}</button>
              <button v-if="a.cover" type="button" class="btn btn-ghost h-9 px-2" @click="a.cover = null"><Trash2 :size="15" aria-hidden="true" />{{ t('builder.a.cover') }}</button>
            </div>
            <input ref="photoInput" type="file" accept="image/*" class="sr-only" tabindex="-1" @change="pickPhoto" />
            <input ref="coverInput" type="file" accept="image/*" class="sr-only" tabindex="-1" @change="pickCover" />
          </template>

          <template v-else-if="step === 'contact'">
            <label class="toggle" :class="{ 'opacity-50': !phone }">
              <input v-model="a.showPhone" type="checkbox" :disabled="!phone" data-testid="builder-show-phone" />
              <span><b>{{ t('builder.a.showPhone') }}</b><small>{{ t('builder.a.showPhoneHint') }}</small></span>
            </label>
            <label class="toggle mt-2" :class="{ 'opacity-50': !phone }">
              <input v-model="a.whatsapp" type="checkbox" :disabled="!phone" data-testid="builder-whatsapp" />
              <span><b>{{ t('builder.a.whatsapp') }}</b><small>{{ t('builder.a.whatsappHint') }}</small></span>
            </label>
            <details class="mt-3" :open="contactBits.length > 2 || !!Object.keys(linkErrors).length">
              <summary class="cursor-pointer text-sm font-bold text-ink-2">{{ t('builder.a.moreLinks') }}</summary>
              <div class="mt-2 grid gap-2">
                <input v-model="a.instagram" class="input input-ltr" dir="ltr" :aria-invalid="!!linkErrors.instagram" :placeholder="t('builder.a.instagram')" :aria-label="t('builder.a.instagram')" data-testid="builder-instagram" />
                <input v-model="a.facebook" class="input input-ltr" dir="ltr" :aria-invalid="!!linkErrors.facebook" placeholder="https://facebook.com/…" :aria-label="t('builder.a.facebook')" />
                <input v-model="a.tiktok" class="input input-ltr" dir="ltr" :aria-invalid="!!linkErrors.tiktok" :placeholder="t('builder.a.tiktok')" :aria-label="t('builder.a.tiktok')" />
                <input v-model="a.website" class="input input-ltr" dir="ltr" type="url" :aria-invalid="!!linkErrors.website" :placeholder="t('builder.a.website')" :aria-label="t('builder.a.website')" />
                <input v-model="a.email" class="input input-ltr" dir="ltr" type="email" :aria-invalid="!!linkErrors.email" :placeholder="t('builder.a.email')" :aria-label="t('builder.a.email')" />
              </div>
            </details>
          </template>

          <template v-else-if="step === 'template'">
            <div class="grid grid-cols-2 gap-2.5" role="radiogroup" :aria-label="t('builder.q.template')">
              <button
                v-for="tp in PAGE_TEMPLATES" :key="tp" type="button" role="radio" class="tpl" :class="`tpl-${tp}`" :aria-checked="a.template === tp"
                :data-testid="`builder-tpl-${tp}`" @click="a.template = tp"
              >
                <span class="tpl-swatch" aria-hidden="true"><span class="tpl-dot" /><span class="tpl-bar" /><span class="tpl-bar short" /></span>
                <span class="block text-start"><b class="block">{{ t(`builder.templates.${tp}`) }}</b><small class="text-muted">{{ t(`builder.templates.${tp}Hint`) }}</small></span>
              </button>
            </div>
          </template>

          <template v-else-if="step === 'slug'">
            <div class="slug" dir="ltr">
              <span class="text-muted">{{ url.replace(/^https?:\/\//, '').replace(/[^/]*$/, '') }}</span>
              <input :value="a.slug" class="slug-input" maxlength="40" autocapitalize="off" autocomplete="off" spellcheck="false" :aria-label="t('builder.q.slug')" data-testid="builder-slug" @input="onSlugInput" />
            </div>
            <p class="mt-2 text-sm font-semibold" :class="slugState === 'free' ? 'text-brand' : slugState === 'checking' || slugState === 'idle' ? 'text-muted' : 'text-danger'" data-testid="builder-slug-state">
              <template v-if="slugState === 'free'">✓ {{ t('builder.a.slugFree') }}</template>
              <template v-else-if="slugState === 'checking'">{{ t('builder.a.slugChecking') }}</template>
              <template v-else-if="slugState === 'invalid'">{{ t('builder.a.slugInvalid') }}</template>
              <template v-else-if="slugState === 'taken'">
                {{ t('builder.a.slugTaken', { slug: nextSlug(a.slug) }) }}
                <button type="button" class="underline" @click="a.slug = nextSlug(a.slug)">{{ nextSlug(a.slug) }}</button>
              </template>
            </p>
          </template>

          <template v-else-if="step === 'publish'">
            <button type="button" class="btn btn-accent btn-lg btn-block" :disabled="saving" data-testid="builder-publish" @click="finish(true)">
              <Spinner v-if="saving" /><template v-else><Sparkles :size="18" aria-hidden="true" />{{ t('builder.a.publish') }}</template>
            </button>
            <button type="button" class="btn btn-secondary btn-block mt-2" :disabled="saving" data-testid="builder-draft" @click="finish(false)">{{ t('builder.a.draft') }}</button>
          </template>

          <div v-if="!['intro', 'publish'].includes(step)" class="mt-4 flex items-center justify-end gap-2">
            <button v-if="['area', 'headline', 'about', 'photo'].includes(step)" type="button" class="btn btn-ghost" @click="next">{{ t('builder.skip') }}</button>
            <button type="button" class="btn btn-primary min-w-28" :disabled="!valid" data-testid="builder-next" @click="next">{{ t('builder.continue') }}</button>
          </div>
        </li>

        <!-- done -->
        <li v-if="done" class="msg bot" data-current data-testid="builder-done">
          <span class="avatar" aria-hidden="true"><AppLogo :size="22" /></span>
          <div class="bubble done-bubble">
            <p class="text-lg font-bold">{{ done === 'live' ? t('builder.done.title') : t('builder.done.draftTitle') }}</p>
            <p class="mt-1 text-sm">{{ done === 'live' ? t('builder.done.body') : t('builder.done.draftBody') }}</p>
            <div class="mt-3 grid gap-2">
              <RouterLink :to="`/${a.slug}`" class="btn btn-accent" data-testid="builder-open"><ExternalLink :size="17" aria-hidden="true" />{{ t('builder.done.open') }}</RouterLink>
              <template v-if="done === 'live'">
                <a :href="waShare" target="_blank" rel="noopener" class="btn btn-secondary"><MessageCircle :size="17" aria-hidden="true" />{{ t('builder.done.share') }}</a>
                <button type="button" class="btn btn-secondary" @click="copy"><component :is="copied ? Check : Copy" :size="17" aria-hidden="true" />{{ copied ? t('biz.copied') : t('builder.done.copy') }}</button>
                <RouterLink :to="{ path: '/i/settings', hash: '#public-page' }" class="btn btn-ghost"><QrCode :size="17" aria-hidden="true" />{{ t('builder.done.qr') }}</RouterLink>
              </template>
            </div>
          </div>
        </li>
      </ol>
    </template>

    <PhotoCropSheet :file="cropFile" @done="onCropped" @cancel="cropFile = null" />
  </main>
</template>

<style scoped>
.live { position: sticky; top: 0; z-index: 5; margin-inline: -0.25rem; padding: 0.25rem 0.25rem 0.75rem; background: linear-gradient(var(--color-paper) 92%, transparent); }
.live :deep(.biz-card-wrap) { max-width: 15.5rem; margin-inline: auto; }

.chat { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.6rem; margin: 0.5rem 0 0; padding: 0 0 40vh; list-style: none; }
.msg { display: flex; align-items: flex-end; gap: 0.5rem; scroll-margin-top: 14rem; animation: rise 320ms var(--ease-out-soft) both; }
.msg.me { justify-content: flex-end; }
.avatar { display: grid; place-items: center; flex-shrink: 0; width: 2.1rem; height: 2.1rem; border-radius: 0.75rem; background: var(--color-asphalt); }
.bubble { max-width: 85%; padding: 0.7rem 0.95rem; border-radius: 1.15rem; border-end-start-radius: 0.35rem; background: var(--color-surface); box-shadow: 0 0 0 1px var(--color-line), 0 2px 6px -4px rgb(11 13 18 / 0.2); line-height: 1.45; text-wrap: pretty; }
.bubble.mine {
  border-radius: 1.15rem; border-end-end-radius: 0.35rem; background: var(--color-ink); color: #fff; font-weight: 600; text-align: start;
  transition: transform var(--dur-fast), box-shadow var(--dur-fast);
}
.bubble.mine:hover { transform: translateY(-1px); box-shadow: 0 0 0 3px rgb(11 13 18 / 0.12); }
.done-bubble { max-width: 100%; flex: 1; }

.dots { display: inline-flex; gap: 0.3rem; padding-block: 0.95rem; }
.dots span { width: 0.45rem; height: 0.45rem; border-radius: 50%; background: var(--color-muted); animation: dot 900ms ease-in-out infinite; }
.dots span:nth-child(2) { animation-delay: 150ms; }
.dots span:nth-child(3) { animation-delay: 300ms; }
@keyframes dot { 0%, 100% { opacity: 0.3; transform: translateY(0); } 50% { opacity: 1; transform: translateY(-3px); } }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }

.composer { min-width: 0; margin-inline-start: 2.6rem; padding: 1rem; border-radius: 1.25rem; background: var(--color-surface); box-shadow: 0 0 0 1px var(--color-line), 0 18px 40px -28px rgb(11 13 18 / 0.45); }
.idea { height: auto; min-height: 2.25rem; padding-block: 0.4rem; white-space: normal; text-align: start; }

.svc-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.4rem; align-items: center; }
.icon-btn { display: grid; place-items: center; width: 2.5rem; height: 2.75rem; border-radius: 0.75rem; color: var(--color-muted); }
.icon-btn:hover { background: var(--color-paper-2); color: var(--color-danger); }

.toggle { display: flex; align-items: center; gap: 0.75rem; min-height: 2.75rem; cursor: pointer; }
.toggle input { width: 1.25rem; height: 1.25rem; accent-color: var(--color-brand); flex-shrink: 0; }
.toggle span { display: grid; }
.toggle small { color: var(--color-muted); font-size: 0.8rem; }

.shot { position: relative; display: grid; place-items: center; overflow: hidden; height: 6.5rem; border-radius: 1rem; color: var(--color-ink-2); background: var(--color-paper-2); box-shadow: inset 0 0 0 2px var(--color-line); border: 2px dashed transparent; transition: background-color var(--dur-fast); }
.shot:hover { background: var(--color-line); }
.shot.portrait { width: 6.5rem; }
.shot img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }

.tpl { display: grid; gap: 0.5rem; padding: 0.5rem; border-radius: 1rem; background: var(--color-paper); box-shadow: inset 0 0 0 1px var(--color-line); transition: box-shadow var(--dur-fast), transform var(--dur-fast); }
.tpl:hover { transform: translateY(-2px); }
.tpl[aria-checked='true'] { box-shadow: inset 0 0 0 2px var(--color-ink), 0 10px 22px -14px rgb(11 13 18 / 0.5); }
.tpl-swatch { position: relative; display: grid; align-content: end; gap: 0.25rem; height: 4.25rem; padding: 0.6rem; border-radius: 0.7rem; background: var(--h-bg); box-shadow: inset 0 0 0 1px var(--h-line); }
.tpl-dot { position: absolute; top: 0.55rem; inset-inline-start: 0.6rem; width: 1.3rem; height: 1.3rem; border-radius: 0.4rem; background: var(--accent); }
.tpl-bar { height: 0.35rem; width: 70%; border-radius: 999px; background: var(--h-ink); opacity: 0.85; }
.tpl-bar.short { width: 40%; opacity: 0.45; }

.slug { display: flex; align-items: center; min-height: 3rem; padding-inline: 0.85rem; border-radius: 0.875rem; background: var(--color-paper); box-shadow: inset 0 0 0 1px var(--color-line-2); font-weight: 600; }
.slug:focus-within { box-shadow: inset 0 0 0 2px var(--color-ink); }
.slug-input { flex: 1; min-width: 0; border: 0; background: transparent; font: inherit; color: var(--color-ink); outline: none; }

.btn-accent { background: var(--accent); color: var(--accent-ink); box-shadow: 0 10px 24px -10px var(--accent-glow); }
.btn-accent:hover { filter: brightness(1.04); transform: translateY(-1px); }

@media (prefers-reduced-motion: reduce) {
  .msg, .dots span { animation: none; }
  .bubble.mine, .tpl, .shot { transition: none; }
}
</style>
