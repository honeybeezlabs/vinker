<script setup lang="ts">
// The artwork behind a business page's hero when there is no cover photo: each look draws its own
// scene, so a page with nothing but a name still opens on something made for it.
//   night   — a dashboard at night: two gauge arcs and the lit indicator, plate yellow
//   road    — a road running to the horizon, the dashed centre line drawing itself in
//   sunrise — the sun coming up over hills, a road winding toward it
//   paper   — a city map in fine green lines, a route traced across it with a pin
//   track   — a racing line through a bend, red-and-white kerbs, a chequered corner
//   city    — a skyline at night, windows lighting up one by one
import type { PageTemplate } from '@/lib/publicPage'
defineProps<{ template: PageTemplate }>()
</script>

<template>
  <svg class="art" :class="`art-${template}`" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <template v-if="template === 'night'">
      <defs>
        <radialGradient id="glow-n" cx="78%" cy="30%" r="55%"><stop offset="0" stop-color="#ffd43b" stop-opacity="0.22" /><stop offset="1" stop-color="#ffd43b" stop-opacity="0" /></radialGradient>
      </defs>
      <rect width="400" height="260" fill="url(#glow-n)" />
      <linearGradient id="beam-n" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0" /><stop offset="0.5" stop-color="#fff6cf" stop-opacity="0.13" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      <rect class="beam" x="-160" y="-40" width="140" height="360" fill="url(#beam-n)" transform="skewX(-18)" />
      <g fill="none" stroke-linecap="round">
        <path class="arc" d="M230 210 A110 110 0 0 1 450 210" stroke="rgb(255 255 255 / 0.10)" stroke-width="14" />
        <path class="arc lit" d="M230 210 A110 110 0 0 1 395 115" stroke="#ffd43b" stroke-width="14" pathLength="1" />
        <path d="M-60 250 A140 140 0 0 1 220 250" stroke="rgb(255 255 255 / 0.07)" stroke-width="10" />
        <g stroke="rgb(255 255 255 / 0.18)" stroke-width="2">
          <path d="M248 160 l10 6" /><path d="M268 130 l9 8" /><path d="M296 108 l7 9" /><path d="M330 96 l3 11" /><path d="M366 96 l-2 11" />
        </g>
      </g>
      <g class="blink" transform="translate(330 46)"><path d="M0 12 L14 0 V24 Z" fill="#ffd43b" /><path d="M34 12 L20 0 V24 Z" fill="rgb(255 255 255 / 0.18)" /></g>
    </template>

    <template v-else-if="template === 'road'">
      <defs>
        <linearGradient id="sky-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a515c" /><stop offset="1" stop-color="#2a2e35" /></linearGradient>
        <linearGradient id="road-r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f47" /><stop offset="1" stop-color="#17191d" /></linearGradient>
      </defs>
      <rect width="400" height="260" fill="url(#sky-r)" />
      <path d="M0 118 Q100 100 200 112 T400 104 V260 H0 Z" fill="#23272d" opacity="0.8" />
      <path d="M186 112 L214 112 L420 260 L-20 260 Z" fill="url(#road-r)" />
      <path d="M186 112 L-20 260" stroke="rgb(255 255 255 / 0.55)" stroke-width="3" />
      <path d="M214 112 L420 260" stroke="rgb(255 255 255 / 0.55)" stroke-width="3" />
      <path class="lane" d="M200 114 L200 262" stroke="#ffd43b" stroke-width="6" stroke-dasharray="18 16" />
    </template>

    <template v-else-if="template === 'sunrise'">
      <circle class="sun" cx="290" cy="150" r="64" fill="#ffe39a" />
      <circle cx="290" cy="150" r="96" fill="#fff1c7" opacity="0.18" />
      <g class="cloud" fill="#fff" opacity="0.5"><ellipse cx="80" cy="70" rx="34" ry="10" /><ellipse cx="100" cy="62" rx="20" ry="10" /></g>
      <g class="cloud slow" fill="#fff" opacity="0.35"><ellipse cx="210" cy="40" rx="28" ry="8" /><ellipse cx="224" cy="34" rx="16" ry="8" /></g>
      <path d="M0 170 Q90 120 180 160 T400 140 V260 H0 Z" fill="#ff6f6f" opacity="0.55" />
      <path d="M0 200 Q120 160 230 192 T400 178 V260 H0 Z" fill="#c2407a" opacity="0.7" />
      <path class="wind" d="M300 182 C250 200 300 220 220 236 S120 250 110 262" fill="none" stroke="#fff3d6" stroke-width="7" stroke-linecap="round" pathLength="1" />
    </template>

    <template v-else-if="template === 'track'">
      <defs>
        <pattern id="kerb" width="28" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><rect width="14" height="14" fill="#ff3b30" /><rect x="14" width="14" height="14" fill="#f4f4f4" /></pattern>
        <pattern id="flag" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fff" /><rect x="8" y="8" width="8" height="8" fill="#fff" /></pattern>
      </defs>
      <rect width="400" height="260" fill="#161618" />
      <path d="M-20 210 C120 200 180 120 260 90 S420 60 440 40" fill="none" stroke="#2a2a2e" stroke-width="70" />
      <path d="M-20 248 C120 238 190 162 270 132 S420 104 440 86" fill="none" stroke="url(#kerb)" stroke-width="12" />
      <path class="race" d="M-20 210 C120 200 180 120 260 90 S420 60 440 40" fill="none" stroke="#ff3b30" stroke-width="3" stroke-dasharray="1 0" pathLength="1" />
      <g opacity="0.16"><rect x="300" y="150" width="120" height="120" fill="url(#flag)" transform="rotate(-12 360 210)" /></g>
      <g stroke="rgb(255 255 255 / 0.16)" stroke-width="2" stroke-linecap="round"><path class="streak" style="--d: 0" d="M30 60 h70" /><path class="streak" style="--d: 1" d="M10 80 h110" /><path class="streak" style="--d: 2" d="M50 100 h50" /><path class="streak" style="--d: 3" d="M120 40 h60" /></g>
    </template>

    <template v-else-if="template === 'city'">
      <circle cx="236" cy="92" r="18" fill="#dff6ff" opacity="0.85" />
      <circle cx="236" cy="92" r="36" fill="#dff6ff" opacity="0.08" />
      <g fill="#0f2b52"><rect x="0" y="120" width="46" height="140" /><rect x="52" y="90" width="38" height="170" /><rect x="96" y="140" width="54" height="120" /><rect x="156" y="70" width="34" height="190" /><rect x="196" y="110" width="58" height="150" /><rect x="260" y="130" width="40" height="130" /><rect x="306" y="96" width="50" height="164" /><rect x="362" y="150" width="40" height="110" /></g>
      <g fill="#2de0c2">
        <rect class="win" style="--d: 0" x="62" y="104" width="6" height="8" /><rect class="win" style="--d: 1" x="74" y="128" width="6" height="8" />
        <rect class="win" style="--d: 2" x="166" y="86" width="6" height="8" /><rect class="win" style="--d: 3" x="176" y="120" width="6" height="8" />
        <rect class="win" style="--d: 4" x="210" y="126" width="6" height="8" /><rect class="win" style="--d: 5" x="232" y="150" width="6" height="8" />
        <rect class="win" style="--d: 6" x="318" y="112" width="6" height="8" /><rect class="win" style="--d: 7" x="336" y="140" width="6" height="8" />
        <rect class="win" style="--d: 8" x="10" y="140" width="6" height="8" /><rect class="win" style="--d: 9" x="110" y="160" width="6" height="8" />
      </g>
    </template>

    <template v-else>
      <g fill="none" stroke="#12a150" stroke-opacity="0.16" stroke-width="1.2">
        <path d="M-10 40 Q120 70 200 30 T420 60" /><path d="M-10 90 Q140 120 230 80 T420 110" /><path d="M-10 150 Q100 170 210 140 T420 160" />
        <path d="M60 -10 Q80 120 40 270" /><path d="M170 -10 Q150 130 190 270" /><path d="M300 -10 Q330 120 290 270" />
      </g>
      <path class="route" d="M30 220 C110 200 120 120 200 130 S310 70 350 60" fill="none" stroke="#12a150" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 0" pathLength="1" />
      <circle class="car" r="6" fill="#0b0d12" stroke="#fff" stroke-width="2" />
      <g transform="translate(350 60)"><circle r="16" fill="#12a150" opacity="0.15" class="pulse" /><circle r="7" fill="#12a150" /></g>
    </template>
  </svg>
