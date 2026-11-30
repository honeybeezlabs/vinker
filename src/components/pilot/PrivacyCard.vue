<script setup lang="ts">
// "Your privacy": download everything this account can read, ask for the account to be deleted
// (the operator completes it within DELETION_DAYS; until then it can be cancelled), and the two documents.
import { computed, onMounted, ref } from 'vue'
import { ChevronLeft, Download, FileText, Scale, ShieldCheck, Accessibility, Trash2, Undo2 } from '@lucide/vue'
import { t } from '@/i18n'
import { DELETION_DAYS, TERMS_VERSION } from '@/lib/legal'
import { cancelDeletion, collectMyData, downloadJson, myDeletionRequest, requestDeletion, type DeletionRequest } from '@/lib/pilot'
import { humanError } from '@/lib/errors'
import { formatDate, todayKey } from '@/lib/time'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const auth = useAuthStore()
const toast = useToast()

const loading = ref(true)
const request = ref<DeletionRequest | null>(null)
const busy = ref<'export' | 'delete' | 'cancel' | null>(null)
const asking = ref(false)
const reason = ref('')

onMounted(async () => {
  if (!auth.userId) { loading.value = false; return }
  try { request.value = await myDeletionRequest(auth.userId) } catch (e) { toast.error(humanError(e)) } finally { loading.value = false }
})

const termsLine = computed(() => auth.profile?.terms_version
  ? t('pilot.privacy.accepted', { version: auth.profile.terms_version })
  : t('pilot.privacy.notAccepted'))
const termsCurrent = computed(() => auth.profile?.terms_version === TERMS_VERSION)

const pendingText = computed(() => {
  if (!request.value) return ''
  const at = new Date(request.value.requested_at)
  const until = new Date(at.getTime() + DELETION_DAYS * 86_400_000)
  return t('pilot.privacy.delete.pendingBody', { date: formatDate(at), until: formatDate(until) })
})

