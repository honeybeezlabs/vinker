<script setup lang="ts">
// The instructor's public join page, /t/:slug. Signed-out friendly: anyone with the link (a
// WhatsApp status, an Instagram bio, the QR sticker on the vehicle) sees who teaches, which
// licence classes, the price if shown, and leaves a name and phone. The request lands in the
// instructor's roster. The page opens like the app does: the mark signals three times and the
// class board answers each blink. Language follows the device (hege:locale), `?lang=ar|ru|he`
// overrides it, and a small switch changes it on the spot.
import { computed, nextTick, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, Check, MapPin, BadgeCheck, Send } from '@lucide/vue'
import { LOCALES, LOCALE_NAMES, locale, setLocale, t, type Locale } from '@/i18n'
import { CATEGORY_KEYS, CATEGORY_NAMES, LICENCE_CATEGORIES, formatMoney } from '@/lib/domain'
import { formatIsraeliPhone, normalizeIsraeliPhone } from '@/lib/phone'
import { errorCode, humanError } from '@/lib/errors'
import { myPageBySlug, publicPage, requestToJoin, type PublicPage } from '@/lib/publicPage'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'
import Spinner from '@/components/ui/Spinner.vue'

const route = useRoute()
const auth = useAuthStore()
const slug = computed(() => String(route.params.slug ?? '').toLowerCase())

type State = 'loading' | 'ready' | 'unavailable' | 'disabled' | 'error'
const state = ref<State>('loading')
const page = ref<PublicPage | null>(null)

// ?lang= picks the language for a shared link ("send my page in Arabic").
const qLang = String(route.query.lang ?? '')
if ((LOCALES as readonly string[]).includes(qLang)) setLocale(qLang as Locale)

