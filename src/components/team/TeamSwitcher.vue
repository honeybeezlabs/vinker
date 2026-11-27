<script setup lang="ts">
// Whose diary the owner is running: a compact pill that opens a sheet with "my diary" and each employee.
// Owners only (my_team returns more than me). Picking someone scopes every screen to them.
import { computed, onMounted, ref } from 'vue'
import { Check, ChevronDown, UsersRound, ChevronLeft } from '@lucide/vue'
import { t } from '@/i18n'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'
import Spinner from '@/components/ui/Spinner.vue'

defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{ tone?: 'light' | 'dark'; block?: boolean }>(), { tone: 'light', block: false })
const auth = useAuthStore()
const toast = useToast()
const open = ref(false)
const busy = ref<string | null>(null)

onMounted(() => { if (!auth.team.length) void auth.loadTeam().catch(() => undefined) })

const label = computed(() => (auth.acting ? t('team.switcher.of', { name: auth.actingName }) : t('team.switcher.mine')))
const currentId = computed(() => auth.actingId ?? auth.userId)

async function pick(id: string) {
  if (busy.value) return
  if (id === currentId.value) { open.value = false; return }
  busy.value = id
  try {
    const name = auth.team.find((m) => m.instructor_id === id)?.full_name ?? ''
    if (id === auth.userId) await auth.stopActing()
    else await auth.startActing(id)
    haptics.confirm()
    toast.success(id === auth.userId ? t('team.acting.stopped') : t('team.acting.started', { name }))
    open.value = false
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
</script>

<template>
  <template v-if="auth.isTeamOwner">
    <button
      v-bind="$attrs" type="button" class="switch" :class="[tone === 'dark' ? 'switch-dark' : 'switch-light', { 'switch-acting': auth.acting, 'w-full': block }]"
      :aria-label="`${t('team.switcher.label')}: ${label}`" aria-haspopup="dialog" data-testid="team-switcher" @click="open = true"
    >
      <UsersRound :size="16" class="shrink-0" />
      <span class="min-w-0 flex-1 clamp-2 text-start">{{ label }}</span>
      <ChevronDown :size="16" class="shrink-0 opacity-70" />
    </button>

    <BottomSheet :open="open" :title="t('team.switcher.title')" @close="open = false">
      <p class="mb-4 text-sm leading-relaxed text-ink-2">{{ t('team.switcher.hint') }}</p>
      <ul class="card overflow-hidden" role="listbox" :aria-label="t('team.switcher.label')">
        <li v-for="m in auth.team" :key="m.instructor_id" role="presentation">
          <button
            type="button" role="option" class="row w-full text-start" :aria-selected="m.instructor_id === currentId"
            :data-testid="`team-pick-${m.is_me ? 'me' : m.instructor_id}`" @click="pick(m.instructor_id)"
          >
            <PlateAvatar :name="m.full_name" :size="40" joined />
            <span class="min-w-0 flex-1">
              <span class="clamp-2 font-bold leading-tight">{{ m.is_me ? t('team.switcher.mine') : m.full_name }}</span>
              <span class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <span class="tag" :class="m.is_me ? 'tag-plate' : 'tag-muted'">{{ m.is_me ? t('team.me') : t(`team.roles.${m.role}`) }}</span>
                <span v-if="m.instructor_id === currentId" class="font-semibold text-brand">{{ t('team.switcher.current') }}</span>
              </span>
            </span>
            <Spinner v-if="busy === m.instructor_id" />
            <span v-else-if="m.instructor_id === currentId" class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-plate text-ink"><Check :size="17" :stroke-width="2.6" /></span>
          </button>
        </li>
      </ul>
      <RouterLink to="/i/team" class="btn btn-secondary btn-block mt-3" @click="open = false">
        <UsersRound :size="17" /><span class="clamp-2">{{ t('team.switcher.teamDay') }}</span><ChevronLeft :size="16" class="dir-icon shrink-0" />
      </RouterLink>
    </BottomSheet>
  </template>
</template>

<style scoped>
.switch {
  display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; max-width: 100%;
  padding-inline: 0.75rem; border-radius: 999px; font-size: 0.8125rem; font-weight: 700; line-height: 1.15;
  transition: transform var(--dur-fast) var(--ease-out-soft), background-color var(--dur-fast), border-color var(--dur-fast);
}
.switch:active { transform: scale(0.96); }
.switch-light { background: var(--color-surface); color: var(--color-ink); border: 1.5px solid var(--color-line); }
.switch-light:hover { border-color: var(--color-line-2); }
.switch-dark { background: rgb(255 255 255 / 0.08); color: #fff; border: 1.5px solid rgb(255 255 255 / 0.14); }
.switch-acting { background: var(--color-plate); color: var(--color-ink); border-color: var(--color-plate-2); }
@media (prefers-reduced-motion: reduce) { .switch { transition: none; } }
</style>
