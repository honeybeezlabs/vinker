<script setup lang="ts">
// The instructor's business page and digital business card, vinker.honeybeez.io/<slug> (the old
// /t/<slug> redirects here). Signed-out friendly: anyone with the link sees who teaches, which licence
// classes, services and prices (when shown), how to reach them, and a join form whose request lands in
// the instructor's roster. One of four looks (instructor_pages.template). The instructor's own page,
// while still a draft, opens here as a preview with a banner. Language follows the device
// (hege:locale), `?lang=ar|ru|he` overrides it, and a small switch changes it on the spot.
import { computed, nextTick, onMounted, onUnmounted, ref, watch, watchEffect, type Directive } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, Award, BadgeCheck, Banknote, Check, Globe, Languages, Mail, MapPin, MessageCircle, Pencil, Phone, Send, Share2, Timer, UserPlus } from '@lucide/vue'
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
import TemplateArt from '@/components/biz/TemplateArt.vue'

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
const layout = computed(() => (['road', 'sunrise', 'track'].includes(tpl.value) ? 'centre' : 'start'))

interface Action { key: string; icon: unknown; label: string; href?: string; external?: boolean; run?: () => void; testid: string }
const actions = computed<Action[]>(() => {
  const p = page.value
  const out: Action[] = []
  if (p?.phone && p.whatsapp) out.push({ key: 'wa', icon: MessageCircle, label: t('biz.whatsapp'), href: waHref.value, external: true, testid: 'page-wa' })
  if (p?.phone && p.show_phone) out.push({ key: 'call', icon: Phone, label: t('biz.call'), href: telHref(p.phone), testid: 'page-call' })
  out.push({ key: 'save', icon: UserPlus, label: t('biz.save'), run: saveContact, testid: 'page-save' })
  out.push({ key: 'share', icon: Share2, label: t('biz.share'), run: () => void share(), testid: 'page-share' })
  return out
})

const chips = computed(() => {
  const out: { key: string; icon: unknown; label: string; value: string; ltr?: boolean; testid?: string }[] = []
  if (price.value) out.push({ key: 'price', icon: Banknote, label: t('publicPage.page.price'), value: price.value, ltr: true, testid: 'page-price' })
  if (minutes.value) out.push({ key: 'minutes', icon: Timer, label: t('publicPage.page.length'), value: t('common.minutesShort', { n: minutes.value }) })
  if (years.value) out.push({ key: 'years', icon: Award, label: t('biz.years'), value: `${years.value} ${t('biz.years')}`, testid: 'page-years' })
  if (langNames.value.length) out.push({ key: 'langs', icon: Languages, label: t('biz.languages'), value: langNames.value.join(' · '), testid: 'page-languages' })
  return out
})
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

// ---- the wow: parallax stage, the name written letter by letter, sections that rise in, a bar to join

/** The name as letters (graphemes, so a Hebrew letter with its points stays whole), word by word. */
const nameWords = computed(() => {
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  let i = 0
  return (page.value?.name ?? '').trim().split(/\s+/).map((w) => (seg ? [...seg.segment(w)].map((x) => x.segment) : [...w]).map((ch) => ({ ch, i: i++ })))
})

const root = ref<HTMLElement | null>(null)
let raf = 0
function onScroll() {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    root.value?.style.setProperty('--sy', String(Math.min(window.scrollY, 600)))
    pastHero.value = window.scrollY > 420
  })
}
const pastHero = ref(false)
const formInView = ref(false)
const showBar = computed(() => state.value === 'ready' && !sent.value && !draft.value && pastHero.value && !formInView.value)
let formObserver: IntersectionObserver | null = null
onMounted(() => {
  if (!reduced) window.addEventListener('scroll', onScroll, { passive: true })
  else window.addEventListener('scroll', () => { pastHero.value = window.scrollY > 420 }, { passive: true })
})
watch(() => state.value === 'ready' && !sent.value, async (on) => {
  formObserver?.disconnect()
  if (!on || typeof IntersectionObserver === 'undefined') return
  await nextTick()
  const form = document.getElementById('join')
  if (!form) return
  formObserver = new IntersectionObserver(([e]) => { formInView.value = !!e?.isIntersecting }, { threshold: 0.05 })
  formObserver.observe(form)
}, { immediate: true })
onUnmounted(() => { window.removeEventListener('scroll', onScroll); formObserver?.disconnect(); if (raf) cancelAnimationFrame(raf) })

