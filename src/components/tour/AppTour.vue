<script setup lang="ts">
// The welcome tour over the live app. It drives the real router from stop to stop and lights the
// tab each stop is about: a yellow ring cut out of a dim veil, gliding from tab to tab. The step
// lamps along the card blink like an indicator on the current stop. Mounted once in App.vue (the
// layouts are re-keyed on every route change, so a tour inside one would restart at each stop).
// Starts by itself once per person (tour_seen_at on the profile) on their home screen, after the opening screen.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, ChevronRight, X } from '@lucide/vue'
import { isRtl, t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { TOUR_STOPS, endTour, markTourSeen, mayAutoStart, startTour, tour } from '@/lib/tour'
import AppLogo from '@/components/ui/AppLogo.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const stops = computed(() => TOUR_STOPS[tour.role])
const stop = computed(() => stops.value[tour.step])
const last = computed(() => tour.step === stops.value.length - 1)
const base = computed(() => `tour.${tour.role}.${stop.value?.id}`)

// The lit target, in viewport pixels; null for a centred card.
const ring = ref<{ top: number; left: number; width: number; height: number } | null>(null)
const vh = ref(typeof window !== 'undefined' ? window.innerHeight : 800)
const primary = ref<HTMLButtonElement | null>(null)
const PAD = 6

function measure() {
  vh.value = window.innerHeight
  const id = stop.value?.target
  const el = id ? document.querySelector<HTMLElement>(`[data-tour="${id}"]`) : null
  if (!el) { ring.value = null; return }
  const r = el.getBoundingClientRect()
  ring.value = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
}

// Route transitions take ~280ms and the dock may still be settling: follow the target for a moment.
let raf = 0
function follow(ms = 1200) {
  cancelAnimationFrame(raf)
  const until = performance.now() + ms
  const tick = () => { measure(); if (performance.now() < until) raf = requestAnimationFrame(tick) }
  tick()
}

async function show() {
  if (!tour.active || !stop.value) return
  if (route.path !== stop.value.route) await router.push(stop.value.route).catch(() => undefined)
  await nextTick()
  follow()
  primary.value?.focus({ preventScroll: true })
}

// The card sits above a target in the lower half of the screen (the dock), below one higher up.
const cardStyle = computed(() => {
  const r = ring.value
  if (!r) return { top: '50%', transform: 'translateY(-50%)' }
  return r.top > vh.value / 2 ? { bottom: `${vh.value - r.top + 14}px` } : { top: `${r.top + r.height + 14}px` }
})
const ringStyle = computed(() => {
  const r = ring.value
  return r ? { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` } : {}
})

function finish() {
  void markTourSeen(auth.profile).catch(() => undefined)
  const back = tour.origin
  endTour()
  if (back && back !== route.path) router.push(back).catch(() => undefined)
}
function next() { if (last.value) finish(); else tour.step++ }
function prev() { if (tour.step > 0) tour.step-- }

function onKey(e: KeyboardEvent) {
  if (!tour.active) return
  if (e.key === 'Escape') { e.preventDefault(); finish() }
  // Arrows follow the reading direction: "forward" is left in Hebrew and Arabic.
  else if (e.key === (isRtl.value ? 'ArrowLeft' : 'ArrowRight')) next()
  else if (e.key === (isRtl.value ? 'ArrowRight' : 'ArrowLeft')) prev()
}

watch(() => [tour.active, tour.step, tour.role], show)
watch(() => route.fullPath, () => { if (tour.active) follow(500) })

// Once per person, on their home screen, after the opening screen has gone.
let autoTimer = 0
function maybeAutoStart() {
  clearTimeout(autoTimer)
  const home = route.name === 'i-home' ? 'instructor' : route.name === 's-home' ? 'student' : null
  if (!home || tour.active || auth.acting || !auth.userId || !mayAutoStart(auth.profile)) return
  autoTimer = window.setTimeout(function wait() {
    if (route.name !== (home === 'instructor' ? 'i-home' : 's-home') || tour.active) return
    if (document.querySelector('[data-testid="splash"]')) { autoTimer = window.setTimeout(wait, 300); return }
    startTour(home)
  }, 900)
}
watch(() => [route.name, auth.userId, auth.profile?.id], maybeAutoStart)

const onResize = () => { if (tour.active) measure() }
onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKey)
  maybeAutoStart()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKey)
  cancelAnimationFrame(raf)
  clearTimeout(autoTimer)
})
</script>

<template>
  <Transition name="tour">
    <div v-if="tour.active && stop" class="fixed inset-0 z-[90]" data-testid="tour">
      <!-- The veil: a ring with a page-sized shadow lights one target; a plain veil for a centred card. -->
      <div v-if="ring" class="spot" :style="ringStyle" aria-hidden="true" />
      <div v-else class="veil absolute inset-0" aria-hidden="true" />

      <section
        class="card-t night fixed inset-x-4 mx-auto max-w-sm rounded-[1.5rem] p-5"
        :style="cardStyle" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text"
        data-testid="tour-card"
      >
        <Transition name="stop" mode="out-in">
          <div :key="`${tour.role}-${tour.step}`" aria-live="polite">
            <!-- Hello and goodbye: the mark signals, like pulling out and pulling in. -->
            <AppLogo v-if="!stop.target" :size="40" draw class="mb-3" />
            <p class="text-xs font-semibold tracking-wide text-plate" data-testid="tour-count">{{ t('tour.count', { n: tour.step + 1, total: stops.length }) }}</p>
            <h2 id="tour-title" class="mt-1 text-xl font-bold leading-tight text-white">{{ t(`${base}.title`) }}</h2>
            <p id="tour-text" class="mt-2 leading-relaxed text-white/75">{{ t(`${base}.text`) }}</p>
          </div>
        </Transition>

        <div class="mt-5 flex items-center gap-3">
          <!-- Step lamps: done steps stay lit, the current one signals. -->
          <ol class="flex flex-1 items-center gap-1.5" :aria-label="t('tour.progress')">
            <li v-for="(s, i) in stops" :key="s.id" class="lamp" :class="{ lit: i < tour.step, now: i === tour.step }" />
          </ol>
          <button v-if="tour.step > 0" type="button" class="nav-btn" :aria-label="t('tour.back')" data-testid="tour-back" @click="prev">
            <component :is="isRtl ? ChevronRight : ChevronLeft" :size="20" />
          </button>
          <button ref="primary" type="button" class="btn btn-sm go" data-testid="tour-next" @click="next">
            {{ last ? t('tour.finish') : tour.step === 0 ? t('tour.start') : t('tour.next') }}
          </button>
        </div>

        <button v-if="!last" type="button" class="skip absolute top-3 end-3" :aria-label="t('tour.skip')" data-testid="tour-skip" @click="finish">
          <X :size="18" />
        </button>
      </section>
    </div>
  </Transition>
</template>

<style scoped>
.veil { background: rgb(9 11 16 / 0.62); }
.spot {
  position: fixed; border-radius: 1.25rem; pointer-events: none;
  box-shadow: 0 0 0 3px var(--color-plate), 0 0 0 9999px rgb(9 11 16 / 0.62);
  transition: top 420ms var(--ease-out-soft), left 420ms var(--ease-out-soft), width 420ms var(--ease-out-soft), height 420ms var(--ease-out-soft);
}
/* The ring breathes: a soft yellow halo pulsing outward, so the eye finds it at once. */
.spot::after {
  content: ''; position: absolute; inset: -3px; border-radius: inherit;
  box-shadow: 0 0 0 0 rgb(255 212 59 / 0.55); animation: halo 1.4s var(--ease-out-soft) infinite;
}
.card-t { box-shadow: var(--shadow-ink), 0 0 0 1px rgb(255 255 255 / 0.12), inset 0 1px 0 rgb(255 255 255 / 0.1); transition: top 420ms var(--ease-out-soft), bottom 420ms var(--ease-out-soft); }
.skip { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 999px; color: rgb(255 255 255 / 0.55); }
.skip:hover { color: #fff; background: rgb(255 255 255 / 0.08); }
.nav-btn { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 999px; color: #fff; background: rgb(255 255 255 / 0.08); }
.nav-btn:hover { background: rgb(255 255 255 / 0.14); }
.go { background: var(--color-plate); color: var(--color-ink); box-shadow: 0 6px 16px -6px rgb(255 212 59 / 0.6); }
.go:hover { background: var(--color-plate-2); }
.lamp { width: 0.5rem; height: 0.5rem; border-radius: 999px; background: rgb(255 255 255 / 0.16); transition: background 240ms, width 240ms var(--ease-spring); }
.lamp.lit { background: rgb(255 212 59 / 0.55); }
/* The current stop signals in a real indicator rhythm (about 0.35s on, 0.35s off). */
.lamp.now { width: 1.25rem; background: var(--color-plate); animation: signal 700ms steps(1, end) infinite; }
@keyframes signal { 0% { opacity: 1; } 50% { opacity: 0.25; } }
@keyframes halo { 0% { box-shadow: 0 0 0 0 rgb(255 212 59 / 0.55); } 100% { box-shadow: 0 0 0 14px rgb(255 212 59 / 0); } }

.tour-enter-active, .tour-leave-active { transition: opacity 260ms var(--ease-out-soft); }
.tour-enter-from, .tour-leave-to { opacity: 0; }
.stop-enter-active { transition: opacity 240ms var(--ease-out-soft), transform 240ms var(--ease-out-soft); }
.stop-leave-active { transition: opacity 120ms; }
.stop-enter-from { opacity: 0; transform: translateY(6px); }
.stop-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .spot, .card-t { transition: none; }
  .spot::after, .lamp.now { animation: none; }
  .stop-enter-active { transition: opacity 120ms; }
  .stop-enter-from { transform: none; }
}
</style>
