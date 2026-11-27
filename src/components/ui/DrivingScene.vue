<script setup lang="ts">
// The login hero: a learner car (ל on the roof) drives the road once and parks in the bay.
// SMIL animateMotion runs on iOS Safari too; with reduced motion we jump straight to "parked".
import { onMounted, ref } from 'vue'

const svg = ref<SVGSVGElement | null>(null)
const ROAD = 'M460 176 C 350 176 322 98 240 82 S 168 58 118 58'
const DURATION = 3

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches && svg.value) {
    svg.value.pauseAnimations()
    svg.value.setCurrentTime(DURATION + 1)
  }
})
</script>

<template>
  <svg ref="svg" viewBox="0 0 390 210" class="block h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="beam" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="#fff3b0" stop-opacity="0.55" />
        <stop offset="1" stop-color="#fff3b0" stop-opacity="0" />
      </linearGradient>
    </defs>
    <!-- road: curb, asphalt, then the yellow lane line that rolls while the car moves -->
    <path :d="ROAD" fill="none" stroke="#2a313d" stroke-width="66" stroke-linecap="round" />
    <path :d="ROAD" fill="none" stroke="#181d25" stroke-width="58" stroke-linecap="round" />
    <path :d="ROAD" fill="none" stroke="#ffd43b" stroke-width="3" stroke-dasharray="14 12" stroke-linecap="round">
      <animate attributeName="stroke-dashoffset" from="0" to="-130" :dur="`${DURATION}s`" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.2 1" />
    </path>

    <!-- parking bay at the end of the lesson -->
    <g stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.9">
      <path d="M92 34 H 152" />
      <path d="M92 82 H 152" />
      <path d="M92 34 V 82" />
    </g>

    <!-- slalom cones -->
    <g>
      <circle cx="318" cy="96" r="7" fill="#e8a93a" />
      <circle cx="318" cy="96" r="3" fill="#f6f4ef" />
      <circle cx="232" cy="132" r="7" fill="#e8a93a" />
      <circle cx="232" cy="132" r="3" fill="#f6f4ef" />
    </g>

    <!-- the car, drawn nose-forward along +x so rotate="auto" follows the road -->
    <g>
      <animateMotion :path="ROAD" :dur="`${DURATION}s`" fill="freeze" rotate="auto" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.2 1" />
      <path d="M18 -9 L 78 -30 Q 86 0 78 30 L 18 9 Z" fill="url(#beam)" class="beam" />
      <ellipse cx="0" cy="2" rx="22" ry="12" fill="#000" opacity="0.35" />
      <rect x="-20" y="-11" width="40" height="22" rx="7" fill="#ffffff" />
      <rect x="5" y="-9" width="8" height="18" rx="2.5" fill="#9cc9b9" />
      <rect x="-16" y="-8" width="5" height="16" rx="2" fill="#9cc9b9" />
      <rect x="-8.5" y="-6" width="11" height="12" rx="2" fill="#ffd43b" stroke="#0b0d12" stroke-width="0.8" />
      <path d="M-5.3 -3.4V-0.2H-1.6C-0.3 -0.2 0.2 0.6 0 1.6C-0.2 2.6 -1 3.6 -2.6 4.4" fill="none" stroke="#0b0d12" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" transform="rotate(180 -3 0.5)" />
      <circle cx="19" cy="-7" r="1.8" fill="#fff6cf" />
      <circle cx="19" cy="7" r="1.8" fill="#fff6cf" />
    </g>
  </svg>
</template>

<style scoped>
/* The beams brighten as the car arrives, then settle once it parks. */
.beam { animation: beam 3s ease-out both; }
@keyframes beam { 0% { opacity: 0.4; } 70% { opacity: 1; } 100% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) { .beam { animation: none; opacity: 0.55; } }
</style>
