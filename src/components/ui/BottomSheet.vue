<script setup lang="ts">
// The one modal shape in the app. Drag the top strip down (or flick) to close; Escape and the X work too.
// Focus moves into the sheet when it opens and back to the opener when it closes.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { t } from '@/i18n'

const props = defineProps<{ open: boolean; title?: string }>()
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement | null>(null)
const dragY = ref(0)
const dragging = ref(false)
let startY = 0
let startT = 0
let opener: Element | null = null

function onDown(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button')) return
  dragging.value = true
  startY = e.clientY
  startT = performance.now()
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function onMove(e: PointerEvent) {
  if (dragging.value) dragY.value = Math.max(0, e.clientY - startY)
}
function onUp() {
  if (!dragging.value) return
  const velocity = dragY.value / Math.max(1, performance.now() - startT)
  dragging.value = false
  if (dragY.value > 110 || (dragY.value > 30 && velocity > 0.6)) emit('close')
  else dragY.value = 0
}
const panelStyle = computed(() => ({
  transform: dragY.value ? `translateY(${dragY.value}px)` : undefined,
  transition: dragging.value ? 'none' : undefined,
}))

const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') emit('close') }
watch(() => props.open, async (open) => {
  document.body.style.overflow = open ? 'hidden' : ''
  if (open) {
    opener = document.activeElement
    dragY.value = 0
    window.addEventListener('keydown', onKey)
    await nextTick()
    panel.value?.querySelector<HTMLElement>('input, select, textarea, [autofocus]')?.focus({ preventScroll: true })
  } else {
    window.removeEventListener('keydown', onKey)
    ;(opener as HTMLElement | null)?.focus?.({ preventScroll: true })
  }
})
onUnmounted(() => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) })
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open" class="fixed inset-0 z-40" role="dialog" aria-modal="true" :aria-label="title">
        <div class="sheet-backdrop absolute inset-0 bg-asphalt/45 backdrop-blur-[2px]" :style="{ opacity: dragY ? Math.max(0.2, 1 - dragY / 400) : undefined }" @click="emit('close')" />
        <div ref="panel" class="sheet-panel absolute inset-x-0 bottom-0 mx-auto max-w-lg rounded-t-[1.75rem] bg-surface" :style="[panelStyle, { paddingBottom: 'env(safe-area-inset-bottom)', boxShadow: '0 -20px 60px -20px rgb(20 32 28 / 0.4)' }]">
          <div class="cursor-grab touch-none select-none px-5 pt-2.5" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
            <div class="mx-auto h-1.5 w-10 rounded-full bg-line-2" />
            <div class="flex min-h-11 items-center pt-1">
              <h2 v-if="title" class="h2 flex-1">{{ title }}</h2>
              <button type="button" class="btn btn-ghost btn-icon -me-2 ms-auto" :aria-label="t('common.actions.close')" @click="emit('close')"><X :size="20" /></button>
            </div>
          </div>
          <div class="px-5 pb-5 pt-1">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sheet-panel { transition: transform 360ms var(--ease-out-soft); }
.sheet-enter-active .sheet-backdrop, .sheet-leave-active .sheet-backdrop { transition: opacity 240ms; }
.sheet-leave-active .sheet-panel { transition: transform 240ms ease-in; }
.sheet-enter-from .sheet-panel, .sheet-leave-to .sheet-panel { transform: translateY(100%); }
.sheet-enter-from .sheet-backdrop, .sheet-leave-to .sheet-backdrop { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .sheet-panel { transition: none; } }
</style>
