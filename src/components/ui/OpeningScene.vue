<script setup lang="ts">
// The opening: the licence classes are the hero, because every student is working toward one.
// The board lights up class by class while the plate flips through the same codes and lands on
// the mark, the blinker every one of those vehicles has. The indicator then signals three times
// in a real blinker rhythm and the whole board answers each blink: one signal, every class.
// It plays once, then rests. With reduced motion it opens on the last frame: board lit, mark lit.
import { computed } from 'vue'
import { t } from '@/i18n'
import AppLogo from './AppLogo.vue'

const CLASSES = ['B', 'A2', 'A1', 'A', 'C1', 'C', 'D', '1'] as const
const label = computed(() => t('auth.scene.label', { classes: CLASSES.join(', ') }))
</script>

<template>
  <div class="scene" role="img" :aria-label="label">
    <div class="plate-col" aria-hidden="true">
      <div class="flap">
        <span v-for="(c, i) in CLASSES" :key="c" class="leaf code" :style="{ '--i': i }"><span dir="ltr">{{ c }}</span></span>
        <span class="leaf final" :style="{ '--i': CLASSES.length }"><AppLogo :size="96" draw /></span>
      </div>
      <span class="wordmark">{{ t('common.appName') }}</span>
    </div>
    <ul class="board" aria-hidden="true">
      <li v-for="(c, i) in CLASSES" :key="c" class="cell" :style="{ '--i': i }" dir="ltr">{{ c }}</li>
    </ul>
  </div>
</template>

<style scoped>
.scene {
  --plate: 5.25rem;
  --t0: 300ms;
  --step: 230ms;
  /* The mark lands after the eighth code; its blinker starts once the flap settles. */
  --land: calc(var(--t0) + 8 * var(--step) + 260ms);
  display: grid;
  grid-template-columns: var(--plate) 1fr;
  gap: 1.25rem;
  align-items: stretch;
}
@media (min-width: 400px) { .scene { --plate: 6rem; gap: 1.5rem; } }

.plate-col { display: grid; justify-items: center; gap: 0.5rem; align-content: start; }
.wordmark { font-size: 1.125rem; font-weight: 700; line-height: 1; letter-spacing: -0.01em; color: #fff; }

/* The plate: an empty slot until the first leaf drops into it. (Not `.card`: that is a global class.) */
.flap {
  position: relative; width: var(--plate); aspect-ratio: 1; perspective: 420px;
  border-radius: 23.4%; background: var(--color-asphalt-2);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
}
.leaf {
  position: absolute; inset: 0; display: grid; place-items: center;
  transform-origin: 50% 0; backface-visibility: hidden;
  animation: flap 260ms var(--ease-out-soft) calc(var(--t0) + var(--i) * var(--step)) both;
}
.leaf.code {
  opacity: 0; /* hidden unless the animation runs */
  /* Once the mark covers them, the codes leave, so no yellow fringes its edge. */
  animation:
    flap 260ms var(--ease-out-soft) calc(var(--t0) + var(--i) * var(--step)) both,
    gone 1ms linear var(--land) forwards;
  border-radius: 23.4%; background: var(--color-plate);
  color: var(--color-ink); font-weight: 800; font-size: calc(var(--plate) * 0.4); letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}
.leaf.code::after {
  content: ''; position: absolute; inset: 7.4%; border-radius: 16.4%;
  border: 2px solid #14201c; pointer-events: none;
}
.final { --blink-delay: var(--land); border-radius: 23.4%; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.1); }
.final :deep(svg) { width: 100%; height: 100%; }
@keyframes gone { to { opacity: 0; } }
@keyframes flap {
  0% { opacity: 1; transform: rotateX(-96deg); filter: brightness(0.7); }
  100% { opacity: 1; transform: none; filter: none; }
}

/* The board: eight classes, lit in turn; each flares plate-yellow, then settles lit. */
.board {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(2, 1fr);
  gap: 0.5rem; margin: 0; padding: 0; list-style: none;
}
.cell {
  display: grid; place-items: center; min-height: 2.75rem; border-radius: 0.875rem;
  font-size: 1.25rem; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums;
  color: #fff; background: rgb(255 255 255 / 0.06);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12);
  animation:
    light 1100ms var(--ease-out-soft) calc(var(--t0) + var(--i) * var(--step)) both,
    echo 700ms linear var(--land) 3;
}
@keyframes light {
  0% { color: rgb(255 255 255 / 0.26); background: rgb(255 255 255 / 0.025); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06); }
  12% { color: var(--color-ink); background: var(--color-plate); box-shadow: inset 0 0 0 1px var(--color-plate-2), 0 0 22px -2px rgb(255 212 59 / 0.55); }
  100% { color: #fff; background: rgb(255 255 255 / 0.06); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
}

/* In step with the mark's blinker (same rhythm, same start): each class catches the amber. */
@keyframes echo {
  0%, 57%, 100% { color: #fff; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
  7%, 50% { color: var(--color-plate); box-shadow: inset 0 0 0 1px rgb(255 212 59 / 0.5); }
}

@media (prefers-reduced-motion: reduce) {
  .leaf, .leaf.code, .cell { animation: none; }
}
</style>
