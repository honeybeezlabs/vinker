<script setup lang="ts">
// Adjust a new profile photo before it is saved: drag to move it, pinch / wheel / slider to zoom,
// inside the circle it will be shown in. The image always covers the circle (no empty edges).
// Emits a square JPEG of what the circle shows. Opens over everything, a BottomSheet included,
// and its Escape closes only itself.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Minus, Plus, X } from '@lucide/vue'
import { t } from '@/i18n'

const props = defineProps<{ file: Blob | null }>()
const emit = defineEmits<{ done: [blob: Blob]; cancel: [] }>()

const OUT = 512 // px of the saved square
const MAX_ZOOM = 4
const src = ref('')
const nat = ref({ w: 0, h: 0 })
const zoom = ref(1)
const pos = ref({ x: 0, y: 0 }) // image centre offset from the frame centre, in screen px
const frame = ref<HTMLElement | null>(null)
const size = ref(300) // the frame's side in px, measured on open
const busy = ref(false)
let bitmap: ImageBitmap | null = null
// Declared before the watcher below: it runs immediately and its cleanup clears them.
const pointers = new Map<number, { x: number; y: number }>()
let pinch = 0

const base = computed(() => (nat.value.w && nat.value.h ? size.value / Math.min(nat.value.w, nat.value.h) : 1))
const scale = computed(() => base.value * zoom.value)

/** Keep the image covering the frame: the offset may not exceed the overhang on either axis. */
function clamp(p: { x: number; y: number }) {
  const mx = Math.max(0, (nat.value.w * scale.value - size.value) / 2)
  const my = Math.max(0, (nat.value.h * scale.value - size.value) / 2)
  return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) }
}
function setZoom(z: number) {
  const next = Math.min(MAX_ZOOM, Math.max(1, z))
  // Zoom around the frame centre: the point under it stays under it.
  const k = next / zoom.value
  zoom.value = next
  pos.value = clamp({ x: pos.value.x * k, y: pos.value.y * k })
}

watch(() => props.file, async (file) => {
  cleanup()
  if (!file) return
  zoom.value = 1; pos.value = { x: 0, y: 0 }
  // Listen before decoding: the editor is on screen as soon as there is a file, and an Escape in
  // that moment must close it, not the sheet underneath.
  window.addEventListener('keydown', onKey, true)
  bitmap = await createImageBitmap(file)
  nat.value = { w: bitmap.width, h: bitmap.height }
  src.value = URL.createObjectURL(file)
  requestAnimationFrame(() => { if (frame.value) size.value = frame.value.clientWidth })
}, { immediate: true })

// Pointers: one moves the photo, two pinch to zoom.
function down(e: PointerEvent) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 2) pinch = spread()
}
function move(e: PointerEvent) {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 1) pos.value = clamp({ x: pos.value.x + e.clientX - prev.x, y: pos.value.y + e.clientY - prev.y })
  else if (pointers.size === 2 && pinch) { const d = spread(); setZoom(zoom.value * (d / pinch)); pinch = d }
}
function up(e: PointerEvent) { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0 }
function spread() { const [a, b] = [...pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
function wheel(e: WheelEvent) { e.preventDefault(); setZoom(zoom.value * (e.deltaY < 0 ? 1.08 : 1 / 1.08)) }

// Keyboard: arrows move, + / - zoom, Enter saves, Escape cancels (and stops a sheet underneath).
function onKey(e: KeyboardEvent) {
  const step = 12
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); emit('cancel') }
  else if (moves[e.key] && (e.target as HTMLElement)?.tagName !== 'INPUT') { e.preventDefault(); const [dx, dy] = moves[e.key]!; pos.value = clamp({ x: pos.value.x + dx, y: pos.value.y + dy }) }
  else if (e.key === '+' || e.key === '=') setZoom(zoom.value * 1.15)
  else if (e.key === '-') setZoom(zoom.value / 1.15)
}

/** What the circle shows, as a square JPEG. */
async function save() {
  if (!bitmap || busy.value) return
  busy.value = true
  try {
    const side = size.value / scale.value // source px across the frame
    const sx = nat.value.w / 2 - pos.value.x / scale.value - side / 2
    const sy = nat.value.h / 2 - pos.value.y / scale.value - side / 2
    const out = Math.round(Math.min(OUT, side))
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = out
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out)
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.85))
    emit('done', blob)
  } finally { busy.value = false }
}

