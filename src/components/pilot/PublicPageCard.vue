<script setup lang="ts">
// Settings: the public join page. One link for a WhatsApp status, an Instagram bio or a sticker on
// the vehicle; a new student leaves a name and phone and the request lands in the roster.
// The address is suggested from the name (Latin letters), checked like the database, and a taken
// one offers the next free-looking variant. Sharing: preview, copy, WhatsApp, and a QR sticker to
// print (PNG, drawn here) or the bare code (SVG). The QR encoder is our own (src/lib/qr.ts).
import { computed, onMounted, ref } from 'vue'
import { Check, Copy, Download, ExternalLink, MessageCircle, QrCode, Share2, Sparkles } from '@lucide/vue'
import { isRtl, t } from '@/i18n'
import { formatMoney } from '@/lib/domain'
import { errorCode, humanError } from '@/lib/errors'
import { cleanSlugInput, isValidSlug, nextSlug, suggestSlug } from '@/lib/slug'
import { encodeQr, qrPath, qrSvg, type QrCode as Qr } from '@/lib/qr'
import { myPage, myPageClasses, pageUrl, savePage, setPageEnabled, type InstructorPage } from '@/lib/publicPage'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'
import ClassBadge from '@/components/instructor/ClassBadge.vue'

const auth = useAuthStore()
const toast = useToast()

const loading = ref(true)
const saving = ref(false)
const toggling = ref(false)
const saved = ref<InstructorPage | null>(null)
const classes = ref<string[]>([])

const form = ref({ slug: '', enabled: true, headline: '', area: '', about: '', show_price: false })
const slugTouched = ref(false)
const slugError = ref<string | null>(null)
const slugTry = ref<string | null>(null)
const copied = ref(false)

const LIMITS = { headline: 120, area: 120, about: 1000 } as const
const lessonPrice = computed(() => Number(auth.instructor?.lesson_price ?? 0))
const suggestion = computed(() => suggestSlug(auth.profile?.full_name ?? '', { fallback: auth.instructor?.business_name ?? '' }))

function fill(p: InstructorPage | null) {
  form.value = p
    ? { slug: p.slug, enabled: p.enabled, headline: p.headline ?? '', area: p.area ?? '', about: p.about ?? '', show_price: p.show_price }
    : { slug: suggestion.value, enabled: true, headline: '', area: '', about: '', show_price: lessonPrice.value > 0 }
}

onMounted(async () => {
  if (!auth.userId) { loading.value = false; return }
  try {
    const [p, cls] = await Promise.all([myPage(auth.userId), myPageClasses(auth.userId).catch(() => [])])
    saved.value = p
    classes.value = cls
    fill(p)
  } catch (e) {
    toast.error(humanError(e))
    fill(null)
  } finally {
    loading.value = false
  }
})

const ORDER = ['B', 'A2', 'A1', 'A', 'C1', 'C', 'CE', 'D', 'D1', 'D2', 'D3', '1']
const shownClasses = computed(() => [...classes.value].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)))

// ---- the address

const slugInvalid = computed(() => slugTouched.value && !isValidSlug(form.value.slug))
const slugMessage = computed(() => slugError.value ?? (slugInvalid.value ? t('publicPage.card.slugInvalid') : null))
const slugChanged = computed(() => !!saved.value && form.value.slug !== saved.value.slug)
function onSlugInput(e: Event) {
  const el = e.target as HTMLInputElement
  form.value.slug = cleanSlugInput(el.value)
  el.value = form.value.slug
  slugError.value = null
  slugTry.value = null
}
function useSlug(s: string) {
  form.value.slug = s
  slugTouched.value = true
  slugError.value = null
  slugTry.value = null
}

// ---- save

const dirty = computed(() => {
  const p = saved.value
  if (!p) return true
  const f = form.value
  return f.slug !== p.slug || f.headline !== (p.headline ?? '') || f.area !== (p.area ?? '') || f.about !== (p.about ?? '') || f.show_price !== p.show_price
})