/** v-reveal: a section rises in the first time it reaches the screen. */
const vReveal: Directive<HTMLElement> = {
  mounted(el) {
    if (reduced || typeof IntersectionObserver === 'undefined') return
    el.classList.add('reveal')
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { el.classList.add('in'); io.disconnect() } }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    io.observe(el)
  },
}
function toForm() {
  const form = document.getElementById('join')
  form?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  form?.querySelector<HTMLInputElement>('input:not([tabindex="-1"])')?.focus({ preventScroll: true })
}
</script>

<template>
  <div ref="root" class="biz-page min-h-dvh bg-paper" :class="[`tpl-${tpl}`, `lay-${layout}`]" :data-template="tpl">
    <!-- my draft: only I see it -->
    <div v-if="draft" class="draft-bar" role="status" data-testid="page-draft">
      <span class="clamp-2">{{ t('biz.draft') }}</span>
      <RouterLink to="/i/page" class="btn btn-plate h-9 shrink-0 px-3 text-sm"><Pencil :size="15" aria-hidden="true" />{{ t('biz.edit') }}</RouterLink>
    </div>

    <header class="hero">
      <!-- the stage: a cover photo, or the look's own artwork -->
      <div class="stage">
        <div class="parallax">
          <img v-if="state === 'ready' && page?.cover_url" :src="page.cover_url" alt="" class="cover" />
          <TemplateArt v-else :template="tpl" />
        </div>
        <div class="shade" aria-hidden="true" />
        <div class="topbar mx-auto max-w-lg px-5" style="padding-top: max(0.875rem, env(safe-area-inset-top))">
          <span class="brand"><AppLogo :size="26" :draw="state === 'ready'" class="logo" /><span>{{ t('common.appName') }}</span></span>
          <div class="langs" role="group" :aria-label="t('publicPage.page.language')">
            <button
              v-for="l in LOCALES" :key="l" type="button" class="lang" :lang="l" :dir="l === 'ru' ? 'ltr' : 'rtl'"
              :aria-pressed="locale === l" :data-testid="`page-locale-${l}`" @click="setLocale(l)"
            >
              {{ LOCALE_NAMES[l] }}
            </button>
          </div>
        </div>
      </div>

      <div class="id mx-auto max-w-lg px-5">
        <!-- loading: the shape of what comes, so nothing jumps -->
        <div v-if="state === 'loading'" aria-busy="true" :aria-label="t('common.status.loading')">
          <div class="portrait dim" />
          <div class="dim mt-4 h-3 w-24 rounded-full" /><div class="dim mt-2 h-8 w-52 rounded-xl" />
          <div class="mt-6 grid grid-cols-3 gap-2"><div v-for="i in 3" :key="i" class="dim h-16 rounded-2xl" /></div>
        </div>

        <template v-else-if="state === 'ready' && page">
          <span class="halo" aria-hidden="true">
            <span class="portrait" :class="{ initials: !page.photo_url }">
              <img v-if="page.photo_url" :src="page.photo_url" alt="" data-testid="page-photo" />
              <span v-else>{{ initials }}</span>
            </span>
          </span>
          <p class="eyebrow-h fade-up">{{ eyebrow }}</p>
          <h1 class="name" :aria-label="page.name" data-testid="page-name">
            <template v-for="(w, wi) in nameWords" :key="wi"><span class="word" aria-hidden="true"><span v-for="l in w" :key="l.i" class="ltr-in" :style="{ '--i': l.i }">{{ l.ch }}</span></span>{{ wi < nameWords.length - 1 ? ' ' : '' }}</template>
          </h1>
          <p v-if="page.headline" class="headline fade-up-2" data-testid="page-headline">{{ page.headline }}</p>
          <div v-if="page.area || page.registry" class="meta fade-up-2">
            <span v-if="page.area" class="meta-item"><MapPin :size="15" aria-hidden="true" /><span class="sr-only">{{ t('publicPage.page.area') }}: </span>{{ page.area }}</span>
            <span v-if="page.registry" class="meta-item" data-testid="page-registry"><BadgeCheck :size="15" aria-hidden="true" />{{ page.registry.status === 'verified' ? t('registry.badgeVerified') : t('registry.badgeLinked') }} · {{ page.registry.school }}</span>
          </div>

          <!-- one tap: call, WhatsApp, save, share. The first is the loud one. -->
          <nav class="actions fade-up-3" :style="{ '--n': actions.length }" :aria-label="t('biz.facts')" data-testid="page-actions">
            <template v-for="(a, i) in actions" :key="a.key">
              <a v-if="a.href" :href="a.href" :target="a.external ? '_blank' : undefined" :rel="a.external ? 'noopener' : undefined" class="act" :class="{ primary: i === 0 }" :data-testid="a.testid">
                <component :is="a.icon" :size="20" aria-hidden="true" /><span>{{ a.label }}</span>
              </a>
              <button v-else type="button" class="act" :class="{ primary: i === 0 }" :data-testid="a.testid" @click="a.run?.()">
                <component :is="a.key === 'share' && copied ? Check : a.icon" :size="20" aria-hidden="true" /><span>{{ a.key === 'share' && copied ? t('biz.copied') : a.label }}</span>
              </button>
            </template>
          </nav>

          <!-- the numbers that matter, as chips: they read well whether there is one or five -->
          <ul v-if="chips.length" class="chips fade-up-3" data-testid="page-facts">
            <li v-for="c in chips" :key="c.key" class="chip-f" :class="{ hot: c.key === 'price' }" :data-testid="c.testid">
              <component :is="c.icon" :size="15" aria-hidden="true" />
              <span class="sr-only">{{ c.label }}: </span><bdi :dir="c.ltr ? 'ltr' : undefined">{{ c.value }}</bdi>
            </li>
          </ul>

          <section v-if="classes.length" class="mt-6" aria-labelledby="classes-title">
            <h2 id="classes-title" class="mb-2.5 text-xs font-semibold" style="color: var(--h-muted)">{{ t('publicPage.page.classesTitle') }}</h2>
            <ul class="board" data-testid="page-classes">
              <li v-for="(c, i) in classes" :key="c" class="cell" :style="{ '--i': i }">
                <span class="cell-code num" dir="ltr">{{ code(c) }}</span>
                <span class="cell-name clamp-2">{{ CATEGORY_NAMES[c] }}</span>
              </li>
            </ul>
          </section>

          <a v-if="!sent" href="#join" class="btn btn-accent btn-lg btn-block fade-up-4 mt-6 h-auto whitespace-normal py-3 text-center leading-tight" @click.prevent="toForm">
            {{ t('publicPage.page.cta', { name: firstName }) }}<ArrowDown :size="18" aria-hidden="true" />
          </a>
        </template>

        <!-- nothing to show -->
        <div v-else class="fade-up pt-2">
          <h1 class="h1 text-balance">{{ t(`publicPage.page.${state}.title`) }}</h1>
          <p class="mt-3 text-pretty text-[1.0625rem] leading-relaxed" style="color: var(--h-muted)">{{ t(`publicPage.page.${state}.body`) }}</p>
          <button v-if="state === 'error'" type="button" class="btn btn-accent mt-7" @click="load">{{ t('common.actions.retry') }}</button>
        </div>
      </div>
    </header>

    <main v-if="state === 'ready' && page" class="sheet relative mx-auto max-w-lg px-5 pt-6" style="padding-bottom: calc(2rem + env(safe-area-inset-bottom))">
      <section v-reveal v-if="services.length" class="card mb-4 p-5" aria-labelledby="services-title" data-testid="page-services">
        <h2 id="services-title" class="eyebrow mb-1">{{ t('biz.services') }}</h2>
        <ul>
          <li v-for="(s, i) in services" :key="i" class="svc">
            <span class="svc-dot" aria-hidden="true" />
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{{ s.title }}</span>
              <span v-if="s.note" class="block text-sm text-muted">{{ s.note }}</span>
            </span>
            <span v-if="s.price" class="svc-price num"><bdi dir="ltr">{{ formatMoney(s.price) }}</bdi></span>
          </li>
        </ul>
      </section>

      <section v-reveal v-if="page.about" class="card mb-4 p-5" aria-labelledby="about-title">
        <h2 id="about-title" class="eyebrow mb-2">{{ t('publicPage.page.about') }}</h2>
        <p class="whitespace-pre-line text-pretty leading-relaxed text-ink-2" style="overflow-wrap: anywhere">{{ page.about }}</p>
      </section>

      <!-- the business card: tap to flip to the QR -->
      <section v-reveal class="fade-up-2 mb-4" aria-labelledby="card-title">
        <div class="mb-2 flex items-baseline justify-between gap-3 px-1">
          <h2 id="card-title" class="eyebrow">{{ t('biz.card') }}</h2>
          <span class="text-xs text-muted">{{ t('biz.cardHint') }}</span>
        </div>
        <BusinessCard
          :name="page.name" :business-name="page.business_name" :tagline="page.headline" :photo-url="page.photo_url" :categories="classes"
          :phone="page.show_phone ? page.phone : null" :url="url" :template="tpl"
        />
      </section>

      <section v-reveal v-if="links.length" class="card mb-4 p-5" aria-labelledby="links-title">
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
      <form v-reveal v-else id="join" class="card scroll-mt-4 p-5" novalidate data-testid="join-form" @submit.prevent="submit">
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

    <!-- a bar to join, once the big button has scrolled away (and until the form is on screen) -->
    <Teleport to="body">
    <Transition name="bar">
      <div v-if="showBar && page" class="join-bar" :class="`tpl-${tpl}`" data-testid="page-sticky">
        <span class="join-bar-face" aria-hidden="true">
          <img v-if="page.photo_url" :src="page.photo_url" alt="" />
          <span v-else>{{ initials }}</span>
        </span>
        <span class="min-w-0 flex-1 truncate text-sm font-bold">{{ page.name }}</span>
        <a v-if="page.phone && page.whatsapp" :href="waHref" target="_blank" rel="noopener" class="join-bar-wa" :aria-label="t('biz.whatsapp')"><MessageCircle :size="19" aria-hidden="true" /></a>
        <a href="#join" class="join-bar-go" @click.prevent="toForm">{{ t('biz.join') }}</a>
      </div>
    </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