</template>

<style scoped>
.art { position: absolute; inset: 0; width: 100%; height: 100%; }
.lit { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1400ms var(--ease-out-soft) 300ms forwards; }
.blink path:first-child { animation: blink 700ms linear 1500ms 3; }
.lane { animation: lane 1100ms linear infinite; }
.sun { transform-origin: 290px 150px; animation: rise 1600ms var(--ease-out-soft) both; }
.wind { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1600ms var(--ease-out-soft) 500ms forwards; }
.route { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1800ms var(--ease-out-soft) 300ms forwards; }
.race { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1200ms var(--ease-out-soft) 300ms forwards; }
.win { opacity: 0.2; animation: on 500ms ease-out calc(400ms + var(--d) * 140ms) forwards, twinkle calc(2.6s + var(--d) * 0.7s) ease-in-out calc(2.4s + var(--d) * 0.3s) infinite; }
@keyframes twinkle { 0%, 100% { opacity: 0.95; } 50% { opacity: 0.25; } }
@keyframes on { to { opacity: 0.95; } }
.beam { animation: beam 7s ease-in-out 1.2s infinite; }
@keyframes beam { 0% { transform: skewX(-18deg) translateX(0); } 60%, 100% { transform: skewX(-18deg) translateX(720px); } }
.streak { animation: streak 1.6s linear calc(var(--d) * 0.35s) infinite; }
@keyframes streak { from { transform: translateX(-160px); opacity: 0; } 20% { opacity: 1; } to { transform: translateX(480px); opacity: 0; } }
.cloud { animation: drift 26s linear infinite; }
.cloud.slow { animation-duration: 40s; }
@keyframes drift { from { transform: translateX(-140px); } to { transform: translateX(440px); } }
.car { offset-path: path('M30 220 C110 200 120 120 200 130 S310 70 350 60'); offset-rotate: 0deg; animation: travel 6s var(--ease-out-soft) 2s infinite; }
@keyframes travel { from { offset-distance: 0%; } 80%, to { offset-distance: 100%; } }
.pulse { transform-origin: center; transform-box: fill-box; animation: pulse 1800ms ease-out 2000ms infinite; }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes blink { 50% { opacity: 0.15; } }
@keyframes lane { to { stroke-dashoffset: -34; } }
@keyframes rise { from { transform: translateY(46px); opacity: 0.4; } }
@keyframes pulse { from { transform: scale(0.6); opacity: 0.5; } to { transform: scale(2.2); opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .lit, .wind, .route, .race { animation: none; stroke-dashoffset: 0; }
  .win { animation: none; opacity: 0.95; }
  .blink path, .lane, .sun, .pulse, .beam, .streak, .cloud, .car { animation: none; }
  .streak, .beam { opacity: 0; }
}
</style>