async function save() {
  if (!auth.userId) return
  slugTouched.value = true
  form.value.slug = form.value.slug.replace(/-+$/, '')
  if (!isValidSlug(form.value.slug)) return
  saving.value = true
  const creating = !saved.value
  try {
    const f = form.value
    saved.value = await savePage(auth.userId, {
      slug: f.slug, enabled: saved.value ? saved.value.enabled : f.enabled,
      headline: f.headline.trim() || null, area: f.area.trim() || null, about: f.about.trim() || null, show_price: f.show_price,
    })
    fill(saved.value)
    toast.success(creating ? t('publicPage.card.created') : t('publicPage.card.saved'))
  } catch (e) {
    const c = errorCode(e)
    if (c === 'slug_taken') {
      slugError.value = t('publicPage.card.slugTaken')
      slugTry.value = nextSlug(form.value.slug)
    } else if (c === 'slug_invalid') {
      slugError.value = t('publicPage.card.slugInvalid')
    } else {
      toast.error(humanError(e))
    }
  } finally {
    saving.value = false
  }
}

async function toggleEnabled() {
  if (!auth.userId || toggling.value) return
  if (!saved.value) { form.value.enabled = !form.value.enabled; return }
  const next = !saved.value.enabled
  toggling.value = true
  try {
    saved.value = await setPageEnabled(auth.userId, next)
    form.value.enabled = next
    toast.success(next ? t('publicPage.card.turnedOn') : t('publicPage.card.turnedOff'))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    toggling.value = false
  }
}
const enabled = computed(() => (saved.value ? saved.value.enabled : form.value.enabled))

// ---- share

const url = computed(() => (saved.value ? pageUrl(saved.value.slug) : ''))
const displayUrl = computed(() => url.value.replace(/^https?:\/\//, ''))
const shareText = computed(() => t('publicPage.card.shareText', { url: url.value }))
const waHref = computed(() => `https://wa.me/?text=${encodeURIComponent(shareText.value)}`)
const canShare = typeof navigator !== 'undefined' && 'share' in navigator

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch {
    toast.error(t('publicPage.card.copyFailed'))
  }
}
async function share() {
  try { await navigator.share({ title: t('publicPage.card.shareTitle'), text: shareText.value, url: url.value }) } catch { /* dismissed */ }
}

const qr = computed<Qr | null>(() => {
  if (!url.value) return null
  try { return encodeQr(url.value) } catch { return null }
})
const qrDim = computed(() => (qr.value ? qr.value.size + 8 : 0))

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function downloadSvg() {
  if (!qr.value || !saved.value) return
  download(new Blob([qrSvg(qr.value, { title: url.value })], { type: 'image/svg+xml' }), `winker-${saved.value.slug}-qr.svg`)
}

// The sticker: a learner plate (yellow, black rim) with "driving lessons", the instructor's name,
// the code, and the address under it so it also works without a camera. Drawn on a canvas in the
// app's font, in the current language.
const MARK_START = 'M6 32 24 14V25H30V39H24V50Z'
const MARK_END = 'M58 32 40 14V25H34V39H40V50Z'
const drawing = ref(false)
async function downloadSticker() {
  if (!qr.value || !saved.value) return
  drawing.value = true
  try {
    const W = 1200
    const H = 1640
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    const font = (w: number, px: number) => `${w} ${px}px "Rubik Variable", "Heebo Variable", system-ui, sans-serif`
    await Promise.all([document.fonts?.load(font(800, 100)), document.fonts?.load(font(600, 50))]).catch(() => undefined)

    const round = (x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r) }
    // plate
    round(0, 0, W, H, 90); ctx.fillStyle = '#FFD43B'; ctx.fill()
    round(34, 34, W - 68, H - 68, 64); ctx.lineWidth = 14; ctx.strokeStyle = '#14201C'; ctx.stroke()

    ctx.direction = isRtl.value ? 'rtl' : 'ltr'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#0B0D12'
    const fit = (text: string, weight: number, start: number, maxW: number) => {
      let px = start
      ctx.font = font(weight, px)
      while (ctx.measureText(text).width > maxW && px > 30) { px -= 4; ctx.font = font(weight, px) }
      return px
    }
    const title = t('publicPage.card.sticker.title')
    fit(title, 800, 128, W - 200)
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(title, W / 2, 230)
    const who = auth.profile?.full_name?.trim() ?? ''
    if (who) { fit(who, 600, 64, W - 220); ctx.fillStyle = '#39404D'; ctx.fillText(who, W / 2, 320) }

    // the code, on white, with its quiet zone
    const box = 820
    const bx = (W - box) / 2
    const by = 380
    round(bx, by, box, box, 48); ctx.fillStyle = '#FFFFFF'; ctx.fill()
    const q = qr.value
    const cell = Math.floor((box - 80) / q.size)
    const ox = bx + (box - cell * q.size) / 2
    const oy = by + (box - cell * q.size) / 2
    ctx.fillStyle = '#0B0D12'
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y]![x]) ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell)

    ctx.fillStyle = '#0B0D12'
    const scan = t('publicPage.card.sticker.scan')
    fit(scan, 800, 76, W - 200)
    ctx.fillText(scan, W / 2, by + box + 120)
    ctx.direction = 'ltr'
    fit(displayUrl.value, 600, 44, W - 220)
    ctx.fillStyle = '#39404D'
    ctx.fillText(displayUrl.value, W / 2, by + box + 196)

    // the mark, small, at the foot
    const ms = 88
    const mx = W / 2 - ms / 2
    const my = H - 70 - ms - 20
    ctx.save()
    ctx.translate(mx, my)
    ctx.scale(ms / 64, ms / 64)
    round(0, 0, 64, 64, 15); ctx.fillStyle = '#0F1218'; ctx.fill()
    ctx.lineJoin = 'round'; ctx.lineWidth = 2
    ctx.fillStyle = '#3A3F48'; ctx.strokeStyle = '#3A3F48'
    const end = new Path2D(MARK_END); ctx.fill(end); ctx.stroke(end)
    ctx.fillStyle = '#FFD43B'; ctx.strokeStyle = '#FFD43B'
    const start = new Path2D(MARK_START); ctx.fill(start); ctx.stroke(start)
    ctx.restore()

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('png')
    download(blob, `winker-${saved.value.slug}-sticker.png`)
  } catch {
    toast.error(t('publicPage.card.sticker.failed'))
  } finally {
    drawing.value = false
  }
}
</script>

