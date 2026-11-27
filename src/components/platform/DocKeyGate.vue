<script setup lang="ts">
// Stands in front of documents until this device holds the person's private key:
// first time → make a key and show the recovery code once; new device → enter the code.
import { onMounted, ref } from 'vue'
import { Check, Copy, Download, KeyRound, ShieldCheck } from '@lucide/vue'
import { t } from '@/i18n'
import { isRecoveryCode, keyState, restoreKeys, setUpKeys, type KeyState } from '@/lib/docCrypto'
import { downloadText } from '@/lib/domain'
import { humanError } from '@/lib/errors'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import Spinner from '@/components/ui/Spinner.vue'
import TextField from '@/components/ui/TextField.vue'

defineProps<{ role: 'instructor' | 'student' }>()
const auth = useAuthStore()
const toast = useToast()

const state = ref<KeyState | 'loading'>('loading')
const code = ref<string | null>(null) // set only while the new code is on screen
const saved = ref(false)
const busy = ref(false)
const typed = ref('')
const error = ref<string | null>(null)

onMounted(async () => {
  try { state.value = auth.userId ? await keyState(auth.userId) : 'create' } catch (e) { toast.error(humanError(e)); state.value = 'create' }
})

async function create() {
  if (!auth.userId) return
  busy.value = true
  try { code.value = await setUpKeys(auth.userId) } catch (e) { toast.error(humanError(e)) } finally { busy.value = false }
}
async function copy() {
  if (!code.value) return
  try { await navigator.clipboard.writeText(code.value); toast.success(t('dockeys.code.copied')) } catch { /* the code is on screen to copy by hand */ }
}
function download() {
  if (code.value) downloadText(`${t('dockeys.code.fileName')}.txt`, `${t('common.appName')}\n${code.value}\n`, 'text/plain;charset=utf-8')
}
function finish() { code.value = null; state.value = 'ready' }

async function restore() {
  error.value = null
  if (!isRecoveryCode(typed.value)) { error.value = t('dockeys.restore.format'); return }
  if (!auth.userId) return
  busy.value = true
  try {
    await restoreKeys(auth.userId, typed.value)
    toast.success(t('dockeys.restore.done'))
    state.value = 'ready'
  } catch { error.value = t('dockeys.restore.wrong') } finally { busy.value = false }
}
</script>

<template>
  <div v-if="state === 'loading'" class="card grid gap-3 p-5" aria-busy="true">
    <div class="skeleton h-5 w-1/2" /><div class="skeleton h-4 w-full" /><div class="skeleton h-4 w-3/4" />
    <span class="sr-only">{{ t('dockeys.loading') }}</span>
  </div>

  <!-- the code, shown once -->
  <section v-else-if="code" class="cockpit fade-up p-5" data-testid="dockey-code-panel">
    <p class="relative flex items-center gap-2 text-xs font-bold text-plate"><KeyRound :size="16" />{{ t('dockeys.code.title') }}</p>
    <p class="relative mt-2 text-sm leading-relaxed text-white/75">{{ t('dockeys.code.text') }}</p>
    <p class="code relative mt-4 select-all rounded-2xl bg-white/10 px-4 py-4 text-center text-xl font-bold tracking-wider" dir="ltr" data-testid="dockey-code">{{ code }}</p>
    <p class="relative mt-2 text-xs text-white/55">{{ t('dockeys.code.never') }}</p>
    <div class="relative mt-4 grid grid-cols-2 gap-2">
      <button type="button" class="btn btn-sm bg-white/10 text-white" @click="copy"><Copy :size="16" />{{ t('dockeys.code.copy') }}</button>
      <button type="button" class="btn btn-sm bg-white/10 text-white" @click="download"><Download :size="16" />{{ t('dockeys.code.download') }}</button>
    </div>
    <label class="relative mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-white/10 p-4 text-sm leading-relaxed">
      <input v-model="saved" type="checkbox" class="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-plate)]" data-testid="dockey-saved" />
      <span>{{ t('dockeys.code.saved') }}</span>
    </label>
    <button type="button" class="btn btn-plate btn-lg btn-block relative mt-4" :disabled="!saved" data-testid="dockey-continue" @click="finish">
      <Check :size="18" />{{ t('dockeys.code.continue') }}
    </button>
  </section>

  <!-- first time on this account -->
  <section v-else-if="state === 'create'" class="card fade-up p-5" data-testid="dockey-create">
    <p class="eyebrow flex items-center gap-1.5"><ShieldCheck :size="14" class="text-brand-700" />{{ t('dockeys.create.eyebrow') }}</p>
    <h2 class="h2 mt-1">{{ t('dockeys.create.title') }}</h2>
    <p class="mt-2 text-sm leading-relaxed text-ink-2">{{ t('dockeys.create.text') }}</p>
    <p class="mt-3 rounded-2xl bg-amber-100 p-3 text-sm leading-relaxed text-ink">{{ t('dockeys.create.warn') }}</p>
    <button type="button" class="btn btn-plate btn-lg btn-block mt-4" :disabled="busy" data-testid="dockey-create-submit" @click="create">
      <template v-if="busy"><Spinner />{{ t('dockeys.create.working') }}</template>
      <template v-else><KeyRound :size="18" />{{ t('dockeys.create.submit') }}</template>
    </button>
  </section>

  <!-- the key exists, this device has not got it -->
  <section v-else-if="state === 'restore'" class="card fade-up p-5" data-testid="dockey-restore">
    <p class="eyebrow flex items-center gap-1.5"><KeyRound :size="14" />{{ t('dockeys.restore.eyebrow') }}</p>
    <h2 class="h2 mt-1">{{ t('dockeys.restore.title') }}</h2>
    <p class="mt-2 text-sm leading-relaxed text-ink-2">{{ t('dockeys.restore.text') }}</p>
    <form class="mt-4 grid gap-3" @submit.prevent="restore">
      <TextField v-model="typed" :label="t('dockeys.restore.label')" :placeholder="t('dockeys.restore.placeholder')" ltr autocomplete="off" :error="error ?? undefined" />
      <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="busy || !typed.trim()" data-testid="dockey-restore-submit">
        <template v-if="busy"><Spinner />{{ t('dockeys.restore.working') }}</template>
        <template v-else>{{ t('dockeys.restore.submit') }}</template>
      </button>
    </form>
    <p class="mt-3 text-xs leading-relaxed text-muted">{{ t('dockeys.restore.lost') }}</p>
  </section>

  <slot v-else />
</template>

<style scoped>
.code { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; font-family: ui-monospace, 'SF Mono', Menlo, monospace; }
</style>
