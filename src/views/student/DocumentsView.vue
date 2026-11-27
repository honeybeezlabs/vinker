<script setup lang="ts">
// The student's documents: what waits for their signature (up top, hard to miss), their files
// and the instructor's (encrypted before upload), and what they have already signed.
import { computed, watch, watchEffect } from 'vue'
import { ChevronLeft, FilePenLine } from '@lucide/vue'
import { t } from '@/i18n'
import { listSignRequests } from '@/lib/platform'
import { humanError } from '@/lib/errors'
import { formatDate } from '@/lib/time'
import { useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import TopBar from '@/components/ui/TopBar.vue'
import DocumentFiles from '@/components/platform/DocumentFiles.vue'

const auth = useAuthStore()
const toast = useToast()

const { data: requests, error, loading } = useAsync(() => 'docs:sign:me', () => listSignRequests(auth.student?.id))
watch(error, (e) => { if (e) toast.error(humanError(e)) })

const pending = computed(() => (requests.value ?? []).filter((r) => !r.signed_at))
const signed = computed(() => (requests.value ?? []).filter((r) => !!r.signed_at))

watchEffect(() => { document.title = `${t('docs.student.title')} · ${t('common.appName')}` })
</script>

<template>
  <main class="screen" data-testid="student-documents-view">
    <TopBar :title="t('docs.student.title')" back="/s/me" />

    <!-- Waiting for a signature -->
    <div v-if="loading" class="mb-8 grid gap-3" aria-busy="true">
      <div class="skeleton h-36 rounded-[1.75rem]" />
    </div>
    <section v-else-if="pending.length" class="mb-8 grid gap-3" data-testid="pending-signatures">
      <article v-for="(r, i) in pending" :key="r.id" class="cockpit p-5" :class="i === 0 ? 'fade-up' : 'fade-up-2'">
        <p class="flex items-center gap-1.5 text-xs font-bold text-plate"><FilePenLine :size="14" />{{ t('docs.student.waiting') }}</p>
        <h2 class="clamp-2 mt-2 text-xl font-bold leading-snug" dir="auto">{{ r.title }}</h2>
        <p class="mt-1 text-sm text-white/60">{{ t('docs.sign.sentOn', { date: formatDate(r.created_at) }) }}</p>
        <div class="lane my-4" aria-hidden="true" />
        <RouterLink :to="`/s/sign/${r.id}`" class="btn btn-plate btn-block" data-testid="sign-open">
          {{ t('docs.student.signNow') }}<ChevronLeft :size="18" class="dir-icon" />
        </RouterLink>
      </article>
    </section>

    <DocumentFiles
      v-if="auth.student" class="fade-up-2 mb-8"
      :instructor-id="auth.student.instructor_id" :student-id="auth.student.id" role="student"
    />

    <section v-if="signed.length" class="fade-up-3" data-testid="signed-list">
      <h2 class="h2 mb-3">{{ t('docs.student.signedHeading') }}</h2>
      <div class="card stagger overflow-hidden">
        <RouterLink v-for="r in signed" :key="r.id" :to="`/s/sign/${r.id}`" class="row">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700"><FilePenLine :size="19" /></span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 block font-semibold leading-snug" dir="auto">{{ r.title }}</span>
            <span class="mt-0.5 block text-xs text-muted">{{ t('docs.sign.signedOn', { date: formatDate(r.signed_at!) }) }}</span>
          </span>
          <span class="tag tag-brand">{{ t('docs.sign.signed') }}</span>
          <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
        </RouterLink>
      </div>
    </section>
  </main>
</template>
