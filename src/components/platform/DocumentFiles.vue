<script setup lang="ts">
// A student's files, as the instructor or the student sees them: upload (encrypted in the
// browser first), open (download + decrypt, shown inline for images and PDF) and delete.
// Used by the instructor's "documents" tab and by the student's documents screen.
import { computed, onUnmounted, ref, watch } from 'vue'
import { Download, File as FileIcon, FileImage, FileText, Lock, Paperclip, Trash2, Upload } from '@lucide/vue'
import { labels, t } from '@/i18n'
import { DOCUMENT_KINDS, MAX_DOCUMENT_BYTES, deleteDocument, listDocuments, openDocument, uploadDocument, type DocumentKind, type DocumentRow } from '@/lib/platform'
import { fileNameFor, formatSize, isImage, isPdf } from '@/lib/docsView'
import { humanError } from '@/lib/errors'
import { formatDate } from '@/lib/time'
import { invalidate, useAsync } from '@/composables/useAsync'
import { useToast } from '@/composables/useToast'
import { useAuthStore } from '@/stores/auth'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ConfirmSheet from '@/components/ui/ConfirmSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Spinner from '@/components/ui/Spinner.vue'
import TextField from '@/components/ui/TextField.vue'
import DocKeyGate from './DocKeyGate.vue'

const props = defineProps<{ instructorId: string; studentId: string; role: 'instructor' | 'student' }>()

const auth = useAuthStore()
const toast = useToast()
const KINDS = labels('docs.kinds', DOCUMENT_KINDS)

const cacheKey = computed(() => `docs:files:${props.studentId}`)
const { data: docs, error, loading } = useAsync(() => cacheKey.value, () => listDocuments(props.studentId))
watch(error, (e) => { if (e) toast.error(humanError(e)) })

const mine = (d: DocumentRow) => !!auth.userId && d.uploaded_by === auth.userId
const canDelete = (d: DocumentRow) => props.role === 'instructor' || mine(d)
function owner(d: DocumentRow) {
  if (mine(d)) return t('docs.files.byMe')
  return props.role === 'instructor' ? t('docs.files.byStudent') : t('docs.files.byInstructor')
}
const iconFor = (d: DocumentRow) => (isImage(d.mime) ? FileImage : isPdf(d.mime) ? FileText : FileIcon)

// ---- upload
const uploadOpen = ref(false)
const kind = ref<DocumentKind>('id_card')
const title = ref('')
const file = ref<File | null>(null)
const fileError = ref<string | null>(null)
const uploading = ref(false)
const input = ref<HTMLInputElement | null>(null)

function startUpload() {
  kind.value = props.role === 'student' ? 'id_card' : 'green_form'
  title.value = ''
  file.value = null
  fileError.value = null
  uploadOpen.value = true
}
function onPick(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  fileError.value = null
  if (f && f.size > MAX_DOCUMENT_BYTES) { fileError.value = humanError(new Error('hege:file_too_large')); file.value = null; return }
  if (f && f.size === 0) { fileError.value = t('docs.upload.emptyFile'); file.value = null; return }
  file.value = f
}
async function upload() {
  if (!file.value || !auth.userId) return
  uploading.value = true
  try {
    await uploadDocument({
      instructorId: props.instructorId, studentId: props.studentId, uploadedBy: auth.userId,
      kind: kind.value, title: title.value.trim() || KINDS[kind.value]!, file: file.value,
    })
    uploadOpen.value = false
    toast.success(t('docs.upload.done'))
    invalidate(cacheKey.value)
  } catch (e) { toast.error(humanError(e)) } finally { uploading.value = false }
}

// ---- open (decrypt into an object URL that lives as long as the viewer is open)
const viewing = ref<DocumentRow | null>(null)
const url = ref<string | null>(null)
const opening = ref(false)
let openSeq = 0

