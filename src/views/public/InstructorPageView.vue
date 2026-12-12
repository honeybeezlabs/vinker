<script setup lang="ts">
// The instructor's business page and digital business card, vinker.honeybeez.io/<slug> (the old
// /t/<slug> redirects here). Signed-out friendly: anyone with the link sees who teaches, which licence
// classes, services and prices (when shown), how to reach them, and a join form whose request lands in
// the instructor's roster. One of four looks (instructor_pages.template). The instructor's own page,
// while still a draft, opens here as a preview with a banner. Language follows the device
// (hege:locale), `?lang=ar|ru|he` overrides it, and a small switch changes it on the spot.
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, BadgeCheck, Check, Globe, Mail, MapPin, MessageCircle, Pencil, Phone, Send, Share2, UserPlus } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, locale, setLocale, t, type Locale } from '@/i18n'
import { CATEGORY_KEYS, CATEGORY_NAMES, LICENCE_CATEGORIES, formatMoney } from '@/lib/domain'
import { formatIsraeliPhone, normalizeIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { errorCode, humanError } from '@/lib/errors'
import { myPageBySlug, myPageClasses, pageUrl, previewFromRow, publicPage, requestToJoin, vcard, type PublicPage } from '@/lib/publicPage'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'
import Spinner from '@/components/ui/Spinner.vue'
import BusinessCard from '@/components/biz/BusinessCard.vue'
import BrandIcon from '@/components/biz/BrandIcon.vue'

const route = useRoute()
const auth = useAuthStore()
const slug = computed(() => String(route.params.slug ?? '').toLowerCase())

type State = 'loading' | 'ready' | 'unavailable' | 'error'
const state = ref<State>('loading')
const page = ref<PublicPage | null>(null)
const draft = ref(false) // my own page, not published yet: a preview only I see

// ?lang= picks the language for a shared link ("send my page in Arabic").
const qLang = String(route.query.lang ?? '')
if ((LOCALES as readonly string[]).includes(qLang)) setLocale(qLang as Locale)

async function load() {
  state.value = 'loading'
  draft.value = false
  try {
    const p = await publicPage(slug.value)
    if (p) { page.value = p; resetForm(p); state.value = 'ready'; return }
    // Nothing public. If it is my own page, it is a draft: show it to me, marked as such.
    if (auth.role === 'instructor' && auth.userId && auth.profile) {
      const mine = await myPageBySlug(auth.userId, slug.value).catch(() => null)
      if (mine && !mine.enabled) {
        const cls = await myPageClasses(auth.userId).catch(() => [])
        const me = auth.instructor
        page.value = previewFromRow(mine, {
          name: auth.profile.full_name ?? '', phone: auth.profile.phone ?? null, business_name: me?.business_name ?? null,
          lesson_price: me?.lesson_price != null ? Number(me.lesson_price) : null, lesson_minutes: me?.lesson_minutes ?? null,
        }, cls)
        resetForm(page.value)
        draft.value = true
        state.value = 'ready'
        return
      }
    }
    state.value = 'unavailable'
  } catch {
    state.value = 'error'
  }
}
watch(slug, load, { immediate: true })

// ---- what the page shows

const ORDER = CATEGORY_KEYS as readonly string[]
const classes = computed(() => [...(page.value?.categories ?? [])].filter((c) => ORDER.includes(c)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)))
const code = (c: string) => (c === 'CE' ? 'C+E' : c)
const initials = computed(() => (page.value?.name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? '').join(''))
const firstName = computed(() => (page.value?.name ?? '').trim().split(/\s+/)[0] ?? '')
const price = computed(() => (page.value?.price != null && page.value.price > 0 ? formatMoney(page.value.price) : null))
const minutes = computed(() => page.value?.lesson_minutes ?? null)
const years = computed(() => (page.value?.years_experience ? page.value.years_experience : null))
const eyebrow = computed(() => page.value?.business_name?.trim() || t('publicPage.page.role'))
const tpl = computed(() => page.value?.template ?? 'night')
const url = computed(() => pageUrl(page.value?.slug ?? slug.value))
const langNames = computed(() => (page.value?.languages ?? []).map((l) => t(`biz.langs.${l}`)).filter((n) => !n.startsWith('biz.')))
const services = computed(() => (page.value?.services ?? []).filter((s) => s.title?.trim()))
const links = computed(() => {
  const p = page.value
  if (!p) return []
  const out: { key: string; href: string; icon: unknown; brand?: 'instagram' | 'facebook' | 'tiktok'; label: string }[] = []
  if (p.website) out.push({ key: 'website', href: p.website, icon: Globe, label: t('biz.website') })
  if (p.instagram) out.push({ key: 'instagram', href: `https://instagram.com/${p.instagram}`, icon: null, brand: 'instagram', label: t('biz.instagram') })
  if (p.facebook) out.push({ key: 'facebook', href: p.facebook, icon: null, brand: 'facebook', label: t('biz.facebook') })
  if (p.tiktok) out.push({ key: 'tiktok', href: `https://www.tiktok.com/@${p.tiktok}`, icon: null, brand: 'tiktok', label: t('biz.tiktok') })
  if (p.email) out.push({ key: 'email', href: `mailto:${p.email}`, icon: Mail, label: t('biz.email') })
  return out
})