async function exportData() {
  if (!auth.userId || busy.value) return
  busy.value = 'export'
  try {
    const data = await collectMyData(auth.userId, auth.role)
    downloadJson(data, `winker-export-${todayKey()}.json`)
    toast.success(t('pilot.privacy.export.done'))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}

async function confirmDeletion() {
  if (!auth.userId || busy.value) return
  busy.value = 'delete'
  try {
    await requestDeletion(auth.userId, reason.value)
    request.value = await myDeletionRequest(auth.userId)
    asking.value = false
    reason.value = ''
    toast.success(t('pilot.privacy.delete.sent'))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}

async function cancel() {
  if (!auth.userId || busy.value) return
  busy.value = 'cancel'
  try {
    await cancelDeletion(auth.userId)
    request.value = null
    toast.success(t('pilot.privacy.delete.cancelled'))
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <section data-testid="privacy-card">
    <h2 class="h2 mb-2">{{ t('pilot.privacy.title') }}</h2>

    <div class="card overflow-hidden">
      <div class="flex items-start gap-3 p-4">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-asphalt text-plate" aria-hidden="true"><ShieldCheck :size="19" /></span>
        <div class="min-w-0 flex-1">
          <p class="text-sm leading-relaxed text-ink-2">{{ t('pilot.privacy.lead') }}</p>
          <p class="mt-1.5 text-[0.8125rem] font-semibold" :class="termsCurrent ? 'text-brand-700' : 'text-muted'">{{ termsLine }}</p>
        </div>
      </div>

      <div class="flex items-start gap-3 border-t border-line p-4">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper text-ink-2" aria-hidden="true"><Download :size="19" /></span>
        <div class="min-w-0 flex-1">
          <p class="font-bold">{{ t('pilot.privacy.export.title') }}</p>
          <p class="text-sm text-muted">{{ t('pilot.privacy.export.hint') }}</p>
          <button type="button" class="btn btn-secondary btn-sm mt-3" :disabled="busy === 'export'" data-testid="privacy-export" @click="exportData">
            <Spinner v-if="busy === 'export'" /><Download v-else :size="16" />{{ t('pilot.privacy.export.button') }}
          </button>
        </div>
      </div>

      <div class="flex items-start gap-3 border-t border-line p-4">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-100 text-danger" aria-hidden="true"><Trash2 :size="19" /></span>
        <div class="min-w-0 flex-1">
          <div v-if="loading" class="grid gap-2" aria-busy="true"><div class="skeleton h-5 w-2/3" /><div class="skeleton h-10" /></div>
          <div v-else-if="request" data-testid="deletion-pending">
            <p class="font-bold text-danger">{{ t('pilot.privacy.delete.pendingTitle') }}</p>
            <p class="text-sm text-ink-2">{{ pendingText }}</p>
            <button type="button" class="btn btn-secondary btn-sm mt-3" :disabled="busy === 'cancel'" data-testid="deletion-cancel" @click="cancel">
              <Spinner v-if="busy === 'cancel'" /><Undo2 v-else :size="16" />{{ t('pilot.privacy.delete.cancel') }}
            </button>
          </div>
          <template v-else>
            <p class="font-bold">{{ t('pilot.privacy.delete.title') }}</p>
            <p class="text-sm text-muted">{{ t('pilot.privacy.delete.hint', { days: DELETION_DAYS }) }}</p>
            <button type="button" class="btn btn-danger btn-sm mt-3" data-testid="deletion-request" @click="asking = true">
              <Trash2 :size="16" />{{ t('pilot.privacy.delete.button') }}
            </button>
          </template>
        </div>
      </div>

      <nav class="border-t border-line" :aria-label="t('pilot.privacy.title')">
        <RouterLink to="/privacy" class="row">
          <ShieldCheck :size="18" class="shrink-0 text-muted" aria-hidden="true" />
          <span class="min-w-0 flex-1 text-[0.9375rem] font-semibold">{{ t('legal.privacy.title') }}</span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
        </RouterLink>
        <RouterLink to="/terms" class="row">
          <Scale :size="18" class="shrink-0 text-muted" aria-hidden="true" />
          <span class="min-w-0 flex-1 text-[0.9375rem] font-semibold">{{ t('legal.terms.title') }}</span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
        </RouterLink>
        <RouterLink to="/accessibility" class="row" data-testid="accessibility-link">
          <Accessibility :size="18" class="shrink-0 text-muted" aria-hidden="true" />
          <span class="min-w-0 flex-1 text-[0.9375rem] font-semibold">{{ t('legal.accessibility.title') }}</span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-line-2" />
        </RouterLink>
      </nav>
    </div>

    <BottomSheet :open="asking" :title="t('pilot.privacy.delete.sheetTitle')" @close="asking = false">
      <form class="grid gap-4" @submit.prevent="confirmDeletion">
        <p class="text-[0.9375rem] leading-relaxed text-ink-2">{{ t('pilot.privacy.delete.what', { days: DELETION_DAYS }) }}</p>
        <p class="flex gap-2 rounded-xl bg-paper px-3 py-2.5 text-sm text-ink-2" role="note">
          <FileText :size="17" class="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
          <span>{{ auth.role === 'student' ? t('pilot.privacy.delete.studentNote') : t('pilot.privacy.delete.instructorNote') }}</span>
        </p>
        <div class="field">
          <label for="deletion-reason" class="field-label">{{ t('pilot.privacy.delete.reasonLabel') }}</label>
          <textarea id="deletion-reason" v-model="reason" class="input reason" rows="3" maxlength="1000" :placeholder="t('pilot.privacy.delete.reasonPlaceholder')" />
        </div>
        <div class="grid gap-2">
          <button type="submit" class="btn btn-danger btn-block" :disabled="busy === 'delete'" data-testid="deletion-confirm">
            <Spinner v-if="busy === 'delete'" /><template v-else>{{ t('pilot.privacy.delete.confirm') }}</template>
          </button>
          <button type="button" class="btn btn-ghost btn-block" @click="asking = false">{{ t('common.actions.cancel') }}</button>
        </div>
      </form>
    </BottomSheet>
  </section>
</template>

<style scoped>
.reason { min-height: 5.5rem; padding-block: 0.75rem; line-height: 1.5; resize: vertical; }
</style>
