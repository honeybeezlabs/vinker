<script setup lang="ts">
// The owner decides what an employed instructor may do in their own app: money, adding students,
// their own settings. Each switch saves at once; the database enforces it (not only this screen).
import { ref, watch } from 'vue'
import { Banknote, UserPlus, SlidersHorizontal } from '@lucide/vue'
import { t } from '@/i18n'
import { PERMISSIONS, setEmployeePermissions, teamPermissions, type Permission, type Permissions } from '@/lib/team'
import { humanError } from '@/lib/errors'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const props = defineProps<{ member: { instructor_id: string; full_name: string } | null }>()
const emit = defineEmits<{ close: [] }>()
const toast = useToast()
const perms = ref<Permissions>({ money: true, students: true, settings: true })
const busy = ref<Permission | null>(null)
const ICONS = { money: Banknote, students: UserPlus, settings: SlidersHorizontal } as const

watch(() => props.member?.instructor_id, async (id) => {
  if (!id) return
  try { perms.value = (await teamPermissions())[id] ?? { money: true, students: true, settings: true } } catch (e) { toast.error(humanError(e)) }
}, { immediate: true })

async function flip(p: Permission) {
  if (!props.member) return
  const next = { ...perms.value, [p]: !perms.value[p] }
  busy.value = p
  try {
    await setEmployeePermissions(props.member.instructor_id, next)
    perms.value = next
    toast.success(t('team.perms.saved', { name: props.member.full_name }))
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
</script>

<template>
  <BottomSheet :open="!!member" :title="t('team.perms.title')" @close="emit('close')">
    <p class="mb-4 text-[0.9375rem] leading-relaxed text-ink-2">{{ t('team.perms.lead', { name: member?.full_name ?? '' }) }}</p>
    <ul class="card divide-y divide-line" data-testid="employee-perms">
      <li v-for="p in PERMISSIONS" :key="p">
        <div class="flex items-center gap-3 p-4">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-paper-2 text-ink-2"><component :is="ICONS[p]" :size="19" /></span>
          <span :id="`perm-${p}-label`" class="min-w-0 flex-1">
            <span class="block font-semibold leading-tight">{{ t(`team.perms.${p}.title`) }}</span>
            <span class="block text-sm text-muted">{{ t(`team.perms.${p}.text`) }}</span>
          </span>
          <button
            type="button" role="switch" class="switch shrink-0" :aria-checked="perms[p]" :aria-labelledby="`perm-${p}-label`"
            :disabled="busy === p" :data-testid="`perm-switch-${p}`" @click="flip(p)"
          >
<span class="knob" />
</button>
        </div>
      </li>
    </ul>
  </BottomSheet>
</template>

<style scoped>
.switch { position: relative; width: 3.25rem; height: 2rem; border-radius: 999px; background: var(--color-line-2); transition: background-color var(--dur); }
.switch[aria-checked='true'] { background: var(--color-brand); }
.switch:disabled { opacity: 0.6; }
.knob { position: absolute; top: 0.25rem; inset-inline-start: 0.25rem; width: 1.5rem; height: 1.5rem; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgb(11 13 18 / 0.25); transition: inset-inline-start var(--dur) var(--ease-spring); }
.switch[aria-checked='true'] .knob { inset-inline-start: 1.5rem; }
@media (prefers-reduced-motion: reduce) { .switch, .knob { transition: none; } }
</style>