async function open(d: DocumentRow) {
  closeViewer()
  const my = ++openSeq
  viewing.value = d
  opening.value = true
  try {
    const blob = await openDocument(d, auth.userId!)
    const u = URL.createObjectURL(blob)
    if (my !== openSeq) { URL.revokeObjectURL(u); return }
    url.value = u
  } catch (e) {
    if (my === openSeq) { toast.error(humanError(e)); viewing.value = null }
  } finally {
    if (my === openSeq) opening.value = false
  }
}
function closeViewer() {
  openSeq++
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = null
  viewing.value = null
  opening.value = false
}
onUnmounted(closeViewer)

// ---- delete
const deleting = ref<DocumentRow | null>(null)
const deleteBusy = ref(false)
async function confirmDelete() {
  const d = deleting.value
  if (!d) return
  deleteBusy.value = true
  try {
    await deleteDocument(d)
    deleting.value = null
    toast.success(t('docs.files.deleted'))
    invalidate(cacheKey.value)
  } catch (e) { toast.error(humanError(e)) } finally { deleteBusy.value = false }
}
</script>

<template>
  <DocKeyGate :role="role">
<section data-testid="document-files">
    <div class="mb-2 flex items-center gap-2">
      <h2 class="h2 min-w-0 flex-1">{{ t('docs.files.heading') }}</h2>
      <button type="button" class="btn btn-secondary btn-sm shrink-0" data-testid="document-upload" @click="startUpload">
        <Upload :size="16" />{{ t('docs.upload.title') }}
      </button>
    </div>
    <p class="mb-3 flex items-start gap-2 text-xs leading-relaxed text-muted" data-testid="document-privacy">
      <Lock :size="14" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
      <span>{{ role === 'instructor' ? t('docs.privacy.instructor') : t('docs.privacy.student') }}</span>
    </p>

    <div v-if="loading" class="card grid gap-3 p-4" aria-busy="true">
      <div v-for="i in 3" :key="i" class="flex items-center gap-3">
        <div class="skeleton h-10 w-10 shrink-0" />
        <div class="grid flex-1 gap-1.5"><div class="skeleton h-4 w-2/3" /><div class="skeleton h-3 w-1/3" /></div>
      </div>
    </div>

    <div v-else-if="docs?.length" class="card stagger overflow-hidden">
      <div v-for="d in docs" :key="d.id" class="row" data-testid="document-row">
        <button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-start" :aria-label="t('docs.files.openAria', { title: d.title })" @click="open(d)">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper-2 text-ink-2"><component :is="iconFor(d)" :size="20" /></span>
          <span class="min-w-0 flex-1">
            <span class="clamp-2 block font-semibold leading-snug">{{ d.title }}</span>
            <span class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span class="tag tag-muted">{{ KINDS[d.kind] ?? d.kind }}</span>
              <span><bdi>{{ formatSize(d.size) }}</bdi> · <bdi dir="ltr">{{ formatDate(d.created_at) }}</bdi></span>
              <span>{{ owner(d) }}</span>
            </span>
          </span>
        </button>
        <button v-if="canDelete(d)" type="button" class="btn btn-ghost btn-icon shrink-0 text-muted" :aria-label="t('docs.files.deleteAria', { title: d.title })" @click="deleting = d">
          <Trash2 :size="18" />
        </button>
      </div>
    </div>

    <div v-else class="card">
      <EmptyState :title="t('docs.files.empty')" :text="role === 'instructor' ? t('docs.files.emptyInstructor') : t('docs.files.emptyStudent')">
        <button type="button" class="btn btn-secondary" @click="startUpload"><Upload :size="16" />{{ t('docs.upload.title') }}</button>
      </EmptyState>
    </div>

    <!-- Upload -->
    <BottomSheet :open="uploadOpen" :title="t('docs.upload.title')" @close="uploadOpen = false">
      <form class="grid gap-4" @submit.prevent="upload">
        <fieldset class="field">
          <legend class="field-label mb-1.5">{{ t('docs.upload.kind') }}</legend>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="k in DOCUMENT_KINDS" :key="k" type="button" class="chip text-sm" :aria-pressed="kind === k"
              @click="kind = k"
            >
              {{ KINDS[k] }}
            </button>
          </div>
        </fieldset>
        <TextField v-model="title" :label="t('docs.upload.name')" :placeholder="KINDS[kind]" :hint="t('docs.upload.nameHint')" />
        <div class="field">
          <span class="field-label">{{ t('docs.upload.file') }}</span>
          <input ref="input" type="file" class="sr-only" tabindex="-1" aria-hidden="true" accept="image/*,application/pdf" data-testid="document-file-input" @change="onPick" />
          <button type="button" class="pick flex min-h-14 items-center gap-3 rounded-[0.875rem] px-4 text-start" @click="input?.click()">
            <Paperclip :size="18" class="shrink-0 text-muted" />
            <span v-if="file" class="min-w-0 flex-1">
              <span class="clamp-2 block font-semibold" dir="auto">{{ file.name }}</span>
              <span class="text-xs text-muted"><bdi>{{ formatSize(file.size) }}</bdi> · {{ t('docs.upload.replace') }}</span>
            </span>
            <span v-else class="min-w-0 flex-1 font-semibold">{{ t('docs.upload.pick') }}</span>
          </button>
          <p v-if="fileError" class="field-error">{{ fileError }}</p>
          <p v-else class="field-hint">{{ t('docs.upload.hint') }}</p>
        </div>
        <button type="submit" class="btn btn-plate btn-lg btn-block" :disabled="!file || uploading" data-testid="document-upload-submit">
          <template v-if="uploading"><Spinner />{{ t('docs.upload.working') }}</template>
          <template v-else><Lock :size="18" />{{ t('docs.upload.submit') }}</template>
        </button>
      </form>
    </BottomSheet>

    <!-- Viewer -->
    <BottomSheet :open="!!viewing" :title="viewing?.title" @close="closeViewer">
      <div v-if="viewing" class="grid gap-3">
        <div class="viewer grid place-items-center overflow-hidden rounded-2xl bg-paper-2">
          <div v-if="opening" class="grid place-items-center gap-2 p-10 text-sm text-muted"><Spinner />{{ t('docs.viewer.decrypting') }}</div>
          <img v-else-if="url && isImage(viewing.mime)" :src="url" :alt="viewing.title" class="max-h-[60dvh] w-full object-contain" />
          <iframe v-else-if="url && isPdf(viewing.mime)" :src="url" :title="viewing.title" class="h-[60dvh] w-full border-0 bg-surface" />
          <p v-else-if="url" class="p-8 text-center text-sm text-ink-2">{{ t('docs.viewer.noPreview') }}</p>
        </div>
        <p class="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span class="tag tag-muted">{{ KINDS[viewing.kind] ?? viewing.kind }}</span>
          <bdi>{{ formatSize(viewing.size) }}</bdi>
          <span>·</span>
          <span>{{ owner(viewing) }}</span>
        </p>
        <a
          v-if="url" :href="url" :download="fileNameFor(viewing.title, viewing.mime)"
          class="btn btn-secondary btn-block"
        ><Download :size="18" />{{ t('common.actions.download') }}</a>
      </div>
    </BottomSheet>

    <ConfirmSheet
      :open="!!deleting" :title="t('docs.files.deleteTitle')" :text="deleting ? t('docs.files.deleteText', { title: deleting.title }) : ''"
      :confirm-label="t('common.actions.delete')" danger :busy="deleteBusy" @close="deleting = null" @confirm="confirmDelete"
    />
  </section>
</DocKeyGate>
</template>

<style scoped>
.pick { background: var(--color-surface); border: 1.5px dashed var(--color-line-2); transition: border-color var(--dur-fast), background-color var(--dur-fast); }
.pick:hover { border-color: var(--color-ink-2); background: var(--color-paper); }
.pick:focus-visible { outline: none; border-color: var(--color-ink); box-shadow: 0 0 0 4px rgb(11 13 18 / 0.08); }
.viewer { min-height: 10rem; }
@media (prefers-reduced-motion: reduce) { .pick { transition: none; } }
</style>
