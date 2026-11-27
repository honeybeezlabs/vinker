<script setup lang="ts">
// "Try it with sample students": loads four sample students (car and motorcycle) with lessons,
// money and a note, then refreshes every instructor screen. A second load is refused by the database.
import { ref } from 'vue'
import { FlaskConical } from '@lucide/vue'
import { t } from '@/i18n'
import { loadDemoData } from '@/lib/startData'
import { errorCode, humanError } from '@/lib/errors'
import { invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'

withDefaults(defineProps<{ variant?: 'plate' | 'secondary' | 'ghost' | 'dark'; block?: boolean }>(), { variant: 'secondary', block: false })
const emit = defineEmits<{ loaded: [] }>()
const toast = useToast()
const busy = ref(false)

async function load() {
  if (busy.value) return
  busy.value = true
  try {
    await loadDemoData()
    toast.success(t('start.demo.loaded'))
  } catch (e) {
    if (errorCode(e) !== 'demo_exists') { toast.error(humanError(e)); return }
    toast.info(t('start.demo.exists'))
  } finally {
    busy.value = false
  }
  invalidate('i:')
  emit('loaded')
}
</script>

<template>
  <button
    type="button" class="btn btn-sm"
    :class="[{ 'btn-block': block, 'btn-plate': variant === 'plate', 'btn-secondary': variant === 'secondary', 'btn-ghost': variant === 'ghost', 'dark-btn': variant === 'dark' }]"
    :disabled="busy" data-testid="demo-load" @click="load"
  >
    <Spinner v-if="busy" />
    <FlaskConical v-else :size="16" />
    {{ t('start.demo.try') }}
  </button>
</template>

<style scoped>
.dark-btn { background: rgb(255 255 255 / 0.1); color: #fff; }
.dark-btn:hover { background: rgb(255 255 255 / 0.16); }
</style>
