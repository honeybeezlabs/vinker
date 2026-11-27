<script setup lang="ts">
// The fleet. Each vehicle leads with its class, then its plate and the paper that needs attention first.
// In a school, the vehicles other instructors share follow, read-only.
import { computed, ref, watch, watchEffect } from 'vue'
import { Plus, ChevronLeft, Share2 } from '@lucide/vue'
import { t } from '@/i18n'
import { listVehicles } from '@/lib/api'
import { schoolOverview } from '@/lib/platform'
import { humanError } from '@/lib/errors'
import { TRANSMISSIONS, VEHICLE_KINDS } from '@/lib/domain'
import { todayKey } from '@/lib/time'
import { worstDoc } from '@/lib/vehicleDocs'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import VehiclePlate from '@/components/ui/VehiclePlate.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import VehicleFormSheet from '@/components/instructor/VehicleFormSheet.vue'
import VehicleKindIcon from '@/components/instructor/VehicleKindIcon.vue'
import ClassBadge from '@/components/instructor/ClassBadge.vue'

const auth = useAuthStore()
const toast = useToast()
watchEffect(() => { document.title = `${t('vehicles.title')} · ${t('common.appName')}` })
const vehicles = useAsync(() => 'i:vehicles', listVehicles)
const school = useAsync(() => 'i:school', schoolOverview)
const addOpen = ref(false)
const today = todayKey()

// RLS also returns what the school shares; this screen's own list is only mine.
const mine = computed(() => (vehicles.data.value ?? []).filter((v) => v.instructor_id === auth.instructorId))
const fromSchool = computed(() => (school.data.value?.vehicles ?? []).filter((v) => v.owner_id !== auth.instructorId))

watch(() => vehicles.error.value ?? school.error.value, (e) => { if (e) toast.error(humanError(e)) })

function saved() {
  invalidate('i:vehicles')
  invalidate('i:school')
}
</script>

<template>
  <main class="screen">
    <TopBar :title="t('vehicles.title')" back="/i/more">
      <template #end>
        <button type="button" class="btn btn-plate btn-icon" :aria-label="t('vehicles.add')" :title="t('vehicles.add')" @click="addOpen = true"><Plus :size="24" :stroke-width="2.6" /></button>
      </template>
    </TopBar>

    <div v-if="vehicles.loading.value" class="grid gap-3" aria-busy="true"><div class="skeleton h-24" /><div class="skeleton h-24" /></div>
    <div v-else-if="mine.length" class="stagger grid gap-3">
      <RouterLink v-for="v in mine" :key="v.id" :to="`/i/vehicles/${v.id}`" class="card card-press flex min-w-0 items-center gap-4 p-4" :class="{ 'opacity-60': !v.active }">
        <span class="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-asphalt text-plate">
          <VehicleKindIcon :kind="v.kind" :size="26" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="clamp-2 text-lg font-bold leading-tight">{{ v.name }}</span>
          <span class="mt-1.5 flex flex-wrap items-center gap-2">
            <VehiclePlate :plate="v.plate" size="sm" />
            <span class="text-xs font-semibold text-muted">{{ VEHICLE_KINDS[v.kind] }} · {{ TRANSMISSIONS[v.transmission] }}<template v-if="!v.active"> · {{ t('vehicles.inactive') }}</template></span>
          </span>
          <span v-if="worstDoc(v, today) || v.school_id" class="mt-2 flex flex-wrap gap-1.5">
            <span v-if="worstDoc(v, today)" class="tag whitespace-normal" :class="worstDoc(v, today)!.tone === 'expired' ? 'tag-danger' : 'tag-amber'">{{ worstDoc(v, today)!.label }} · {{ worstDoc(v, today)!.text }}</span>
            <span v-if="v.school_id" class="tag tag-info"><Share2 :size="12" />{{ t('vehicles.sharedTag') }}</span>
          </span>
        </span>
        <ClassBadge :category="v.licence_category" />
        <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
      </RouterLink>
    </div>
    <EmptyState v-else :title="t('vehicles.empty.title')" :text="t('vehicles.empty.text')">
      <button type="button" class="btn btn-plate btn-sm" @click="addOpen = true">{{ t('vehicles.add') }}</button>
    </EmptyState>

    <!-- What the school shares from other instructors: usable in my lessons, not mine to edit. -->
    <section v-if="fromSchool.length" class="fade-up-3 mt-8" aria-labelledby="school-fleet">
      <div class="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="school-fleet" class="h2">{{ t('vehicles.school.title') }}</h2>
        <RouterLink to="/i/school" class="text-sm font-bold text-ink-2 underline-offset-4 hover:underline">{{ t('vehicles.school.board') }}</RouterLink>
      </div>
      <p class="mb-3 text-sm text-muted">{{ t('vehicles.school.text', { school: school.data.value?.name ?? '' }) }}</p>
      <ul class="card overflow-hidden">
        <li v-for="v in fromSchool" :key="v.id" class="row">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper-2 text-ink-2"><VehicleKindIcon :kind="v.kind" :size="20" /></span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 font-bold leading-tight">{{ v.name }}</span>
            <span class="mt-1 flex flex-wrap items-center gap-2">
              <VehiclePlate :plate="v.plate" size="sm" />
              <span class="text-xs font-semibold text-muted">{{ t('vehicles.school.owner', { name: v.owner_name }) }}</span>
            </span>
          </span>
          <ClassBadge :category="v.licence_category" size="sm" />
        </li>
      </ul>
    </section>

    <VehicleFormSheet :open="addOpen" @close="addOpen = false" @saved="saved" />
  </main>
</template>