/* The page in four looks. Every colour comes from the look's variables (style.css, .tpl-*); the
   layout differs too: night and paper sit at the inline start, road and sunrise are centred. */
.hero { --land: 1250ms; background: var(--h-bg); color: var(--h-ink); padding-bottom: 3.25rem; }
.tpl-sunrise .hero { background: linear-gradient(180deg, #ff5a72 0%, #8b4dff 100%); }
.tpl-road .hero { background: #1c1f24; }
.tpl-night .hero { background: #0d1015; }
.tpl-track .hero { background: #111113; }
.tpl-city .hero { background: #071326; }
.logo { --blink-delay: var(--land); }

.stage { position: relative; height: 13.5rem; overflow: hidden; }
.cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; animation: cover-in 900ms var(--ease-out-soft) both; }
.shade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgb(0 0 0 / 0.28) 0%, transparent 38%, transparent 55%, var(--fade) 100%); }
.tpl-night { --fade: #0d1015; }
.tpl-road { --fade: #1c1f24; }
.tpl-sunrise { --fade: #ff5a72; }
.tpl-paper { --fade: #fbfaf6; }
.tpl-track { --fade: #111113; --ring: #111113; }
.tpl-city { --fade: #071326; --ring: #071326; }
.tpl-paper .shade { background: linear-gradient(180deg, transparent 50%, var(--fade) 100%); }
@keyframes cover-in { from { opacity: 0; transform: scale(1.06); } }

.topbar { position: relative; z-index: 1; display: flex; min-height: 2.75rem; align-items: center; justify-content: space-between; gap: 0.75rem; }
.brand { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.9375rem; font-weight: 700; color: #fff; text-shadow: 0 1px 8px rgb(0 0 0 / 0.35); }
.tpl-paper .brand { color: var(--color-ink); text-shadow: none; }
.langs { display: inline-flex; gap: 0.125rem; padding: 0.1875rem; border-radius: 999px; background: rgb(0 0 0 / 0.28); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14); }
.tpl-paper .langs { background: rgb(255 255 255 / 0.75); box-shadow: inset 0 0 0 1px var(--h-line); }
.lang { min-height: 2rem; padding-inline: 0.625rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; color: rgb(255 255 255 / 0.8); transition: background-color var(--dur-fast), color var(--dur-fast); }
.tpl-paper .lang { color: var(--color-ink-2); }
.lang:hover { color: #fff; }
.tpl-paper .lang:hover { color: var(--color-ink); }
.lang[aria-pressed='true'] { background: var(--accent); color: var(--accent-ink); }

/* Parallax: the stage drifts slower than the page and swells a touch. */
.parallax { position: absolute; inset: 0; transform: translate3d(0, calc(var(--sy, 0) * 0.42px), 0) scale(calc(1 + var(--sy, 0) * 0.0005)); transform-origin: 50% 100%; will-change: transform; }
.shade { opacity: calc(1 + var(--sy, 0) * 0.002); }

/* A ring of the look's accent light runs around the portrait. */
@property --spin { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
.halo { position: relative; display: inline-grid; width: 7rem; border-radius: 30%; }
.lay-centre .halo { display: grid; margin-inline: auto; border-radius: 50%; }
.halo::before {
  content: ''; position: absolute; inset: -9px; border-radius: inherit; padding: 3px; pointer-events: none;
  background: conic-gradient(from var(--spin), transparent 0deg, transparent 200deg, var(--accent) 300deg, #fff 340deg, transparent 360deg);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude;
  animation: spin 3.2s linear 900ms infinite; opacity: 0.95;
}
@keyframes spin { to { --spin: 360deg; } }

/* The name writes itself in, letter by letter. */
.word { display: inline-block; white-space: nowrap; }
.ltr-in { display: inline-block; animation: letter 620ms var(--ease-out-soft) calc(380ms + var(--i) * 45ms) both; }
@keyframes letter { from { opacity: 0; transform: translateY(0.55em) rotate(-6deg); filter: blur(6px); } }

/* Sections rise in as they reach the screen. */
.reveal { opacity: 0; transform: translateY(26px) scale(0.985); transition: opacity 650ms var(--ease-out-soft), transform 650ms var(--ease-out-soft); }
.reveal.in { opacity: 1; transform: none; }

/* The join bar. */
.join-bar {
  position: fixed; inset-inline: 0.75rem; bottom: calc(0.75rem + env(safe-area-inset-bottom)); z-index: 30; max-width: 30rem; margin-inline: auto;
  display: flex; align-items: center; gap: 0.6rem; padding: 0.45rem; padding-inline-start: 0.5rem; border-radius: 999px;
  background: color-mix(in srgb, var(--fade) 82%, transparent); color: var(--h-ink); backdrop-filter: blur(16px) saturate(1.4); -webkit-backdrop-filter: blur(16px) saturate(1.4);
  box-shadow: 0 18px 40px -14px rgb(0 0 0 / 0.5), inset 0 0 0 1px var(--h-line);
}
.join-bar-face { display: grid; place-items: center; flex-shrink: 0; width: 2.4rem; height: 2.4rem; overflow: hidden; border-radius: 50%; background: var(--accent); color: var(--accent-ink); font-size: 0.85rem; font-weight: 800; }
.join-bar-face img { width: 100%; height: 100%; object-fit: cover; }
.join-bar-wa { display: grid; place-items: center; width: 2.6rem; height: 2.6rem; flex-shrink: 0; border-radius: 50%; background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); }
.join-bar-go { display: grid; place-items: center; height: 2.6rem; padding-inline: 1.1rem; flex-shrink: 0; border-radius: 999px; background: var(--accent); color: var(--accent-ink); font-weight: 800; font-size: 0.9rem; box-shadow: 0 8px 20px -10px var(--accent-glow); }
.bar-enter-active, .bar-leave-active { transition: transform 420ms var(--ease-out-soft), opacity 300ms; }
.bar-enter-from, .bar-leave-to { transform: translateY(140%); opacity: 0; }

/* Who: the portrait rides over the stage's lower edge. */
.id { position: relative; margin-top: -3.75rem; }
.lay-centre .id { text-align: center; }
.portrait {
  position: relative; display: grid; place-items: center; width: 7rem; aspect-ratio: 1; overflow: hidden;
  border-radius: 28%; background: var(--accent); color: var(--accent-ink); font-size: 2.5rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1;
  box-shadow: 0 0 0 5px var(--ring, #0d1015), 0 18px 40px -16px var(--accent-glow);
  animation: flap 480ms var(--ease-out-soft) 120ms both; transform-origin: 50% 0;
}
.lay-centre .portrait { border-radius: 50%; }
.tpl-road { --ring: #1c1f24; }
.tpl-sunrise { --ring: #ff6d6a; }
.tpl-paper { --ring: #fbfaf6; }
.portrait img { width: 100%; height: 100%; object-fit: cover; }
.portrait.initials::after { content: ''; position: absolute; inset: 7.5%; border-radius: inherit; border: 2px solid currentColor; opacity: 0.8; pointer-events: none; }
.lay-centre .portrait.initials::after { border-radius: 50%; }
.portrait.dim { animation: breathe 1.4s ease-in-out infinite alternate; background: var(--h-chip); box-shadow: 0 0 0 5px var(--ring, #0d1015); }
@keyframes flap { 0% { opacity: 0; transform: perspective(420px) rotateX(-90deg); } 100% { opacity: 1; transform: none; } }

.eyebrow-h { margin-top: 1rem; font-size: 0.8125rem; font-weight: 700; color: var(--accent); }
.tpl-sunrise .eyebrow-h, .tpl-road .eyebrow-h { color: var(--h-muted); }
.tpl-track .name { font-style: italic; letter-spacing: -0.045em; }
.name { margin-top: 0.15rem; font-size: 2.25rem; line-height: 1.05; font-weight: 800; letter-spacing: -0.03em; text-wrap: balance; }
.tpl-paper .name { font-size: 2.6rem; }
.headline { margin-top: 0.75rem; font-size: 1.125rem; line-height: 1.4; color: var(--h-ink); opacity: 0.88; text-wrap: pretty; }
.meta { display: flex; flex-wrap: wrap; gap: 0.4rem 0.9rem; margin-top: 0.75rem; font-size: 0.875rem; color: var(--h-muted); }
.lay-centre .meta { justify-content: center; }
.meta-item { display: inline-flex; align-items: center; gap: 0.35rem; }
.meta-item svg { color: var(--accent); flex-shrink: 0; }
.tpl-sunrise .meta-item svg, .tpl-road .meta-item svg { color: var(--h-ink); }

/* Actions: as many columns as there are buttons; the first carries the look's accent. */
.actions { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 0.5rem; margin-top: 1.5rem; }
.act {
  display: grid; justify-items: center; align-content: center; gap: 0.35rem; min-height: 4.25rem; padding: 0.6rem 0.25rem;
  border-radius: 1.125rem; background: var(--h-chip); color: var(--h-ink); box-shadow: inset 0 0 0 1px var(--h-line);
  font-size: 0.75rem; font-weight: 700; line-height: 1.15; text-align: center;
  transition: transform var(--dur-fast) var(--ease-out-soft), filter var(--dur-fast);
}
.act.primary { background: var(--accent); color: var(--accent-ink); box-shadow: 0 12px 26px -14px var(--accent-glow); }
.act:hover { transform: translateY(-2px); filter: brightness(1.06); }
.act:active { transform: scale(0.96); }
.act svg { transition: transform 250ms var(--ease-out-soft); }
.act:hover svg { transform: scale(1.12); }

.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 1rem; padding: 0; list-style: none; }
.lay-centre .chips { justify-content: center; }
.chip-f { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.25rem; padding-inline: 0.8rem; border-radius: 999px; background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line); font-size: 0.875rem; font-weight: 700; }
.chip-f svg { opacity: 0.75; }
.chip-f.hot { background: var(--h-ink); color: var(--fade); box-shadow: none; }
.chip-f.hot svg { opacity: 1; }

.board { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.cell {
  display: grid; align-content: center; justify-items: center; gap: 0.3rem; min-height: 4rem; padding: 0.55rem 0.4rem; border-radius: 0.875rem; text-align: center;
  background: var(--h-chip); box-shadow: inset 0 0 0 1px var(--h-line);
  animation: light 1100ms var(--ease-out-soft) calc(260ms + var(--i) * 120ms) both;
}
.cell-code { font-size: 1.3rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
.cell-name { font-size: 0.6875rem; font-weight: 500; line-height: 1.2; color: var(--h-muted); }
@keyframes light {
  0% { opacity: 0.3; }
  12% { color: var(--accent-ink); background: var(--accent); box-shadow: 0 0 22px -2px var(--accent-glow); opacity: 1; }
  100% { color: var(--h-ink); background: var(--h-chip); }
}

.btn-accent { background: var(--accent); color: var(--accent-ink); box-shadow: 0 10px 24px -10px var(--accent-glow); }
.btn-accent:hover { transform: translateY(-1px); filter: brightness(1.04); }

.dim { background: var(--h-chip); animation: breathe 1.4s ease-in-out infinite alternate; }
@keyframes breathe { to { opacity: 0.55; } }

.draft-bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.6rem 1rem; padding-top: max(0.6rem, env(safe-area-inset-top)); background: var(--color-ink); color: #fff; font-size: 0.8125rem; font-weight: 600; }

/* The paper sheet rides up over the hero. */
.sheet { margin-top: -1.75rem; border-radius: 1.75rem 1.75rem 0 0; background: var(--color-paper); }

.svc { display: flex; align-items: center; gap: 0.75rem; padding: 0.8rem 0; }
.svc + .svc { border-top: 1px dashed var(--color-line-2); }
.svc-dot { width: 0.5rem; height: 0.5rem; flex-shrink: 0; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 22%, transparent); }
.tpl-sunrise .svc-dot { background: #ff5a72; box-shadow: 0 0 0 4px rgb(255 90 114 / 0.2); }
.tpl-road .svc-dot { background: var(--color-plate); box-shadow: 0 0 0 4px rgb(255 212 59 / 0.25); }
.svc-price { flex-shrink: 0; font-size: 1.0625rem; font-weight: 800; }

.link-pill { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; padding-inline: 0.9rem; border-radius: 999px; background: var(--color-paper-2); color: var(--color-ink); font-size: 0.875rem; font-weight: 700; transition: background-color var(--dur-fast), transform var(--dur-fast); }
.link-pill:hover { background: var(--color-line); transform: translateY(-1px); }

/* The join form takes the look's action colour: plate yellow, coral on sunrise, green on paper. */
.biz-page { --act: var(--color-plate); --act-ink: var(--color-ink); }
.tpl-sunrise.biz-page { --act: #ff4f7b; --act-ink: #fff; }
.tpl-paper.biz-page { --act: var(--color-brand); --act-ink: #fff; }
.tpl-track.biz-page { --act: #ff3b30; --act-ink: #fff; }
.tpl-city.biz-page { --act: #12b39a; --act-ink: #fff; }
.sheet .btn-plate { background: var(--act); color: var(--act-ink); box-shadow: 0 10px 24px -12px color-mix(in srgb, var(--act) 70%, transparent); }
.sheet .pick[aria-pressed='true'] { background: var(--act); border-color: var(--act); color: var(--act-ink); }
.pick { flex-direction: column; gap: 0.3rem; min-height: 4rem; padding-block: 0.6rem; }
.hp { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; inset-inline-start: -9999px; }
.powered { transition: background-color var(--dur-fast), color var(--dur-fast); }
.powered:hover { background: var(--color-paper-2); color: var(--color-ink); }

@media (prefers-reduced-motion: reduce) {
  .portrait, .cell, .dim, .cover, .ltr-in, .halo::before { animation: none; }
  .parallax { transform: none; }
  .bar-enter-active, .bar-leave-active { transition: none; }
  .lang, .powered, .act, .act svg, .link-pill { transition: none; }
}
</style>