function cleanup() {
  window.removeEventListener('keydown', onKey, true)
  if (src.value) URL.revokeObjectURL(src.value)
  src.value = ''
  bitmap?.close(); bitmap = null
  pointers.clear()
}
onBeforeUnmount(cleanup)

const imgStyle = computed(() => ({
  width: `${nat.value.w}px`, height: `${nat.value.h}px`,
  transform: `translate(-50%, -50%) translate(${pos.value.x}px, ${pos.value.y}px) scale(${scale.value})`,
}))
</script>

<template>
  <Teleport to="body">
    <Transition name="crop">
      <div v-if="file" class="night fixed inset-0 z-[95] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="crop-title" data-testid="photo-crop">
        <header class="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <button type="button" class="grid h-10 w-10 place-items-center rounded-full text-white/70 hover:bg-white/10" :aria-label="t('profile.photo.adjust.cancel')" @click="emit('cancel')"><X :size="20" /></button>
          <h2 id="crop-title" class="flex-1 text-lg font-bold text-white">{{ t('profile.photo.adjust.title') }}</h2>
        </header>

        <div class="grid flex-1 place-items-center px-6">
          <div class="grid w-full max-w-[20rem] justify-items-center">
          <div
            ref="frame" class="frame relative aspect-square w-full touch-none select-none overflow-hidden rounded-[1.75rem]"
            tabindex="0" :aria-label="t('profile.photo.adjust.hint')" data-testid="photo-crop-frame"
            @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @wheel="wheel"
          >
            <!-- Physical left/top: the photo's geometry has no reading direction. -->
            <img v-if="src" :src="src" alt="" draggable="false" class="pointer-events-none absolute max-w-none origin-center" :style="[imgStyle, { left: '50%', top: '50%' }]" />
            <!-- The circle the photo will live in; outside it is dimmed, edged with a plate-yellow ring. -->
            <span class="mask pointer-events-none absolute inset-0 rounded-full" aria-hidden="true" />
          </div>
          <p class="mt-4 text-center text-sm text-white/60">{{ t('profile.photo.adjust.hint') }}</p>
          </div>
        </div>

        <footer class="grid gap-4 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <!-- Zoom runs left to right in every language, like the slider in any photo app. -->
          <div class="flex items-center gap-3" dir="ltr">
            <button type="button" class="zoom-btn" :aria-label="t('profile.photo.adjust.zoomOut')" @click="setZoom(zoom / 1.2)"><Minus :size="18" /></button>
            <input
              type="range" class="zoom flex-1" min="1" :max="MAX_ZOOM" step="0.01" :value="zoom" :aria-label="t('profile.photo.adjust.zoom')"
              data-testid="photo-crop-zoom" @input="setZoom(Number(($event.target as HTMLInputElement).value))"
            />
            <button type="button" class="zoom-btn" :aria-label="t('profile.photo.adjust.zoomIn')" @click="setZoom(zoom * 1.2)"><Plus :size="18" /></button>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <button type="button" class="btn btn-block bg-white/10 text-white hover:bg-white/15" @click="emit('cancel')">{{ t('profile.photo.adjust.cancel') }}</button>
            <button type="button" class="btn btn-block btn-plate" :disabled="busy || !src" data-testid="photo-crop-save" @click="save">{{ t('profile.photo.adjust.save') }}</button>
          </div>
        </footer>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.frame { background: rgb(255 255 255 / 0.04); cursor: grab; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.frame:active { cursor: grabbing; }
.frame:focus-visible { outline: 2px solid var(--color-plate); outline-offset: 3px; }
.mask { box-shadow: 0 0 0 2px var(--color-plate), 0 0 0 999px rgb(9 11 16 / 0.6); }
.zoom-btn { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 999px; color: #fff; background: rgb(255 255 255 / 0.08); flex-shrink: 0; }
.zoom-btn:hover { background: rgb(255 255 255 / 0.14); }
.zoom { accent-color: var(--color-plate); height: 2rem; }
.crop-enter-active, .crop-leave-active { transition: opacity 220ms var(--ease-out-soft); }
.crop-enter-from, .crop-leave-to { opacity: 0; }
.crop-enter-active .frame { transition: transform 320ms var(--ease-spring); }
.crop-enter-from .frame { transform: scale(0.94); }
@media (prefers-reduced-motion: reduce) { .crop-enter-active .frame { transition: none; } .crop-enter-from .frame { transform: none; } }
</style>
