<script setup lang="ts">
// The roster's front door: new requests from the public join page (/t/<slug>). Each one can be
// added as a student (then the invitation sheet opens, ready to send to their phone), called,
// answered on WhatsApp or dismissed. With no new request, nothing renders.
import { computed, ref, watch } from 'vue'
import { MessageCircle, Phone, UserPlus, X } from '@lucide/vue'
import { t } from '@/i18n'
import { useAsync, invalidate } from '@/composables/useAsync'
import { acceptJoinRequest, dismissJoinRequest, newJoinRequests, timeAgo, type JoinRequest } from '@/lib/publicPage'
import { activeInvitation, createInvitation } from '@/lib/api'
import { formatIsraeliPhone, telHref, whatsappHref } from '@/lib/phone'
import { humanError } from '@/lib/errors'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import ClassBadge from '@/components/instructor/ClassBadge.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

// The roster puts spacing on this; it goes on the card, so no request means no gap either.
defineOptions({ inheritAttrs: false })

const auth = useAuthStore()
const toast = useToast()
const requests = useAsync(() => 'i:join-requests', newJoinRequests)
watch(requests.error, (e) => { if (e) toast.error(humanError(e)) })

const gone = ref(new Set<string>()) // handled here, before the reload confirms it
const list = computed(() => (requests.data.value ?? []).filter((r) => !gone.value.has(r.id)))
const showAll = ref(false)
const visible = computed(() => (showAll.value ? list.value : list.value.slice(0, 3)))
const busy = ref<{ id: string; action: 'add' | 'dismiss' } | null>(null)
const invite = ref<{ token: string; name: string; phone: string | null } | null>(null)

const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? full
const waText = (r: JoinRequest) => t('publicPage.requests.whatsappText', { name: firstName(r.full_name), instructor: auth.profile?.full_name ?? '' })

async function add(r: JoinRequest) {
  if (busy.value || !auth.userId) return
  busy.value = { id: r.id, action: 'add' }
  try {
    const s = await acceptJoinRequest(r.id)
    gone.value = new Set(gone.value).add(r.id)
    toast.success(t('publicPage.requests.added', { name: s.full_name }))
    invalidate('i:')
    // Already in the app (matched by phone)? Nothing to send. Otherwise offer the invitation.
    if (!s.profile_id) {
      const inv = (await activeInvitation(s.id, auth.userId)) ?? (await createInvitation(auth.userId, s.id))
      invite.value = { token: inv.token, name: s.full_name, phone: s.phone ?? r.phone }
    }
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}

async function dismiss(r: JoinRequest) {
  if (busy.value) return
  busy.value = { id: r.id, action: 'dismiss' }
  try {
    await dismissJoinRequest(r.id)
    gone.value = new Set(gone.value).add(r.id)
    toast.info(t('publicPage.requests.dismissed'))
    invalidate('i:join-requests')
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <section v-if="list.length" v-bind="$attrs" class="cockpit fade-up p-4" aria-labelledby="join-requests-title" data-testid="join-requests">
    <div class="relative flex items-center gap-2">
      <span class="signal h-2.5 w-2.5 shrink-0 rounded-full bg-plate" aria-hidden="true" />
      <p class="text-xs font-semibold text-white/60">{{ t('publicPage.requests.eyebrow') }}</p>
    </div>
    <h2 id="join-requests-title" class="relative mt-1 text-xl font-bold">{{ t('publicPage.requests.title', { count: list.length }) }}</h2>

    <TransitionGroup tag="ul" name="req" class="relative mt-3 grid gap-2">
      <li v-for="r in visible" :key="r.id" class="req rounded-[1.125rem] p-3.5" data-testid="join-request">
        <div class="flex items-start gap-3">
          <ClassBadge :category="r.licence_category" tone="plate" />
          <div class="min-w-0 flex-1">
            <p class="clamp-2 font-bold leading-snug">{{ r.full_name }}</p>
            <p class="mt-0.5 text-xs text-white/55">
              <bdi dir="ltr" class="num">{{ formatIsraeliPhone(r.phone) }}</bdi> · <time :datetime="r.created_at">{{ timeAgo(r.created_at) }}</time>
            </p>
          </div>
          <button
            type="button" class="btn btn-icon act -me-1 -mt-1 shrink-0" :disabled="!!busy" :aria-label="t('publicPage.requests.dismiss', { name: r.full_name })" :title="t('publicPage.requests.dismissShort')"
            data-testid="join-request-dismiss" @click="dismiss(r)"
          >
            <Spinner v-if="busy?.id === r.id && busy.action === 'dismiss'" />
            <X v-else :size="17" />
          </button>
        </div>
        <p v-if="r.message" class="quote mt-3 whitespace-pre-line text-pretty text-sm text-white/80" style="overflow-wrap: anywhere">{{ r.message }}</p>

        <div class="mt-3 grid grid-cols-[1fr_auto_auto] gap-2">
          <button type="button" class="btn btn-plate btn-sm h-auto whitespace-normal py-2 text-center leading-tight" :disabled="!!busy" data-testid="join-request-add" @click="add(r)">
            <Spinner v-if="busy?.id === r.id && busy.action === 'add'" />
            <template v-else><UserPlus :size="16" class="shrink-0" aria-hidden="true" />{{ t('publicPage.requests.add') }}</template>
          </button>
          <a :href="telHref(r.phone)" class="btn btn-icon act" :aria-label="t('publicPage.requests.call', { name: r.full_name })" :title="t('common.actions.call')"><Phone :size="17" /></a>
          <a :href="whatsappHref(r.phone, waText(r))" target="_blank" rel="noopener" class="btn btn-icon act" :aria-label="t('publicPage.requests.whatsapp', { name: r.full_name })" :title="t('common.actions.whatsapp')"><MessageCircle :size="17" /></a>
        </div>
      </li>
    </TransitionGroup>

    <button v-if="list.length > 3" type="button" class="btn btn-sm relative mt-3 w-full bg-white/8 text-white hover:bg-white/12" :aria-expanded="showAll" @click="showAll = !showAll">
      {{ showAll ? t('publicPage.requests.showLess') : t('publicPage.requests.showAll', { count: list.length }) }}
    </button>
  </section>

  <InviteSheet :open="!!invite" :token="invite?.token ?? null" :student-name="invite?.name" :student-phone="invite?.phone" @close="invite = null" />
</template>

<style scoped>
.req { background: rgb(255 255 255 / 0.05); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08); }
.quote { border-inline-start: 2px solid var(--color-plate); padding-inline-start: 0.75rem; }
.act { background: rgb(255 255 255 / 0.08); color: #fff; width: 2.25rem; min-height: 2.25rem; }
.act:hover { background: rgb(255 255 255 / 0.14); }

/* The blinker: three signals in a real rhythm when the card appears, then lit. */
.signal { animation: signal 700ms linear 400ms 3 backwards; box-shadow: 0 0 10px rgb(255 212 59 / 0.6); }
@keyframes signal { 0% { opacity: 0.15; } 7%, 50% { opacity: 1; } 57%, 100% { opacity: 0.15; } }

.req-leave-active { transition: opacity 200ms ease-in, transform 200ms ease-in; }
.req-leave-to { opacity: 0; transform: scale(0.97); }
.req-move { transition: transform 260ms var(--ease-out-soft); }

@media (prefers-reduced-motion: reduce) {
  .signal { animation: none; }
  .req-leave-active, .req-move { transition: none; }
}
</style>