async function load() {
  state.value = 'loading'
  try {
    const p = await publicPage(slug.value)
    if (p) { page.value = p; resetForm(p); state.value = 'ready'; return }
    // Nothing public. If it is my own page, it is switched off: say so and point to the switch.
    if (auth.role === 'instructor' && auth.userId) {
      const mine = await myPageBySlug(auth.userId, slug.value).catch(() => null)
      if (mine && !mine.enabled) { state.value = 'disabled'; return }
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
const eyebrow = computed(() => page.value?.business_name?.trim() || t('publicPage.page.role'))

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
  <div class="min-h-dvh bg-paper">
    <!-- the language switch and the mark, on every state -->
    <header class="night hero relative overflow-hidden" :class="state === 'ready' ? 'pb-14' : 'pb-10'">
      <div class="mx-auto max-w-lg px-6" style="padding-top: max(1rem, env(safe-area-inset-top))">
        <div class="flex min-h-11 items-center justify-between gap-3">
          <span class="flex items-center gap-2">
            <AppLogo :size="30" :draw="state === 'ready'" class="logo" />
            <span class="text-[0.9375rem] font-bold tracking-tight text-white/90">{{ t('common.appName') }}</span>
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
            <div class="dim h-[4.5rem] w-[4.5rem] rounded-[1.05rem]" />
            <div class="grid flex-1 gap-2"><div class="dim h-3 w-24 rounded-full" /><div class="dim h-8 w-48 rounded-xl" /></div>
          </div>
          <div class="dim mt-6 h-4 w-11/12 rounded-full" />
          <div class="mt-7 grid grid-cols-3 gap-2"><div class="dim h-16 rounded-2xl" /><div class="dim h-16 rounded-2xl" /><div class="dim h-16 rounded-2xl" /></div>
        </div>

        <!-- the instructor -->
        <template v-else-if="state === 'ready' && page">
          <div class="mt-8 flex items-end gap-4">
            <span class="plate" aria-hidden="true"><span>{{ initials }}</span></span>
            <div class="fade-up min-w-0 flex-1">
              <p class="clamp-2 text-[0.8125rem] font-semibold text-plate">{{ eyebrow }}</p>
              <h1 class="display mt-1 text-balance" data-testid="page-name">{{ page.name }}</h1>
            </div>
          </div>
          <p v-if="page.registry" class="fade-up-2 mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white" data-testid="page-registry">
            <BadgeCheck :size="16" class="shrink-0 text-plate" aria-hidden="true" />
            {{ page.registry.status === 'verified' ? t('registry.badgeVerified') : t('registry.badgeLinked') }} · {{ page.registry.school }}
          </p>
          <p v-if="page.headline" class="fade-up-2 mt-5 text-pretty text-[1.125rem] leading-snug text-white/85">{{ page.headline }}</p>
          <p v-if="page.area" class="fade-up-2 mt-3 flex items-start gap-1.5 text-sm text-white/65">
            <MapPin :size="16" class="mt-0.5 shrink-0 text-plate" aria-hidden="true" />
            <span><span class="sr-only">{{ t('publicPage.page.area') }}: </span>{{ page.area }}</span>
          </p>

          <section v-if="classes.length" class="mt-7" aria-labelledby="classes-title">
            <h2 id="classes-title" class="mb-2.5 text-xs font-semibold text-white/55">{{ t('publicPage.page.classesTitle') }}</h2>
            <ul class="board" data-testid="page-classes">
              <li v-for="(c, i) in classes" :key="c" class="cell" :style="{ '--i': i }">
                <span class="cell-code num" dir="ltr">{{ code(c) }}</span>
                <span class="cell-name clamp-2">{{ CATEGORY_NAMES[c] }}</span>
              </li>
            </ul>
          </section>

          <dl v-if="price || minutes" class="facts fade-up-3 mt-6">
            <div v-if="price" class="fact">
              <dt>{{ t('publicPage.page.price') }}</dt>
              <dd class="num" data-testid="page-price"><bdi dir="ltr">{{ price }}</bdi></dd>
            </div>
            <div v-if="minutes" class="fact">
              <dt>{{ t('publicPage.page.length') }}</dt>
              <dd class="num">{{ t('common.minutesShort', { n: minutes }) }}</dd>
            </div>
          </dl>

          <a v-if="!sent" href="#join" class="btn btn-plate btn-lg btn-block fade-up-4 mt-7 h-auto whitespace-normal py-3 text-center leading-tight" @click.prevent="toForm">
            {{ t('publicPage.page.cta', { name: firstName }) }}<ArrowDown :size="18" aria-hidden="true" />
          </a>
        </template>

        <!-- nothing to show -->
        <div v-else class="fade-up pt-12">
          <h1 class="h1 text-balance">{{ t(`publicPage.page.${state}.title`) }}</h1>
          <p class="mt-3 text-pretty text-[1.0625rem] leading-relaxed text-white/75">{{ t(`publicPage.page.${state}.body`) }}</p>
          <button v-if="state === 'error'" type="button" class="btn btn-plate mt-7" @click="load">{{ t('common.actions.retry') }}</button>
          <RouterLink v-else-if="state === 'disabled'" to="/i/settings" class="btn btn-plate mt-7">{{ t('publicPage.page.disabled.cta') }}</RouterLink>
        </div>
      </div>
    </header>

    <main v-if="state === 'ready' && page" class="sheet relative mx-auto max-w-lg px-5 pt-6" style="padding-bottom: calc(2rem + env(safe-area-inset-bottom))">
      <section v-if="page.about" class="card fade-up mb-4 p-5" aria-labelledby="about-title">
        <h2 id="about-title" class="eyebrow mb-2">{{ t('publicPage.page.about') }}</h2>
        <p class="whitespace-pre-line text-pretty leading-relaxed text-ink-2" style="overflow-wrap: anywhere">{{ page.about }}</p>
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
/* The board lights class by class after the plate lands; then it answers the mark's three blinks. */
.hero {
  --t0: 260ms;
  --step: 120ms;
  --land: 1250ms;
}
.logo { --blink-delay: var(--land); }

.langs { display: inline-flex; gap: 0.125rem; padding: 0.1875rem; border-radius: 999px; background: rgb(255 255 255 / 0.07); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.lang {
  min-height: 2rem; padding-inline: 0.625rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; color: rgb(255 255 255 / 0.7);
  transition: background-color var(--dur-fast), color var(--dur-fast);
}
.lang:hover { color: #fff; }
.lang[aria-pressed='true'] { background: var(--color-plate); color: var(--color-ink); }

.dim { background: rgb(255 255 255 / 0.07); animation: breathe 1.4s ease-in-out infinite alternate; }
@keyframes breathe { to { background: rgb(255 255 255 / 0.12); } }

/* The instructor's initials on a learner plate, flipped into place like the opening scene's leaves. */
.plate {
  position: relative; display: grid; place-items: center; flex-shrink: 0; width: 4.5rem; aspect-ratio: 1;
  border-radius: 23.4%; background: var(--color-plate); color: var(--color-ink);
  font-size: 1.75rem; font-weight: 800; letter-spacing: -0.03em; line-height: 1;
  box-shadow: 0 14px 30px -14px rgb(245 194 17 / 0.7);
  transform-origin: 50% 0; animation: flap 420ms var(--ease-out-soft) 120ms both;
}
.plate::after { content: ''; position: absolute; inset: 7.4%; border-radius: 16.4%; border: 2px solid #14201c; pointer-events: none; }
@keyframes flap {
  0% { opacity: 0; transform: perspective(420px) rotateX(-96deg); filter: brightness(0.7); }
  100% { opacity: 1; transform: none; filter: none; }
}

.board { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.75rem, 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.cell {
  display: grid; align-content: center; justify-items: center; gap: 0.3rem; min-height: 4.25rem; padding: 0.55rem 0.4rem;
  border-radius: 0.875rem; text-align: center; color: #fff;
  background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12);
  animation:
    light 1100ms var(--ease-out-soft) calc(var(--t0) + var(--i) * var(--step)) both,
    echo 700ms linear var(--land) 3;
}
.cell-code { font-size: 1.375rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
.cell-name { font-size: 0.6875rem; font-weight: 500; line-height: 1.2; color: rgb(255 255 255 / 0.62); }
@keyframes light {
  0% { color: rgb(255 255 255 / 0.26); background: rgb(255 255 255 / 0.025); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); }
  12% { color: var(--color-ink); background: var(--color-plate); box-shadow: inset 0 0 0 1px var(--color-plate-2), 0 0 22px -2px rgb(255 212 59 / 0.55); }
  100% { color: #fff; background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
}
@keyframes echo {
  0%, 57%, 100% { box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
  7%, 50% { box-shadow: inset 0 0 0 1px rgb(255 212 59 / 0.55); }
}
.cell-code { animation: echo-code 700ms linear var(--land) 3; }
@keyframes echo-code { 0%, 57%, 100% { color: #fff; } 7%, 50% { color: var(--color-plate); } }

/* The instrument cluster: price and lesson length as two gauges behind a hairline. */
.facts { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; margin: 0; border-radius: 1.125rem; background: rgb(255 255 255 / 0.05); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.1); }
.fact { padding: 0.875rem 1rem; }
.fact + .fact { border-inline-start: 1px solid rgb(255 255 255 / 0.1); }
.fact dt { font-size: 0.75rem; font-weight: 600; color: rgb(255 255 255 / 0.55); }
.fact dd { margin: 0.2rem 0 0; font-size: 1.625rem; font-weight: 700; line-height: 1.1; text-align: start; }

/* The paper sheet rides up over the night like the app's other public screens. */
.sheet { margin-top: -1.75rem; border-radius: 1.75rem 1.75rem 0 0; background: var(--color-paper); }

.pick { flex-direction: column; gap: 0.3rem; min-height: 4rem; padding-block: 0.6rem; }

.hp { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; inset-inline-start: -9999px; }

.powered { transition: background-color var(--dur-fast), color var(--dur-fast); }
.powered:hover { background: var(--color-paper-2); color: var(--color-ink); }

@media (prefers-reduced-motion: reduce) {
  .plate, .cell, .cell-code, .dim { animation: none; }
  .lang, .powered { transition: none; }
}
</style>