// ---- quick actions: call, WhatsApp, save the contact, share

const waHref = computed(() => (page.value?.phone ? whatsappHref(page.value.phone, t('biz.waText', { name: firstName.value })) : ''))
const copied = ref(false)
function saveContact() {
  const p = page.value
  if (!p) return
  const blob = new Blob([vcard(p, url.value, t('biz.vcardNote', { url: url.value }))], { type: 'text/vcard;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${p.slug}.vcf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
async function share() {
  const p = page.value
  if (!p) return
  const data = { title: t('biz.shareTitle', { name: p.name }), text: t('biz.shareText', { name: p.name, url: url.value }), url: url.value }
  try {
    if ('share' in navigator) { await navigator.share(data); return }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return
  }
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch { /* nothing to do: no share, no clipboard */ }
}

// ---- <title> and the link preview tags, per instructor and language

const META = [['property', 'og:title'], ['property', 'og:description'], ['name', 'twitter:title']] as const
const created: HTMLMetaElement[] = []
function meta(attr: string, key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); created.push(el) }
  el.setAttribute('content', content)
}
watchEffect(() => {
  const p = page.value
  if (state.value !== 'ready' || !p) return
  const title = p.area ? t('publicPage.page.metaTitleArea', { name: p.name, area: p.area }) : t('publicPage.page.metaTitle', { name: p.name })
  const description = p.headline || t('publicPage.page.metaDescription', { name: p.name })
  document.title = title
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  for (const [attr, key] of META) meta(attr, key, key.endsWith('description') ? description : title)
  if (p.photo_url) meta('property', 'og:image', p.photo_url)
})
onUnmounted(() => {
  document.title = t('ui.meta.title')
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('ui.meta.description'))
  created.forEach((el) => el.remove())
})

// ---- the join form

const name = ref('')
const phone = ref('')
const category = ref('B')
const message = ref('')
const website = ref('') // honeypot: people never see it, form-filling bots do
const touched = ref(false)
const sending = ref(false)
const sent = ref(false)
const sentPhone = ref('')
const formError = ref('')
const sentHeading = ref<HTMLElement | null>(null)

const pickable = computed(() => (classes.value.length ? classes.value : [...ORDER]))
function resetForm(p: PublicPage) {
  const first = [...p.categories].filter((c) => ORDER.includes(c)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]
  category.value = first ?? 'B'
  sent.value = false
  formError.value = ''
}

const nameError = computed(() => (touched.value && name.value.trim().length < 2 ? t('publicPage.page.form.nameError') : null))
const phoneError = computed(() => (touched.value && !normalizeIsraeliPhone(phone.value) ? t('publicPage.page.form.phoneError') : null))

