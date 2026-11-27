<script setup lang="ts">
// A person's initials on a small plate. Each name gets its own colour, so a list of students
// reads as people, not as a column of identical yellow squares. Not yet in the app: a dashed blank.
// With a photo URL, the photo fills the same plate; if it fails to load, the initials come back.
import { computed, ref, watch } from 'vue'
const props = defineProps<{ name: string; size?: number; joined?: boolean; photo?: string | null }>()
const initials = computed(() => props.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] ?? '').join(''))
const px = computed(() => props.size ?? 40)
const broken = ref(false)
watch(() => props.photo, () => { broken.value = false })

const PALETTE = [
  ['#e2ebff', '#2f55d4'], ['#fde4e4', '#c4262a'], ['#d2f4df', '#0c7f3e'], ['#fff1c2', '#8a5a00'],
  ['#efe3ff', '#7034d1'], ['#d9f3f7', '#0a6d80'], ['#ffe5d4', '#b44d0c'], ['#e9ebef', '#39404d'],
]
const tone = computed(() => {
  let h = 0
  for (const ch of props.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]!
})
</script>

<template>
  <img
    v-if="photo && !broken" :src="photo" alt="" aria-hidden="true" decoding="async" loading="lazy"
    class="shrink-0 rounded-[30%] bg-paper-2 object-cover" :style="{ width: `${px}px`, height: `${px}px` }"
    data-testid="avatar-photo" @error="broken = true"
  />
  <span
    v-else
    class="grid shrink-0 place-items-center rounded-[30%] font-bold leading-none"
    :class="joined ? '' : 'border-[1.5px] border-dashed border-line-2 bg-paper text-muted'"
    :style="{ width: `${px}px`, height: `${px}px`, fontSize: `${px * 0.36}px`, ...(joined ? { background: tone[0], color: tone[1] } : {}) }"
    aria-hidden="true"
  >{{ initials }}</span>
</template>
