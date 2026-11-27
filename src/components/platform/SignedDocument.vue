<script setup lang="ts">
// A signed document as evidence: the exact text, the drawn signature, the signer's typed name,
// when, and the SHA-256 of the text. The hash is re-computed here so anyone looking can see the
// text on screen is the text that was signed. Print gives a clean page without the app around it.
import { onMounted, ref, watch } from 'vue'
import { CircleCheck, Printer, TriangleAlert } from '@lucide/vue'
import { t } from '@/i18n'
import { sha256Hex, type SignRequest } from '@/lib/platform'
import { printSignedDocument, shortHash } from '@/lib/docsView'
import { formatDate, formatTime } from '@/lib/time'

const props = defineProps<{ req: SignRequest }>()
const verified = ref<boolean | null>(null)

async function verify() {
  verified.value = null
  try { verified.value = (await sha256Hex(props.req.body)) === props.req.body_sha256 } catch { verified.value = null }
}
onMounted(verify)
watch(() => props.req.id, verify)
</script>

<template>
  <article class="grid gap-4" data-testid="signed-document">
    <div class="card p-5">
      <h3 class="h2 mb-3" dir="auto">{{ req.title }}</h3>
      <div class="doc text-[0.9375rem] leading-relaxed text-ink-2" dir="auto">{{ req.body }}</div>
    </div>

    <div class="card overflow-hidden">
      <div class="grid place-items-center bg-surface px-5 pb-2 pt-5">
        <img v-if="req.signature" :src="req.signature" :alt="t('docs.signed.signatureAlt', { name: req.signer_name ?? '' })" class="max-h-28 max-w-full object-contain" />
      </div>
      <div class="lane-paper mx-5" aria-hidden="true" />
      <dl class="grid gap-y-3 p-5 text-sm">
        <!-- Labels above values: a long label (Russian) once left the value a 56px column. -->
        <dt class="text-xs font-semibold text-muted">{{ t('docs.signed.by') }}</dt>
        <dd class="-mt-2.5 font-semibold" dir="auto">{{ req.signer_name }}</dd>
        <dt class="text-xs font-semibold text-muted">{{ t('docs.signed.at') }}</dt>
        <dd v-if="req.signed_at" class="num -mt-2.5"><bdi dir="ltr">{{ formatDate(req.signed_at) }} {{ formatTime(req.signed_at) }}</bdi></dd>
        <dt class="text-xs font-semibold text-muted">{{ t('docs.signed.hash') }}</dt>
        <dd class="-mt-2.5 min-w-0">
          <code class="hash" dir="ltr" :title="req.body_sha256">{{ shortHash(req.body_sha256) }}</code>
          <span v-if="verified === true" class="mt-1 flex items-start gap-1 text-xs font-semibold text-brand-700"><CircleCheck :size="14" class="mt-px shrink-0" /><span class="min-w-0">{{ t('docs.signed.verified') }}</span></span>
          <span v-else-if="verified === false" class="mt-1 flex items-start gap-1 text-xs font-semibold text-danger"><TriangleAlert :size="14" class="mt-px shrink-0" /><span class="min-w-0">{{ t('docs.signed.mismatch') }}</span></span>
        </dd>
      </dl>
    </div>

    <button type="button" class="btn btn-secondary btn-block" data-testid="signed-print" @click="printSignedDocument(req)">
      <Printer :size="18" />{{ t('docs.signed.print') }}
    </button>
  </article>
</template>

<style scoped>
.doc { white-space: pre-wrap; overflow-wrap: anywhere; }
.hash { display: inline-block; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 0.8125rem; letter-spacing: 0; unicode-bidi: isolate; }
</style>