async function submit() {
  touched.value = true
  formError.value = ''
  if (nameError.value || phoneError.value) {
    await nextTick()
    document.querySelector<HTMLInputElement>('#join [aria-invalid="true"]')?.focus()
    return
  }
  if (draft.value) { formError.value = t('publicPage.page.form.closed'); return }
  const e164 = normalizeIsraeliPhone(phone.value)!
  sending.value = true
  try {
    // A filled honeypot gets the same "sent" screen, and nothing is stored.
    if (!website.value) {
      await requestToJoin({ slug: slug.value, name: name.value.trim(), phone: e164, category: category.value, message: message.value.trim() || null })
    }
    sentPhone.value = e164
    sent.value = true
    await nextTick()
    sentHeading.value?.focus()
  } catch (e) {
    const c = errorCode(e)
    formError.value = c === 'rate_limited' ? t('publicPage.page.form.rateLimited')
      : c === 'not_found' ? t('publicPage.page.form.closed')
      : c === 'invalid_category' ? humanError(e)
      : humanError(e, t('publicPage.page.form.failed'))
  } finally {
    sending.value = false
  }
}

const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function toForm() {
  const form = document.getElementById('join')
  form?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  form?.querySelector<HTMLInputElement>('input:not([tabindex="-1"])')?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="min-h-dvh bg-paper" :class="`tpl-${tpl}`" :data-template="tpl">
    <!-- my draft: only I see it -->
    <div v-if="draft" class="draft-bar" role="status" data-testid="page-draft">
      <span class="clamp-2">{{ t('biz.draft') }}</span>
      <RouterLink to="/i/page" class="btn btn-plate h-9 shrink-0 px-3 text-sm"><Pencil :size="15" aria-hidden="true" />{{ t('biz.edit') }}</RouterLink>
    </div>

    <header class="hero relative overflow-hidden" :class="state === 'ready' ? 'pb-14' : 'pb-10'">
      <div v-if="state === 'ready' && page?.cover_url" class="cover" aria-hidden="true">
        <img :src="page.cover_url" alt="" />
      </div>
      <div class="relative mx-auto max-w-lg px-6" style="padding-top: max(1rem, env(safe-area-inset-top))">
        <div class="flex min-h-11 items-center justify-between gap-3">
          <span class="flex items-center gap-2">
            <AppLogo :size="30" :draw="state === 'ready'" class="logo" />
            <span class="text-[0.9375rem] font-bold tracking-tight" style="color: var(--h-ink)">{{ t('common.appName') }}</span>
          </span>
          <div class="langs" role="group" :aria-label="t('publicPage.page.language')">
            <button
              v-for="l in LOCALES" :key="l" type="button" class="lang" :lang="l" :dir="l === 'ru' ? 'ltr' : 'rtl'"
              :aria-pressed="locale === l" :data-testid="`page-locale-${l}`" @click="setLocale(l)"
            >
              {{ LOCALE_NAMES[l] }}
            </button>
          </div>
        </div>

        <!-- loading: the shape of the hero, so nothing jumps -->
        <div v-if="state === 'loading'" class="pt-9" aria-busy="true" :aria-label="t('common.status.loading')">
          <div class="flex items-end gap-4">
            <div class="dim h-[5.5rem] w-[5.5rem] rounded-[1.3rem]" />
            <div class="grid flex-1 gap-2"><div class="dim h-3 w-24 rounded-full" /><div class="dim h-8 w-48 rounded-xl" /></div>
          </div>
          <div class="dim mt-6 h-4 w-11/12 rounded-full" />
          <div class="mt-7 grid grid-cols-4 gap-2"><div v-for="i in 4" :key="i" class="dim h-16 rounded-2xl" /></div>
        </div>

        <!-- the instructor -->
        <template v-else-if="state === 'ready' && page">
          <div class="mt-8 flex items-end gap-4">
            <span class="plate" :class="{ photo: !!page.photo_url }" aria-hidden="true">
              <img v-if="page.photo_url" :src="page.photo_url" alt="" data-testid="page-photo" />
              <span v-else>{{ initials }}</span>
            </span>
            <div class="fade-up min-w-0 flex-1">
              <p class="clamp-2 text-[0.8125rem] font-semibold" style="color: var(--accent)">{{ eyebrow }}</p>
              <h1 class="display mt-1 text-balance" data-testid="page-name">{{ page.name }}</h1>
            </div>
          </div>
          <p v-if="page.registry" class="chip-h fade-up-2 mt-4" data-testid="page-registry">
            <BadgeCheck :size="16" class="shrink-0" style="color: var(--accent)" aria-hidden="true" />
            {{ page.registry.status === 'verified' ? t('registry.badgeVerified') : t('registry.badgeLinked') }} · {{ page.registry.school }}
          </p>
          <p v-if="page.headline" class="fade-up-2 mt-5 text-pretty text-[1.125rem] leading-snug" style="color: var(--h-ink)" data-testid="page-headline">{{ page.headline }}</p>
          <p v-if="page.area" class="fade-up-2 mt-3 flex items-start gap-1.5 text-sm" style="color: var(--h-muted)">
            <MapPin :size="16" class="mt-0.5 shrink-0" style="color: var(--accent)" aria-hidden="true" />
            <span><span class="sr-only">{{ t('publicPage.page.area') }}: </span>{{ page.area }}</span>
          </p>

          <!-- one tap: call, WhatsApp, save, share -->
          <nav class="actions fade-up-3 mt-6" :aria-label="t('biz.facts')" data-testid="page-actions">
            <a v-if="page.phone && page.show_phone" :href="telHref(page.phone)" class="act" data-testid="page-call"><Phone :size="20" aria-hidden="true" /><span>{{ t('biz.call') }}</span></a>
            <a v-if="page.phone && page.whatsapp" :href="waHref" target="_blank" rel="noopener" class="act" data-testid="page-wa"><MessageCircle :size="20" aria-hidden="true" /><span>{{ t('biz.whatsapp') }}</span></a>
            <button type="button" class="act" data-testid="page-save" @click="saveContact"><UserPlus :size="20" aria-hidden="true" /><span>{{ t('biz.save') }}</span></button>
            <button type="button" class="act" data-testid="page-share" @click="share">
              <component :is="copied ? Check : Share2" :size="20" aria-hidden="true" /><span>{{ copied ? t('biz.copied') : t('biz.share') }}</span>
            </button>
          </nav>

          <section v-if="classes.length" class="mt-7" aria-labelledby="classes-title">
            <h2 id="classes-title" class="mb-2.5 text-xs font-semibold" style="color: var(--h-muted)">{{ t('publicPage.page.classesTitle') }}</h2>
            <ul class="board" data-testid="page-classes">
              <li v-for="(c, i) in classes" :key="c" class="cell" :style="{ '--i': i }">
                <span class="cell-code num" dir="ltr">{{ code(c) }}</span>
                <span class="cell-name clamp-2">{{ CATEGORY_NAMES[c] }}</span>
              </li>
            </ul>
          </section>

          <dl v-if="price || minutes || years" class="facts fade-up-3 mt-6">
            <div v-if="price" class="fact">
              <dt>{{ t('publicPage.page.price') }}</dt>
              <dd class="num" data-testid="page-price"><bdi dir="ltr">{{ price }}</bdi></dd>
            </div>
            <div v-if="minutes" class="fact">
              <dt>{{ t('publicPage.page.length') }}</dt>
              <dd class="num">{{ t('common.minutesShort', { n: minutes }) }}</dd>
            </div>
            <div v-if="years" class="fact">
              <dt>{{ t('biz.years') }}</dt>
              <dd class="num" data-testid="page-years"><bdi dir="ltr">{{ years }}+</bdi></dd>
            </div>
          </dl>

          <a v-if="!sent" href="#join" class="btn btn-accent btn-lg btn-block fade-up-4 mt-7 h-auto whitespace-normal py-3 text-center leading-tight" @click.prevent="toForm">
            {{ t('publicPage.page.cta', { name: firstName }) }}<ArrowDown :size="18" aria-hidden="true" />
          </a>
        </template>

        <!-- nothing to show -->
        <div v-else class="fade-up pt-12">
          <h1 class="h1 text-balance">{{ t(`publicPage.page.${state}.title`) }}</h1>
          <p class="mt-3 text-pretty text-[1.0625rem] leading-relaxed" style="color: var(--h-muted)">{{ t(`publicPage.page.${state}.body`) }}</p>
          <button v-if="state === 'error'" type="button" class="btn btn-accent mt-7" @click="load">{{ t('common.actions.retry') }}</button>
        </div>
      </div>
    </header>

    <main v-if="state === 'ready' && page" class="sheet relative mx-auto max-w-lg px-5 pt-6" style="padding-bottom: calc(2rem + env(safe-area-inset-bottom))">
      <section v-if="services.length" class="card fade-up mb-4 p-5" aria-labelledby="services-title" data-testid="page-services">
        <h2 id="services-title" class="eyebrow mb-3">{{ t('biz.services') }}</h2>
        <ul class="grid gap-0.5">
          <li v-for="(s, i) in services" :key="i" class="svc">
            <span class="min-w-0">
              <span class="block font-semibold">{{ s.title }}</span>
              <span v-if="s.note" class="block text-sm text-muted">{{ s.note }}</span>
            </span>
            <span v-if="s.price" class="svc-price num"><bdi dir="ltr">{{ formatMoney(s.price) }}</bdi></span>
          </li>
        </ul>
      </section>

      <section v-if="page.about || langNames.length" class="card fade-up mb-4 p-5" aria-labelledby="about-title">
        <h2 id="about-title" class="eyebrow mb-2">{{ t('publicPage.page.about') }}</h2>
        <p v-if="page.about" class="whitespace-pre-line text-pretty leading-relaxed text-ink-2" style="overflow-wrap: anywhere">{{ page.about }}</p>
        <div v-if="langNames.length" :class="page.about ? 'mt-4' : ''">
          <p class="mb-1.5 text-xs font-semibold text-muted">{{ t('biz.languages') }}</p>
          <ul class="flex flex-wrap gap-1.5" data-testid="page-languages">
            <li v-for="n in langNames" :key="n" class="tag tag-muted">{{ n }}</li>
          </ul>
        </div>
      </section>

      <!-- the business card: tap to flip to the QR -->
      <section class="fade-up-2 mb-4" aria-labelledby="card-title">
        <div class="mb-2 flex items-baseline justify-between gap-3 px-1">
          <h2 id="card-title" class="eyebrow">{{ t('biz.card') }}</h2>
          <span class="text-xs text-muted">{{ t('biz.cardHint') }}</span>
        </div>
        <BusinessCard
          :name="page.name" :business-name="page.business_name" :tagline="page.headline" :photo-url="page.photo_url" :categories="classes"
          :phone="page.show_phone ? page.phone : null" :url="url" :template="tpl"
        />
      </section>

      <section v-if="links.length" class="card fade-up-2 mb-4 p-5" aria-labelledby="links-title">
        <h2 id="links-title" class="eyebrow mb-3">{{ t('biz.links') }}</h2>
        <ul class="flex flex-wrap gap-2" data-testid="page-links">
          <li v-for="l in links" :key="l.key">
            <a :href="l.href" target="_blank" rel="noopener nofollow" class="link-pill"><BrandIcon v-if="l.brand" :name="l.brand" /><component :is="l.icon" v-else :size="16" aria-hidden="true" />{{ l.label }}</a>
          </li>
        </ul>
      </section>

      <!-- sent -->
      <section v-if="sent" class="cockpit pop p-6 text-center" data-testid="join-sent" aria-live="polite">
        <span class="relative mx-auto grid h-16 w-16 place-items-center rounded-full bg-brand text-white shadow-[0_10px_26px_-10px_rgb(18_161_80/0.8)]"><Check :size="34" :stroke-width="2.6" aria-hidden="true" /></span>
        <h2 ref="sentHeading" tabindex="-1" class="relative mt-4 text-2xl font-bold outline-none">{{ t('publicPage.page.sent.title') }}</h2>
        <p class="relative mt-2 text-pretty text-white/75">{{ t('publicPage.page.sent.body', { name: firstName }) }}</p>
        <p class="relative mt-4 inline-flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm text-white/80">
          {{ t('publicPage.page.sent.phone') }} <bdi dir="ltr" class="num font-bold text-white">{{ formatIsraeliPhone(sentPhone) }}</bdi>
        </p>
      </section>

      <!-- the form -->
      <form v-else id="join" class="card fade-up-2 scroll-mt-4 p-5" novalidate data-testid="join-form" @submit.prevent="submit">
        <h2 class="h2 text-[1.3125rem]">{{ t('publicPage.page.form.title') }}</h2>
        <p class="mt-1 text-sm text-muted">{{ t('publicPage.page.form.subtitle', { name: firstName }) }}</p>

        <div class="mt-5 grid gap-4">
          <div class="field">
            <label for="join-name" class="field-label">{{ t('publicPage.page.form.name') }}</label>
            <input
              id="join-name" v-model="name" class="input" autocomplete="name" maxlength="120" required
              :aria-invalid="!!nameError" :aria-describedby="nameError ? 'join-name-err' : undefined" data-testid="join-name"
            />
            <p v-if="nameError" id="join-name-err" class="field-error">{{ nameError }}</p>
          </div>

          <div class="field">
            <label for="join-phone" class="field-label">{{ t('publicPage.page.form.phone') }}</label>
            <input
              id="join-phone" v-model="phone" class="input input-ltr num" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required
              placeholder="050-1234567" :aria-invalid="!!phoneError" :aria-describedby="phoneError ? 'join-phone-err' : 'join-phone-hint'" data-testid="join-phone"
            />
            <p v-if="phoneError" id="join-phone-err" class="field-error">{{ phoneError }}</p>
            <p v-else id="join-phone-hint" class="field-hint">{{ t('publicPage.page.form.phoneHint') }}</p>
          </div>

          <div class="field">
            <template v-if="pickable.length <= 6">
              <p id="join-class" class="field-label">{{ t('publicPage.page.form.class') }}</p>
              <div class="grid grid-cols-2 gap-2" role="group" aria-labelledby="join-class">
                <button
                  v-for="c in pickable" :key="c" type="button" class="chip pick" :aria-pressed="category === c"
                  :aria-label="LICENCE_CATEGORIES[c]" :data-testid="`join-class-${c}`" @click="category = c"
                >
                  <span class="num text-lg leading-none" dir="ltr">{{ code(c) }}</span>
                  <span class="clamp-2 text-xs font-semibold opacity-75">{{ CATEGORY_NAMES[c] }}</span>
                </button>
              </div>
            </template>
            <template v-else>
              <label for="join-class-select" class="field-label">{{ t('publicPage.page.form.class') }}</label>
              <select id="join-class-select" v-model="category" class="input" data-testid="join-class">
                <option v-for="c in pickable" :key="c" :value="c">{{ LICENCE_CATEGORIES[c] }}</option>
              </select>
            </template>
          </div>

          <div class="field">
            <label for="join-message" class="field-label">{{ t('publicPage.page.form.message') }} <span class="font-normal text-muted">{{ t('publicPage.page.form.optional') }}</span></label>
            <textarea
              id="join-message" v-model="message" class="input py-3" rows="3" maxlength="500"
              :placeholder="t('publicPage.page.form.messagePlaceholder')" data-testid="join-message"
            />
          </div>

          <!-- honeypot -->
          <div class="hp" aria-hidden="true">
            <label for="join-website">{{ t('publicPage.page.form.honeypot') }}</label>
            <input id="join-website" v-model="website" type="text" name="website" tabindex="-1" autocomplete="off" />
          </div>
        </div>

        <p v-if="formError" class="mt-4 rounded-xl bg-danger-100 px-4 py-3 text-sm font-semibold text-danger" role="alert" data-testid="join-error">{{ formError }}</p>

        <button type="submit" class="btn btn-plate btn-lg btn-block mt-5" :disabled="sending" data-testid="join-submit">
          <Spinner v-if="sending" />
          <template v-else><Send :size="18" class="dir-icon" aria-hidden="true" />{{ t('publicPage.page.form.submit') }}</template>
        </button>
        <p class="mt-3 text-center text-xs leading-relaxed text-muted">
          {{ t('publicPage.page.form.privacy', { name: firstName }) }}
          <RouterLink to="/privacy" class="font-semibold text-ink-2 underline underline-offset-2">{{ t('publicPage.page.form.privacyLink') }}</RouterLink>
        </p>
      </form>

      <footer class="mt-10 grid justify-items-center gap-3 text-center">
        <div class="lane-paper w-16" aria-hidden="true" />
        <RouterLink to="/auth" class="powered inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs text-muted" data-testid="powered-by">
          <AppLogo :size="20" />
          <span>{{ t('publicPage.page.poweredBy', { app: t('common.appName') }) }}</span>
        </RouterLink>
        <RouterLink to="/auth" class="text-xs font-semibold text-ink-2 underline underline-offset-2">{{ t('publicPage.page.ownPage') }}</RouterLink>
        <RouterLink to="/accessibility" class="text-xs text-muted underline underline-offset-2">{{ t('legal.accessibility.title') }}</RouterLink>
      </footer>
    </main>

    <footer v-else-if="state !== 'loading'" class="mx-auto grid max-w-lg justify-items-center px-6 py-10">
      <RouterLink to="/auth" class="powered inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs text-muted">
        <AppLogo :size="20" />
        <span>{{ t('publicPage.page.poweredBy', { app: t('common.appName') }) }}</span>
      </RouterLink>
    </footer>
  </div>
</template>

<style scoped>
/* The board lights class by class after the portrait lands; then it answers the mark's three blinks. */
.hero {
  --t0: 260ms;
  --step: 120ms;
  --land: 1250ms;
  background: var(--h-bg); color: var(--h-ink);
}
.logo { --blink-delay: var(--land); }

/* A cover photo sits behind the hero and fades into its colour, so text stays readable on any photo. */
.cover { position: absolute; inset: 0 0 auto; height: 15rem; }
.cover img { width: 100%; height: 100%; object-fit: cover; animation: cover-in 900ms var(--ease-out-soft) both; }
.cover::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgb(0 0 0 / 0.15) 0%, transparent 30%), linear-gradient(0deg, var(--cover-fade, #0f1218) 0%, transparent 85%); }
.tpl-night .cover::after, .tpl-road .cover::after { --cover-fade: #13161b; }
.tpl-sunrise .cover::after { --cover-fade: #ff5a72; }
.tpl-paper .cover::after { --cover-fade: #fbfaf6; }
@keyframes cover-in { from { opacity: 0; transform: scale(1.06); } }

.draft-bar {
  position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
  padding: 0.6rem 1rem; padding-top: max(0.6rem, env(safe-area-inset-top));
  background: var(--color-ink); color: #fff; font-size: 0.8125rem; font-weight: 600;
}

.langs { display: inline-flex; gap: 0.125rem; padding: 0.1875rem; border-radius: 999px; background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); }
.lang {
  min-height: 2rem; padding-inline: 0.625rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; color: var(--h-muted);
  transition: background-color var(--dur-fast), color var(--dur-fast);
}
.lang:hover { color: var(--h-ink); }
.lang[aria-pressed='true'] { background: var(--accent); color: var(--accent-ink); }

.dim { background: var(--h-chip); animation: breathe 1.4s ease-in-out infinite alternate; }
@keyframes breathe { to { opacity: 0.6; } }

/* The portrait (or the initials on a learner plate), flipped into place like the opening scene's leaves. */
.plate {
  position: relative; display: grid; place-items: center; flex-shrink: 0; width: 5.5rem; aspect-ratio: 1; overflow: hidden;
  border-radius: 26%; background: var(--accent); color: var(--accent-ink);
  font-size: 2rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1;
  box-shadow: 0 0 0 3px var(--h-line), 0 16px 34px -14px var(--accent-glow);
  transform-origin: 50% 0; animation: flap 420ms var(--ease-out-soft) 120ms both;
}
.plate img { width: 100%; height: 100%; object-fit: cover; }
.plate:not(.photo)::after { content: ''; position: absolute; inset: 7.4%; border-radius: 19%; border: 2px solid currentColor; opacity: 0.85; pointer-events: none; }
@keyframes flap {
  0% { opacity: 0; transform: perspective(420px) rotateX(-96deg); filter: brightness(0.7); }
  100% { opacity: 1; transform: none; filter: none; }
}

.chip-h { display: inline-flex; align-items: center; gap: 0.375rem; padding: 0.375rem 0.75rem; border-radius: 999px; background: var(--h-chip); font-size: 0.875rem; font-weight: 600; box-shadow: inset 0 0 0 1px var(--h-line); }

/* Four round buttons, like a phone's contact card. */
.actions { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 0.5rem; }
.act {
  display: grid; justify-items: center; align-content: center; gap: 0.35rem; min-height: 4.25rem; padding: 0.6rem 0.25rem;
  border-radius: 1.125rem; background: var(--h-chip); color: var(--h-ink); box-shadow: inset 0 0 0 1px var(--h-line);
  font-size: 0.75rem; font-weight: 700; text-align: center; line-height: 1.15;
  transition: transform var(--dur-fast) var(--ease-out-soft), background-color var(--dur-fast);
}
.act svg { color: var(--accent); transition: transform 250ms var(--ease-out-soft); }
.tpl-sunrise .act svg, .tpl-road .act svg { color: var(--h-ink); }
.act:hover { transform: translateY(-2px); background: color-mix(in srgb, var(--h-chip) 100%, var(--accent) 12%); }
.act:hover svg { transform: scale(1.12); }
.act:active { transform: scale(0.96); }

.board { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.75rem, 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.cell {
  display: grid; align-content: center; justify-items: center; gap: 0.3rem; min-height: 4.25rem; padding: 0.55rem 0.4rem;
  border-radius: 0.875rem; text-align: center; color: var(--h-ink);
  background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line);
  animation:
    light 1100ms var(--ease-out-soft) calc(var(--t0) + var(--i) * var(--step)) both,
    echo 700ms linear var(--land) 3;
}
.cell-code { font-size: 1.375rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
.cell-name { font-size: 0.6875rem; font-weight: 500; line-height: 1.2; color: var(--h-muted); }
@keyframes light {
  0% { opacity: 0.3; }
  12% { color: var(--accent-ink); background: var(--accent); box-shadow: inset 0 0 0 1px var(--accent), 0 0 22px -2px var(--accent-glow); opacity: 1; }
  100% { color: var(--h-ink); background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); }
}
@keyframes echo {
  0%, 57%, 100% { box-shadow: inset 0 0 0 1px var(--h-line); }
  7%, 50% { box-shadow: inset 0 0 0 1px var(--accent); }
}

/* The instrument cluster: price, lesson length and years, gauges behind a hairline. */
.facts { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; margin: 0; border-radius: 1.125rem; background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); }
.fact { padding: 0.875rem 1rem; }
.fact + .fact { border-inline-start: 1px solid var(--h-line); }
.fact dt { font-size: 0.75rem; font-weight: 600; color: var(--h-muted); }
.fact dd { margin: 0.2rem 0 0; font-size: 1.5rem; font-weight: 700; line-height: 1.1; text-align: start; }

.btn-accent { background: var(--accent); color: var(--accent-ink); box-shadow: 0 10px 24px -10px var(--accent-glow); }
.btn-accent:hover { transform: translateY(-1px); filter: brightness(1.04); }

/* The paper sheet rides up over the hero like the app's other public screens. */
.sheet { margin-top: -1.75rem; border-radius: 1.75rem 1.75rem 0 0; background: var(--color-paper); }

.svc { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; padding: 0.7rem 0; border-bottom: 1px dashed var(--color-line-2); }
.svc:last-child { border-bottom: 0; }
.svc-price { flex-shrink: 0; font-size: 1.0625rem; font-weight: 800; }

.link-pill {
  display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; padding-inline: 0.9rem; border-radius: 999px;
  background: var(--color-paper-2); color: var(--color-ink); font-size: 0.875rem; font-weight: 700;
  transition: background-color var(--dur-fast), transform var(--dur-fast);
}
.link-pill:hover { background: var(--color-line); transform: translateY(-1px); }

.pick { flex-direction: column; gap: 0.3rem; min-height: 4rem; padding-block: 0.6rem; }

.hp { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; inset-inline-start: -9999px; }

.powered { transition: background-color var(--dur-fast), color var(--dur-fast); }
.powered:hover { background: var(--color-paper-2); color: var(--color-ink); }

@media (prefers-reduced-motion: reduce) {
  .plate, .cell, .dim, .cover img { animation: none; }
  .lang, .powered, .act, .act svg, .link-pill { transition: none; }
}
</style>
