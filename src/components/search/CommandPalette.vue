<script setup lang="ts">
// Find anything in two keystrokes: a student by name or phone (any digits, any format), or a place
// in the app. Arrow keys move, Enter opens, Escape closes. Students load once and stay cached.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search, User, CalendarDays, Banknote, Award, Car, Settings, ChartNoAxesColumn, UsersRound, CornerDownLeft } from '@lucide/vue'
import { t } from '@/i18n'
import { listStudents } from '@/lib/api'
import { STUDENT_STATUS } from '@/lib/domain'
import { useAsync } from '@/composables/useAsync'
import { useAuthStore } from '@/stores/auth'
import { palette } from '@/lib/palette'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'

const router = useRouter()
const auth = useAuthStore()
const q = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const students = useAsync(() => 'i:students', listStudents)

const norm = (s: string) => s.toLowerCase().replace(/[֑-ׇ]/g, '').trim()
const digits = (s: string) => s.replace(/\D/g, '').replace(/^972/, '0')

const places = computed(() => [
  { key: 'calendar', to: '/i/calendar', icon: CalendarDays },
  { key: 'students', to: '/i/students', icon: User },
  { key: 'tests', to: '/i/tests', icon: Award },
  ...(auth.may('money') ? [{ key: 'finance', to: '/i/finance', icon: Banknote }] : []),
  { key: 'vehicles', to: '/i/vehicles', icon: Car },
  { key: 'reports', to: '/i/reports', icon: ChartNoAxesColumn },
  ...(auth.isTeamOwner ? [{ key: 'team', to: '/i/team', icon: UsersRound }] : []),
  { key: 'settings', to: '/i/settings', icon: Settings },
].map((p) => ({ ...p, label: t(`palette.places.${p.key}`) })))

type Item = { id: string; kind: 'student' | 'place'; label: string; hint: string; to: string; icon?: unknown; name?: string }
const items = computed<Item[]>(() => {
  const text = norm(q.value)
  const num = digits(q.value)
  const people = (students.data.value ?? [])
    .filter((s) => !text || norm(s.full_name).includes(text) || (num.length >= 3 && digits(s.phone ?? '').includes(num)))
    .slice(0, text ? 8 : 5)
    .map<Item>((s) => ({ id: s.id, kind: 'student', label: s.full_name, hint: s.licence_category + (s.status !== 'active' ? ` · ${STUDENT_STATUS[s.status as keyof typeof STUDENT_STATUS] ?? s.status}` : ''), to: `/i/students/${s.id}`, name: s.full_name }))
  const go = places.value.filter((p) => !text || norm(p.label).includes(text))
    .map<Item>((p) => ({ id: p.key, kind: 'place', label: p.label, hint: '', to: p.to, icon: p.icon }))
  return [...people, ...go]
})
watch(items, () => { active.value = 0 })

function pick(i: Item | undefined) {
  if (!i) return
  palette.open = false
  router.push(i.to)
}
function onKey(e: KeyboardEvent) {
  if (!palette.open) {
    const typing = e.target instanceof HTMLElement && (e.target.closest('input, textarea, select, [contenteditable]'))
    if (e.key === '/' && !typing) { e.preventDefault(); palette.open = true }
    return
  }
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); palette.open = false }
  else if (e.key === 'ArrowDown') { e.preventDefault(); active.value = Math.min(items.value.length - 1, active.value + 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active.value = Math.max(0, active.value - 1) }
  else if (e.key === 'Enter') { e.preventDefault(); pick(items.value[active.value]) }
}
watch(() => palette.open, async (o) => { if (o) { q.value = ''; await nextTick(); input.value?.focus() } })
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <Teleport to="body">
    <Transition name="pal">
      <div v-if="palette.open" class="fixed inset-0 z-[80] flex items-start justify-center bg-asphalt/50 px-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-[3px]" data-testid="palette" @click.self="palette.open = false">
        <div class="panel mt-2 w-full max-w-lg overflow-hidden rounded-[1.4rem] bg-surface" role="dialog" aria-modal="true" :aria-label="t('palette.title')">
          <label class="flex items-center gap-3 border-b border-line px-4">
            <Search :size="20" class="shrink-0 text-muted" />
            <input
              ref="input" v-model="q" type="text" enterkeyhint="search" autocomplete="off" class="h-14 min-w-0 flex-1 bg-transparent text-[1.0625rem] outline-none" :placeholder="t('palette.placeholder')"
              role="combobox" aria-expanded="true" aria-controls="palette-list" :aria-activedescendant="items[active] ? `pal-${items[active].id}` : undefined" data-testid="palette-input"
            />
            <kbd class="hidden rounded-md border border-line px-1.5 py-0.5 text-xs text-muted sm:block">Esc</kbd>
          </label>
          <ul id="palette-list" class="max-h-[60vh] overflow-y-auto p-2" role="listbox">
            <li v-for="(i, n) in items" :id="`pal-${i.id}`" :key="i.kind + i.id" role="option" :aria-selected="n === active">
              <button type="button" class="row-btn" :class="{ on: n === active }" :data-testid="i.kind === 'student' ? 'palette-student' : 'palette-place'" @mouseenter="active = n" @click="pick(i)">
                <PlateAvatar v-if="i.kind === 'student'" :name="i.name ?? ''" :size="34" />
                <span v-else class="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-xl bg-paper-2 text-ink-2"><component :is="i.icon" :size="17" /></span>
                <span class="min-w-0 flex-1 text-start">
                  <span class="block truncate font-semibold">{{ i.label }}</span>
                  <span v-if="i.hint" class="block truncate text-xs text-muted">{{ i.hint }}</span>
                </span>
                <CornerDownLeft v-if="n === active" :size="16" class="dir-icon shrink-0 text-muted" />
              </button>
            </li>
            <li v-if="!items.length" class="px-3 py-6 text-center text-sm text-muted">{{ t('palette.none') }}</li>
          </ul>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.panel { box-shadow: var(--shadow-ink); }
.row-btn { display: flex; width: 100%; align-items: center; gap: 0.75rem; border-radius: 0.875rem; padding: 0.5rem 0.625rem; }
.row-btn.on { background: var(--color-paper-2); }
.pal-enter-active { transition: opacity 180ms var(--ease-out-soft); }
.pal-enter-active .panel { transition: transform 260ms var(--ease-spring), opacity 200ms; }
.pal-leave-active { transition: opacity 120ms; }
.pal-enter-from, .pal-leave-to { opacity: 0; }
.pal-enter-from .panel { transform: translateY(-10px) scale(0.98); opacity: 0; }
@media (prefers-reduced-motion: reduce) { .pal-enter-active .panel { transition: opacity 120ms; } .pal-enter-from .panel { transform: none; } }
</style>
