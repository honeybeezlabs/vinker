<script setup lang="ts">
// One feed for both roles: what the other side did to a lesson, documents to sign, and messages.
import { computed, onMounted, watch } from 'vue'
import { CalendarPlus, CalendarX, CalendarClock, Award, NotebookPen, FileSignature, FileCheck2, MessagesSquare } from '@lucide/vue'
import { listNotifications, markAllRead } from '@/lib/api'
import { listSignRequests } from '@/lib/platform'
import { renderNotification, notificationLink } from '@/lib/notifications'
import { formatDayShort, formatTime, isSameIsraelDay } from '@/lib/time'
import { humanError } from '@/lib/errors'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useAsync, invalidate } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import TopBar from '@/components/ui/TopBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'

const auth = useAuthStore()
const toast = useToast()
const home = computed(() => (auth.role === 'instructor' ? '/i' : '/s'))
const items = useAsync(() => 'notifications:list', () => listNotifications())
// Only a student with a sign request in the feed needs the list, to link straight to the signing screen.
const needsSigns = computed(() => auth.role === 'student' && !!items.data.value?.some((n) => n.kind === 'sign_request'))
const signs = useAsync(() => 'notifications:signs', () => (needsSigns.value ? listSignRequests() : Promise.resolve([])))
watch(needsSigns, (v) => { if (v) invalidate('notifications:signs') })

const ICONS = {
  lesson_booked: CalendarPlus, lesson_cancelled: CalendarX, lesson_moved: CalendarClock, test_result: Award,
  lesson_summary: NotebookPen, sign_request: FileSignature, document_signed: FileCheck2, message: MessagesSquare,
} as const
const iconFor = (kind: string) => ICONS[kind as keyof typeof ICONS] ?? CalendarPlus
const toneFor = (kind: string) => (kind === 'lesson_cancelled' ? 'bg-danger-100 text-danger'
  : kind === 'test_result' || kind === 'sign_request' ? 'bg-plate text-ink'
  : kind === 'document_signed' || kind === 'message' ? 'bg-info-100 text-info' : 'bg-brand-50 text-brand')

const rows = computed(() => (items.data.value ?? []).map((n) => ({
  ...n,
  text: renderNotification(n),
  to: notificationLink(n, auth.role, signs.data.value ?? []),
  stamp: isSameIsraelDay(n.created_at, new Date()) ? formatTime(n.created_at) : formatDayShort(n.created_at),
})))

watch(() => items.error.value, (e) => { if (e) toast.error(humanError(e)) })

// Opening the feed is reading it.
onMounted(async () => {
  document.title = `${t('notifications.title')} · ${t('common.appName')}`
  await markAllRead().catch(() => {})
  invalidate('notifications:unread')
})
</script>

<template>
  <main class="screen">
    <TopBar :title="t('notifications.title')" :back="home" />
    <div v-if="items.loading.value" class="grid gap-2" aria-busy="true"><div class="skeleton h-16" /><div class="skeleton h-16" /><div class="skeleton h-16" /></div>
    <div v-else-if="rows.length" class="card stagger overflow-hidden">
      <RouterLink v-for="n in rows" :key="n.id" :to="n.to" class="row">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full" :class="toneFor(n.kind)"><component :is="iconFor(n.kind)" :size="18" /></span>
        <span class="min-w-0 flex-1">
          <span class="clamp-2 font-bold">{{ n.text.title }}</span>
          <span v-if="n.text.body" class="clamp-2 text-sm text-muted">{{ n.text.body }}</span>
        </span>
        <span class="num shrink-0 text-end text-[0.6875rem] font-semibold text-muted"><bdi>{{ n.stamp }}</bdi></span>
        <span v-if="!n.read_at" class="h-2 w-2 shrink-0 rounded-full bg-danger" role="img" :aria-label="t('notifications.unread')" />
      </RouterLink>
    </div>
    <EmptyState v-else :title="t('notifications.empty.title')" :text="t('notifications.empty.text')" />
  </main>
</template>
