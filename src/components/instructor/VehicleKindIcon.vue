<script setup lang="ts">
// One drawing per kind of vehicle: car, motorcycle, truck, bus, tractor. Never a car by default.
import { computed } from 'vue'
import { BusFront, CarFront, Gauge, Motorbike, Tractor, Truck } from '@lucide/vue'

const props = withDefaults(defineProps<{ kind?: string | null; size?: number }>(), { kind: null, size: 22 })
const ICONS = { car: CarFront, motorcycle: Motorbike, truck: Truck, bus: BusFront, tractor: Tractor } as const
const icon = computed(() => ICONS[props.kind as keyof typeof ICONS] ?? Gauge)
</script>

<template>
  <component :is="icon" :size="size" aria-hidden="true" />
</template>