<template>
  <section id="public-page" class="scroll-mt-6" data-testid="public-page-card">
    <h2 class="h2 mb-1">{{ t('publicPage.card.title') }}</h2>
    <p class="mb-3 text-sm text-muted">{{ t('publicPage.card.hint') }}</p>
    <RouterLink to="/i/page" class="card card-press mb-3 flex items-center gap-3 p-4" data-testid="open-builder">
      <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-plate text-ink"><Sparkles :size="20" aria-hidden="true" /></span>
      <span class="min-w-0 flex-1">
        <span class="block font-bold">{{ saved ? t('builder.entryEdit') : t('builder.entry') }}</span>
        <span class="block text-sm text-muted">{{ t('builder.entryHint') }}</span>
      </span>
    </RouterLink>

    <div v-if="loading" class="grid gap-3" aria-busy="true"><div class="skeleton h-40 rounded-[1.75rem]" /><div class="skeleton h-64" /></div>

    <template v-else>
      <!-- share: once the page exists -->
      <div v-if="saved" class="cockpit fade-up p-5" data-testid="public-page-share">
        <div class="relative flex items-start gap-3">
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold" :class="enabled ? 'text-brand-100' : 'text-white/55'">
              <span class="me-1.5 inline-block h-2 w-2 rounded-full align-middle" :class="enabled ? 'bg-brand' : 'bg-white/35'" aria-hidden="true" />{{ enabled ? t('publicPage.card.live') : t('publicPage.card.off') }}
            </p>
            <p class="mt-1.5 text-[1.0625rem] font-bold" dir="ltr" style="overflow-wrap: anywhere; text-align: start" data-testid="public-page-url"><bdi>{{ displayUrl }}</bdi></p>
          </div>
          <a :href="url" target="_blank" rel="noopener" class="btn btn-icon ghost-light shrink-0" :aria-label="t('publicPage.card.preview')" :title="t('publicPage.card.preview')"><ExternalLink :size="18" /></a>
        </div>

        <div class="relative mt-4 grid grid-cols-2 gap-2">
          <a :href="waHref" target="_blank" rel="noopener" class="btn btn-plate col-span-2" data-testid="public-page-whatsapp"><MessageCircle :size="18" />{{ t('publicPage.card.whatsapp') }}</a>
          <button type="button" class="btn ghost-light wrap" data-testid="public-page-copy" @click="copy"><component :is="copied ? Check : Copy" :size="17" class="shrink-0" />{{ copied ? t('common.actions.copied') : t('common.actions.copy') }}</button>
          <button v-if="canShare" type="button" class="btn ghost-light wrap" @click="share"><Share2 :size="17" class="shrink-0" />{{ t('common.actions.share') }}</button>
          <a v-else :href="url" target="_blank" rel="noopener" class="btn ghost-light wrap"><ExternalLink :size="17" class="shrink-0" />{{ t('publicPage.card.preview') }}</a>
        </div>

        <div v-if="qr" class="lane relative my-5" aria-hidden="true" />
        <div v-if="qr" class="relative flex items-center gap-4">
          <svg
            class="qr shrink-0" :viewBox="`0 0 ${qrDim} ${qrDim}`" shape-rendering="crispEdges" role="img"
            :aria-label="t('publicPage.card.qrAria', { url: displayUrl })" data-testid="public-page-qr"
          >
            <rect :width="qrDim" :height="qrDim" fill="#fff" />
            <path :d="qrPath(qr)" fill="#0b0d12" />
          </svg>
          <div class="min-w-0 flex-1">
            <p class="flex items-center gap-1.5 font-bold"><QrCode :size="17" class="text-plate" aria-hidden="true" />{{ t('publicPage.card.qrTitle') }}</p>
            <p class="mt-1 text-sm text-white/65">{{ t('publicPage.card.qrHint') }}</p>
          </div>
        </div>
        <div v-if="qr" class="relative mt-4 grid gap-2">
          <button type="button" class="btn wrap bg-white text-ink hover:bg-paper" :disabled="drawing" data-testid="public-page-sticker" @click="downloadSticker">
            <Spinner v-if="drawing" /><template v-else><Download :size="17" class="shrink-0" />{{ t('publicPage.card.sticker.download') }}</template>
          </button>
          <button type="button" class="btn btn-sm ghost-light wrap" @click="downloadSvg">{{ t('publicPage.card.svg') }}</button>
        </div>
      </div>

      <!-- before the page exists: what it is for -->
      <div v-else class="cockpit fade-up p-5">
        <p class="relative text-xl font-bold">{{ t('publicPage.card.pitch.title') }}</p>
        <p class="relative mt-1 text-sm text-white/70">{{ t('publicPage.card.pitch.text') }}</p>
      </div>

      <!-- the page itself -->
      <form class="card fade-up-2 mt-3 grid gap-4 p-4" novalidate @submit.prevent="save">
        <div class="flex items-start gap-3">
          <div class="min-w-0 flex-1">
            <p id="pp-enabled" class="font-bold">{{ t('publicPage.card.enabled') }}</p>
            <p class="text-sm text-muted">{{ enabled ? t('publicPage.card.enabledHint') : t('publicPage.card.disabledHint') }}</p>
          </div>
          <button
            type="button" role="switch" :aria-checked="enabled" aria-labelledby="pp-enabled" data-testid="public-page-enabled"
            class="relative mt-1 h-7 w-12 shrink-0 rounded-full transition-colors" :class="enabled ? 'bg-brand' : 'bg-line-2'"
            :disabled="toggling" @click="toggleEnabled"
          >
            <Spinner v-if="toggling" class="absolute inset-0 m-auto" />
            <span v-else class="knob absolute top-1 h-5 w-5 rounded-full bg-white shadow" :class="enabled ? 'end-1' : 'end-6'" />
          </button>
        </div>

        <div class="field">
          <label for="pp-slug" class="field-label">{{ t('publicPage.card.slug') }}</label>
          <div class="slug input flex items-center gap-0 px-0" :class="{ invalid: !!slugMessage }" dir="ltr">
            <span class="ps-3 text-sm text-muted" aria-hidden="true">/t/</span>
            <input
              id="pp-slug" :value="form.slug" class="min-w-0 flex-1 bg-transparent py-3 pe-3 outline-none" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false"
              maxlength="40" :aria-invalid="!!slugMessage" :aria-describedby="slugMessage ? 'pp-slug-err' : 'pp-slug-hint'" data-testid="public-page-slug"
              @input="onSlugInput" @blur="slugTouched = true"
            />
          </div>
          <p v-if="slugMessage" id="pp-slug-err" class="field-error" role="alert">{{ slugMessage }}</p>
          <p v-else id="pp-slug-hint" class="field-hint">{{ slugChanged ? t('publicPage.card.slugChanged') : t('publicPage.card.slugHint') }}</p>
          <div v-if="slugTry || (suggestion && suggestion !== form.slug)" class="flex flex-wrap gap-2">
            <button v-if="slugTry" type="button" class="btn btn-secondary btn-sm wrap" data-testid="public-page-slug-try" @click="useSlug(slugTry)">
              {{ t('publicPage.card.slugTry') }} <bdi dir="ltr" class="font-bold">{{ slugTry }}</bdi>
            </button>
            <button v-else-if="suggestion && suggestion !== form.slug" type="button" class="btn btn-ghost btn-sm wrap" @click="useSlug(suggestion)">
              <Sparkles :size="15" aria-hidden="true" />{{ t('publicPage.card.suggest') }} <bdi dir="ltr" class="font-bold">{{ suggestion }}</bdi>
            </button>
          </div>
        </div>

        <div class="field">
          <label for="pp-headline" class="field-label">{{ t('publicPage.card.headline') }}</label>
          <input id="pp-headline" v-model="form.headline" class="input" :maxlength="LIMITS.headline" :placeholder="t('publicPage.card.headlinePlaceholder')" />
        </div>
        <div class="field">
          <label for="pp-area" class="field-label">{{ t('publicPage.card.area') }}</label>
          <input id="pp-area" v-model="form.area" class="input" :maxlength="LIMITS.area" :placeholder="t('publicPage.card.areaPlaceholder')" />
        </div>
        <div class="field">
          <div class="flex items-baseline justify-between gap-2">
            <label for="pp-about" class="field-label">{{ t('publicPage.card.about') }}</label>
            <span class="num text-xs text-muted" aria-hidden="true"><bdi dir="ltr">{{ form.about.length }}/{{ LIMITS.about }}</bdi></span>
          </div>
          <textarea id="pp-about" v-model="form.about" class="input py-3" rows="4" :maxlength="LIMITS.about" :placeholder="t('publicPage.card.aboutPlaceholder')" />
        </div>

        <label class="flex items-start gap-3">
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">{{ t('publicPage.card.showPrice') }}</span>
            <span class="block text-xs text-muted">
              <template v-if="lessonPrice > 0">{{ t('publicPage.card.showPriceHint') }} <bdi dir="ltr" class="num font-semibold">{{ formatMoney(lessonPrice) }}</bdi></template>
              <template v-else>{{ t('publicPage.card.noPrice') }}</template>
            </span>
          </span>
          <input v-model="form.show_price" type="checkbox" class="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-ink)]" data-testid="public-page-show-price" />
        </label>

        <div class="rounded-xl bg-paper px-3 py-2.5 text-sm text-ink-2">
          <template v-if="shownClasses.length">
            <p class="mb-2">{{ t('publicPage.card.classes') }}</p>
            <div class="flex flex-wrap gap-1.5"><ClassBadge v-for="c in shownClasses" :key="c" :category="c" size="sm" /></div>
          </template>
          <p v-else>{{ t('publicPage.card.noClasses') }}</p>
        </div>

        <button type="submit" class="btn btn-primary btn-block" :disabled="saving || (!!saved && !dirty)" data-testid="public-page-save">
          <Spinner v-if="saving" /><template v-else>{{ saved ? t('publicPage.card.save') : t('publicPage.card.create') }}</template>
        </button>
      </form>
    </template>
  </section>
</template>

<style scoped>
.knob { transition: inset-inline-end 180ms var(--ease-out-soft); }
.ghost-light { background: rgb(255 255 255 / 0.1); color: #fff; }
.ghost-light:hover { background: rgb(255 255 255 / 0.15); }
/* Long labels (Russian, a 40-letter address) wrap instead of being cut. */
.wrap { white-space: normal; height: auto; padding-block: 0.5rem; line-height: 1.2; text-align: center; overflow-wrap: anywhere; }
.qr { width: 6.5rem; height: 6.5rem; border-radius: 0.875rem; background: #fff; }
.slug:focus-within { border-color: var(--color-ink); box-shadow: 0 0 0 4px rgb(11 13 18 / 0.08); }
.slug.invalid { border-color: var(--color-danger); }
@media (prefers-reduced-motion: reduce) { .knob { transition: none; } }
</style>
