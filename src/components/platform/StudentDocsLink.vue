<script setup lang="ts">
// The student's way into their documents, with how many wait for a signature. No props: it reads
// the signed-in student. Shares its cache with the documents screen.
import { computed } from 'vue'
import { ChevronLeft, FilePenLine, FolderLock } from '@lucide/vue'
import { t } from '@/i18n'
import { listSignRequests } from '@/lib/platform'
import { useAsync } from '@/composables/useAsync'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { data: requests, loading } = useAsync(() => 'docs:sign:me', () => listSignRequests(auth.student?.id))
const pending = computed(() => (requests.value ?? []).filter((r) => !r.signed_at).length)
</script>

<template>
  <RouterLink
    to="/s/documents" class="card card-press flex items-center gap-3 p-4"
    :class="{ 'is-pending': pending > 0 }" data-testid="student-docs-link"
  >
    <span class="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl" :class="pending ? 'bg-plate text-ink' : 'bg-paper-2 text-ink-2'">
      <FilePenLine v-if="pending" :size="21" /><FolderLock v-else :size="21" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block font-bold leading-snug">{{ t('docs.link.title') }}</span>
      <span v-if="loading" class="skeleton mt-1 block h-3.5 w-2/3" aria-hidden="true" />
      <span v-else-if="pending" class="mt-0.5 block text-sm font-semibold text-ink-2" data-testid="student-docs-pending">{{ t('docs.link.pending', { count: pending }) }}</span>
      <span v-else class="mt-0.5 block text-sm text-muted">{{ t('docs.link.none') }}</span>
    </span>
    <span v-if="pending" class="tag tag-plate num" aria-hidden="true">{{ pending }}</span>
    <ChevronLeft :size="18" class="dir-icon shrink-0 text-muted" />
  </RouterLink>
</template>

<style scoped>
.is-pending { box-shadow: 0 0 0 1.5px var(--color-plate-2), var(--shadow-card); }
</style>
