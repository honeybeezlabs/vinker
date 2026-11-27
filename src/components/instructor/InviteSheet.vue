<script setup lang="ts">
// Share the invitation link: copy, WhatsApp, or the system share sheet.
import { computed, ref } from 'vue'
import { Copy, MessageCircle, Share2, Check } from '@lucide/vue'
import { t } from '@/i18n'
import { inviteUrl } from '@/lib/api'
import { whatsappHref } from '@/lib/phone'
import { useAuthStore } from '@/stores/auth'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const props = defineProps<{ open: boolean; token: string | null; studentName?: string | null; studentPhone?: string | null }>()
const emit = defineEmits<{ close: [] }>()
const auth = useAuthStore()
const copied = ref(false)

const url = computed(() => (props.token ? inviteUrl(props.token) : ''))
const firstName = computed(() => props.studentName?.trim().split(/\s+/)[0] ?? '')
const message = computed(() => {
  const vars = { name: firstName.value, url: url.value, instructor: (auth.acting ? auth.actingName : auth.profile?.full_name) ?? '' }
  return (firstName.value ? t('invite.messageNamed', vars) : t('invite.message', vars)).trim()
})
const canShare = typeof navigator !== 'undefined' && 'share' in navigator

async function copy() {
  await navigator.clipboard.writeText(url.value)
  copied.value = true
  setTimeout(() => (copied.value = false), 1800)
}
async function share() {
  try { await navigator.share({ title: t('invite.shareTitle'), text: message.value }) } catch { /* user dismissed */ }
}
</script>

<template>
  <BottomSheet :open="open && !!token" :title="t('invite.title')" @close="emit('close')">
    <p class="mb-4 text-sm text-ink-2">{{ t('invite.intro') }}</p>
    <div class="mb-4 rounded-xl bg-paper-2 px-4 py-3 text-xs text-muted" dir="ltr" style="word-break: break-all">{{ url }}</div>
    <div class="grid gap-2">
      <a :href="whatsappHref(studentPhone ?? '', message)" target="_blank" rel="noopener" class="btn btn-primary btn-lg btn-block"><MessageCircle :size="20" />{{ t('invite.whatsapp') }}</a>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="btn btn-secondary" @click="copy"><component :is="copied ? Check : Copy" :size="18" />{{ copied ? t('common.actions.copied') : t('invite.copy') }}</button>
        <button v-if="canShare" type="button" class="btn btn-secondary" @click="share"><Share2 :size="18" />{{ t('common.actions.share') }}</button>
        <button v-else type="button" class="btn btn-ghost" @click="emit('close')">{{ t('common.actions.close') }}</button>
      </div>
    </div>
  </BottomSheet>
</template>
