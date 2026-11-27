<script setup lang="ts">
// In the student's file, for a school owner with employees: who teaches this student, and a way
// to move them to another instructor of the team. Future lessons move with the student; the owner
// then follows the student into the diary they landed in.
import { computed, onMounted, ref, watch } from 'vue'
import { ArrowLeftRight } from '@lucide/vue'
import { t } from '@/i18n'
import { errorCode, humanError } from '@/lib/errors'
import { assignStudent } from '@/lib/team'
import type { Student } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { haptics } from '@/composables/useHaptics'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import PlateAvatar from '@/components/ui/PlateAvatar.vue'

const props = defineProps<{ student: Student }>()
const emit = defineEmits<{ changed: [] }>()
const auth = useAuthStore()
const toast = useToast()

onMounted(() => { if (!auth.team.length) void auth.loadTeam().catch(() => undefined) })

const nameOf = (id: string) => {
  const m = auth.team.find((x) => x.instructor_id === id)
  return m ? m.full_name : ''
}
const currentName = computed(() => nameOf(props.student.instructor_id))
const others = computed(() => auth.team.filter((m) => m.instructor_id !== props.student.instructor_id))
const visible = computed(() => auth.isTeamOwner && !!currentName.value)

const pickOpen = ref(false)
const confirmOpen = ref(false)
const target = ref<string>('')
const busy = ref(false)
watch(pickOpen, (open) => { if (open && !others.value.some((m) => m.instructor_id === target.value)) target.value = others.value[0]?.instructor_id ?? '' })
const targetName = computed(() => nameOf(target.value))

function next() {
  if (!target.value) return
  pickOpen.value = false
  confirmOpen.value = true
}

async function move() {
  const to = target.value
  if (!to || busy.value) return
  busy.value = true
  const student = props.student
  const name = targetName.value
  try {
    await assignStudent(student.id, to)
    haptics.confirm()
    confirmOpen.value = false
    toast.success(t('team.assign.done', { student: student.full_name, name }))
    emit('changed')
    // Follow the student: the file now lives in the diary they moved to.
    const file = `/i/students/${student.id}`
    if (to === auth.userId) await auth.stopActing(file)
    else await auth.startActing(to, file)
  } catch (e) {
    toast.error(errorCode(e) === 'slot_taken' ? t('team.assign.slotTaken', { name, student: student.full_name }) : humanError(e))
  } finally { busy.value = false }
}
</script>

<template>
  <section v-if="visible" class="card mb-5 p-4" data-testid="assign-student">
    <div class="flex items-center gap-3">
      <PlateAvatar :name="currentName" :size="40" joined />
      <div class="min-w-0 flex-1">
        <p class="eyebrow">{{ t('team.assign.eyebrow') }}</p>
        <p class="clamp-2 font-bold leading-snug">{{ t('team.assign.current', { student: student.full_name, name: currentName }) }}</p>
      </div>
    </div>
    <button type="button" class="btn btn-secondary btn-sm btn-block mt-3" data-testid="assign-open" @click="pickOpen = true">
      <ArrowLeftRight :size="16" />{{ t('team.assign.action') }}
    </button>
  </section>

  <BottomSheet :open="pickOpen" :title="t('team.assign.sheetTitle')" @close="pickOpen = false">
    <form v-if="others.length" class="grid gap-4" @submit.prevent="next">
      <div class="field">
        <label class="field-label" for="assign-target">{{ t('team.assign.pick') }}</label>
        <select id="assign-target" v-model="target" class="input" data-testid="assign-target">
          <option v-for="m in others" :key="m.instructor_id" :value="m.instructor_id">{{ m.is_me ? `${m.full_name} · ${t('team.me')}` : `${m.full_name} · ${t(`team.roles.${m.role}`)}` }}</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary btn-lg btn-block" :disabled="!target">{{ t('team.assign.next') }}</button>
    </form>
    <p v-else class="text-sm text-muted">{{ t('team.assign.noOthers') }}</p>
  </BottomSheet>

  <ConfirmSheet
    :open="confirmOpen" :title="t('team.assign.confirmTitle', { student: student.full_name, name: targetName })"
    :text="t('team.assign.confirmText', { student: student.full_name, name: targetName, from: currentName })"
    :confirm-label="t('team.assign.confirm')" :busy="busy" @close="confirmOpen = false" @confirm="move"
  />
</template>
