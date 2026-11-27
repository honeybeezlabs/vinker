<script setup lang="ts">
// Bring a whole roster in at once: paste a table from Excel, Google Sheets or Numbers, or pick a
// .csv file. Four steps in one sheet: input → columns → preview → result. Parsing and validation
// live in @/lib/importStudents (unit-tested); this file is only the conversation with the instructor.
import { computed, nextTick, ref, watch } from 'vue'
import { AlertTriangle, ArrowRight, Check, Download, FileUp, Link2, Pencil, Trash2, X } from '@lucide/vue'
import { t } from '@/i18n'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/lib/database.types'
import { activeInvitation, createInvitation, unwrap } from '@/lib/api'
import { errorCode, humanError } from '@/lib/errors'
import { formatIsraeliPhone } from '@/lib/phone'
import { CATEGORY_KEYS, CATEGORY_NAMES } from '@/lib/domain'
import { categoryCode } from '@/lib/grades'
import { formatDate } from '@/lib/time'
import {
  IMPORT_FIELDS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, TEMPLATE_FIELDS,
  autoMap, buildCsv, buildDrafts, countRows, decodeCsvBytes, hasNameColumn, parseTable, rpcReason, setColumnField, settleNames, toRpcRows, validateDrafts,
  type CategoryKey, type CheckedRow, type ColumnField, type DraftRow, type Mapping,
} from '@/lib/importStudents'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import InviteSheet from '@/components/instructor/InviteSheet.vue'
import Spinner from '@/components/ui/Spinner.vue'

const props = defineProps<{ open?: boolean }>()
const emit = defineEmits<{ close: []; done: [] }>()
const auth = useAuthStore()
const toast = useToast()

type Step = 'input' | 'map' | 'preview' | 'result'
const step = ref<Step>('input')

// ---- input
const pasted = ref('')
const file = ref<{ name: string; text: string; rows: number } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const inputError = ref('')
const table = ref<string[][]>([])

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  inputError.value = ''
  if (f.size > MAX_IMPORT_BYTES) { inputError.value = t('import.input.tooBig'); return }
  try {
    const text = decodeCsvBytes(await f.arrayBuffer())
    file.value = { name: f.name, text, rows: parseTable(text).length }
  } catch {
    inputError.value = t('import.input.readError')
  }
}

function downloadTemplate() {
  const csv = buildCsv([TEMPLATE_FIELDS.map((f) => t(`import.template.headers.${f}`))])
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = t('import.template.filename')
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const sourceText = computed(() => file.value?.text ?? pasted.value)
function readInput() {
  inputError.value = ''
  const rows = parseTable(sourceText.value)
  if (!rows.length) { inputError.value = t('import.input.empty'); return }
  const m = autoMap(rows)
  const dataRows = rows.length - (m.hasHeader ? 1 : 0)
  if (dataRows < 1) { inputError.value = t('import.input.empty'); return }
  if (dataRows > MAX_IMPORT_ROWS) { inputError.value = t('import.input.tooMany', { count: dataRows }); return }
  table.value = rows
  mapping.value = m
  step.value = 'map'
}

// ---- columns
const mapping = ref<Mapping>({ hasHeader: false, columns: [] })
const mapError = ref('')
const FIELD_OPTIONS: ColumnField[] = [...IMPORT_FIELDS, 'ignore']
const columnCards = computed(() => {
  const body = table.value.slice(mapping.value.hasHeader ? 1 : 0)
  return mapping.value.columns.map((field, i) => ({
    i,
    field,
    title: (mapping.value.hasHeader ? table.value[0]?.[i] : '') || t('import.map.column', { n: i + 1 }),
    samples: body.map((r) => r[i] ?? '').filter(Boolean).slice(0, 2),
  }))
})
function setField(i: number, field: ColumnField) {
  mapping.value = { ...mapping.value, columns: setColumnField(mapping.value.columns, i, field) }
  mapError.value = ''
}
function toPreview() {
  if (!hasNameColumn(mapping.value.columns)) { mapError.value = t('import.map.needName'); return }
  const columns = settleNames(mapping.value.columns)
  mapping.value = { ...mapping.value, columns }
  const rows = buildDrafts(table.value, mapping.value)
  if (rows.length > MAX_IMPORT_ROWS) { mapError.value = t('import.input.tooMany', { count: rows.length }); return }
  drafts.value = rows
  selected.value = new Set()
  editing.value = null
  filter.value = 'all'
  step.value = 'preview'
}

// ---- preview
const drafts = ref<DraftRow[]>([])
const checked = computed(() => validateDrafts(drafts.value))
const counts = computed(() => countRows(checked.value))
const selected = ref<Set<number>>(new Set())
const editing = ref<number | null>(null)
const filter = ref<'all' | 'problems'>('all')
const bulkClass = ref<CategoryKey | ''>('')
// "To fix" keeps the row being edited in view, so it does not vanish the moment it becomes valid.
const shown = computed(() => (filter.value === 'all'
  ? checked.value
  : checked.value.filter((r) => r.status !== 'ok' || r.warnings.length || r.draft.key === editing.value)))

function toggle(key: number) {
  const next = new Set(selected.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  selected.value = next
}
const selectFlagged = () => { selected.value = new Set(checked.value.filter((r) => r.status === 'class').map((r) => r.draft.key)) }
const selectAll = () => { selected.value = new Set(drafts.value.map((d) => d.key)) }
const clearSelection = () => { selected.value = new Set() }
function applyClass() {
  if (!bulkClass.value) return
  const cat = bulkClass.value
  drafts.value = drafts.value.map((d) => (selected.value.has(d.key) ? { ...d, licence_category: cat, categoryFlag: false } : d))
  selected.value = new Set()
  bulkClass.value = ''
}
function patch(key: number, change: Partial<DraftRow>) {
  drafts.value = drafts.value.map((d) => (d.key === key ? { ...d, ...change, ...(change.licence_category ? { categoryFlag: false } : {}) } : d))
}
function remove(key: number) {
  drafts.value = drafts.value.filter((d) => d.key !== key)
  if (selected.value.has(key)) toggle(key)
  if (editing.value === key) editing.value = null
}
async function edit(key: number) {
  editing.value = editing.value === key ? null : key
  await nextTick()
  document.getElementById(`imp-name-${key}`)?.focus({ preventScroll: true })
}
const rowName = (r: CheckedRow) => r.draft.full_name.trim() || t('import.preview.noName')
function statusText(r: CheckedRow) {
  return r.status === 'duplicate' ? t('import.preview.status.duplicate', { line: r.duplicateOf ?? '' }) : t(`import.preview.status.${r.status}`)
}
const STATUS_TAG: Record<CheckedRow['status'], string> = { ok: 'tag-brand', class: 'tag-amber', duplicate: 'tag-muted', name: 'tag-danger', phone: 'tag-danger', id: 'tag-danger' }

// ---- import
const importing = ref(false)
interface Outcome { created: number; duplicates: number; invalid: Array<{ key: number; line: number; name: string; reason: string }>; skippedBefore: number }
const outcome = ref<Outcome | null>(null)

async function runImport() {
  const payload = toRpcRows(checked.value)
  if (!payload.length || importing.value) return
  importing.value = true
  try {
    const res = unwrap(await supabase.rpc('import_students', { p_rows: payload.map((p) => p.row) as unknown as Json }))
    const out: Outcome = { created: 0, duplicates: 0, invalid: [], skippedBefore: checked.value.length - payload.length }
    for (const r of res) {
      const src = payload[r.row_index]
      if (r.status === 'created') out.created++
      else if (r.status === 'duplicate') out.duplicates++
      else out.invalid.push({ key: src?.key ?? r.row_index, line: src?.line ?? r.row_index + 1, name: src?.row.full_name ?? '', reason: t(`import.result.reasons.${rpcReason(r.status, r.reason)}`) })
    }
    outcome.value = out
    step.value = 'result'
    if (out.created) emit('done')
  } catch (e) {
    toast.error(errorCode(e) === 'import_too_large' ? t('import.errors.tooLarge') : humanError(e))
  } finally {
    importing.value = false
  }
}

// ---- invites and closing
const inviteToken = ref<string | null>(null)
const inviting = ref(false)
async function sendInvite() {
  if (inviting.value || !auth.instructorId) return
  inviting.value = true
  try {
    const inv = (await activeInvitation(null, auth.instructorId)) ?? (await createInvitation(auth.instructorId, null))
    inviteToken.value = inv.token
    finish()
  } catch (e) {
    toast.error(humanError(e))
  } finally {
    inviting.value = false
  }
}
function reset() {
  step.value = 'input'
  pasted.value = ''
  file.value = null
  inputError.value = ''
  mapError.value = ''
  table.value = []
  mapping.value = { hasHeader: false, columns: [] }
  drafts.value = []
  selected.value = new Set()
  editing.value = null
  outcome.value = null
}
function finish() {
  emit('done')
  emit('close')
  reset()
}
// Closing half-way keeps the work; closing on the result starts fresh next time.
watch(() => props.open, (open) => { if (!open && step.value === 'result') reset() })

const STEPS: Step[] = ['input', 'map', 'preview', 'result']
const stepIndex = computed(() => STEPS.indexOf(step.value))
</script>

<template>
  <BottomSheet :open="!!open" :title="step === 'result' ? t('import.result.title') : t('import.title')" @close="emit('close')">
    <div class="mb-3 flex gap-1" aria-hidden="true">
      <span v-for="(s, i) in STEPS" :key="s" class="h-1 flex-1 rounded-full" :class="i <= stepIndex ? 'bg-plate' : 'bg-paper-2'" />
    </div>

    <div class="grid max-h-[72dvh] gap-4 overflow-y-auto overscroll-contain pb-1" data-testid="import-sheet">
      <!-- 1. input -->
      <template v-if="step === 'input'">
        <p class="text-sm leading-relaxed text-ink-2">{{ t('import.input.intro') }}</p>
        <div v-if="file" class="card flex items-center gap-3 p-3" data-testid="import-file">
          <FileUp :size="20" class="shrink-0 text-ink-2" />
          <p class="clamp-2 min-w-0 flex-1 text-sm font-semibold" dir="auto">{{ t('import.input.fileRows', { name: file.name, count: file.rows }) }}</p>
          <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('import.input.clearFile')" @click="file = null"><X :size="18" /></button>
        </div>
        <label v-else class="field">
          <span class="field-label">{{ t('import.input.pasteLabel') }}</span>
          <textarea v-model="pasted" class="input paste" rows="5" dir="auto" spellcheck="false" :placeholder="t('import.input.pastePlaceholder')" data-testid="import-paste" />
        </label>

        <div class="flex items-center gap-3 text-xs text-muted" aria-hidden="true"><span class="h-px flex-1 bg-line" />{{ t('import.input.or') }}<span class="h-px flex-1 bg-line" /></div>

        <div class="grid gap-1.5">
          <input ref="fileInput" type="file" accept=".csv,text/csv,.txt,text/plain" class="sr-only" tabindex="-1" aria-hidden="true" data-testid="import-file-input" @change="onFile" />
          <button type="button" class="btn btn-secondary btn-block" @click="fileInput?.click()"><FileUp :size="18" />{{ t('import.input.file') }}</button>
          <p class="text-xs leading-relaxed text-muted">{{ t('import.input.fileHint') }}</p>
        </div>

        <div class="grid gap-1 rounded-2xl bg-paper-2 p-3">
          <p class="text-xs leading-relaxed text-ink-2">{{ t('import.input.templateHint') }}</p>
          <button type="button" class="btn btn-ghost btn-sm -ms-2 justify-self-start" data-testid="import-template" @click="downloadTemplate"><Download :size="16" />{{ t('import.input.template') }}</button>
        </div>

        <p v-if="inputError" class="field-error" role="alert">{{ inputError }}</p>
        <button type="button" class="btn btn-plate btn-lg btn-block" :disabled="!sourceText.trim()" data-testid="import-next" @click="readInput">
          {{ t('import.input.next') }}<ArrowRight :size="18" class="dir-icon" />
        </button>
      </template>

      <!-- 2. columns -->
      <template v-else-if="step === 'map'">
        <p class="text-sm leading-relaxed text-ink-2">{{ t('import.map.intro') }}</p>
        <label class="flex items-center gap-2.5 text-sm font-semibold">
          <input v-model="mapping.hasHeader" type="checkbox" class="check" />
          {{ t('import.map.hasHeader') }}
        </label>
        <ul class="grid gap-2" data-testid="import-columns">
          <li v-for="c in columnCards" :key="c.i" class="card grid gap-2 p-3 sm:grid-cols-2 sm:items-center">
            <div class="min-w-0">
              <p class="clamp-2 text-sm font-bold" dir="auto">{{ c.title }}</p>
              <p v-for="(s, k) in c.samples" :key="k" class="clamp-2 text-xs text-muted" dir="auto">{{ s }}</p>
            </div>
            <select
              class="input" :value="c.field" :aria-label="t('import.map.fieldFor', { name: c.title })" :data-testid="`import-col-${c.i}`"
              @change="setField(c.i, ($event.target as HTMLSelectElement).value as ColumnField)"
            >
              <option v-for="f in FIELD_OPTIONS" :key="f" :value="f">{{ t(`import.map.fields.${f}`) }}</option>
            </select>
          </li>
        </ul>
        <p v-if="mapError" class="field-error" role="alert">{{ mapError }}</p>
        <div class="grid grid-cols-[auto_1fr] gap-2">
          <button type="button" class="btn btn-secondary btn-lg" @click="step = 'input'">{{ t('common.actions.back') }}</button>
          <button type="button" class="btn btn-plate btn-lg wrap" data-testid="import-to-preview" @click="toPreview">{{ t('import.map.next') }}</button>
        </div>
      </template>

      <!-- 3. preview -->
      <template v-else-if="step === 'preview'">
        <div class="flex flex-wrap gap-1.5" data-testid="import-counts">
          <span class="tag tag-brand"><Check :size="12" />{{ t('import.preview.ready', { count: counts.ok }) }}</span>
          <span v-if="counts.needClass" class="tag tag-amber">{{ t('import.preview.needClass', { count: counts.needClass }) }}</span>
          <span v-if="counts.skip" class="tag tag-muted">{{ t('import.preview.skip', { count: counts.skip }) }}</span>
        </div>

        <div v-if="counts.needClass" class="flex gap-2.5 rounded-2xl bg-amber-100 p-3 text-sm text-ink" role="status">
          <AlertTriangle :size="18" class="mt-0.5 shrink-0 text-amber" />
          <div class="grid gap-2">
            <p class="leading-relaxed">{{ t('import.preview.classBanner') }}</p>
            <button type="button" class="btn btn-secondary btn-sm justify-self-start wrap" data-testid="import-select-flagged" @click="selectFlagged">{{ t('import.preview.selectFlagged') }}</button>
          </div>
        </div>

        <!-- bulk: set class for the selected rows -->
        <div v-if="selected.size" class="cockpit grid gap-2 p-3" data-testid="import-bulk">
          <div class="relative flex flex-wrap items-center gap-2">
            <p class="flex-1 text-sm font-bold">{{ t('import.preview.selected', { count: selected.size }) }}</p>
            <button type="button" class="btn btn-sm bulk-ghost" @click="clearSelection">{{ t('import.preview.clearSelection') }}</button>
          </div>
          <div class="relative grid grid-cols-[1fr_auto] gap-2">
            <select v-model="bulkClass" class="input" :aria-label="t('import.preview.setClass')" data-testid="import-bulk-class">
              <option value="" disabled>{{ t('import.preview.pickClass') }}</option>
              <option v-for="k in CATEGORY_KEYS" :key="k" :value="k">{{ categoryCode(k) }} · {{ CATEGORY_NAMES[k] }}</option>
            </select>
            <button type="button" class="btn btn-plate" :disabled="!bulkClass" data-testid="import-bulk-apply" @click="applyClass">{{ t('import.preview.apply') }}</button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <div class="flex gap-1.5" role="group" :aria-label="t('import.preview.filters.aria')">
            <button
              v-for="f in (['all', 'problems'] as const)" :key="f" type="button" class="filter rounded-full px-3 py-1.5 text-xs font-bold"
              :class="filter === f ? 'bg-asphalt text-white' : 'bg-surface text-ink-2 shadow-[0_0_0_1px_var(--color-line)]'" :aria-pressed="filter === f" @click="filter = f"
            >
              {{ t(`import.preview.filters.${f}`) }}
            </button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm ms-auto" @click="selectAll">{{ t('import.preview.selectAll') }}</button>
        </div>

        <ul class="grid gap-2" data-testid="import-rows">
          <li v-for="r in shown" :key="r.draft.key" class="card p-3" :class="{ 'row-flag': r.status === 'class' }" data-testid="import-row" :data-status="r.status">
            <div class="flex items-start gap-2.5">
              <input type="checkbox" class="check mt-1" :checked="selected.has(r.draft.key)" :aria-label="t('import.preview.select', { name: rowName(r) })" @change="toggle(r.draft.key)" />
              <div class="min-w-0 flex-1">
                <div class="flex items-start gap-2">
                  <p class="clamp-2 min-w-0 flex-1 font-bold leading-snug" :class="{ 'text-muted': !r.draft.full_name.trim() }" dir="auto">{{ rowName(r) }}</p>
                  <span class="tag shrink-0" :class="STATUS_TAG[r.status]">{{ statusText(r) }}</span>
                </div>
                <p class="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                  <span>{{ t('import.preview.row', { n: r.draft.line }) }}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    class="grid h-5 min-w-5 place-items-center rounded px-1 text-[0.6875rem] font-bold"
                    :class="r.draft.licence_category ? 'bg-paper-2 text-ink' : 'bg-amber-100 text-ink'" dir="ltr"
                    :title="r.draft.licence_category ? CATEGORY_NAMES[r.draft.licence_category] : undefined"
                  >{{ r.draft.licence_category ? categoryCode(r.draft.licence_category) : '?' }}</span>
                  <span aria-hidden="true">·</span>
                  <bdi v-if="r.phone" dir="ltr">{{ formatIsraeliPhone(r.phone) }}</bdi>
                  <bdi v-else-if="r.draft.phone" dir="ltr" class="text-danger">{{ r.draft.phone }}</bdi>
                  <span v-else>{{ t('import.preview.noPhone') }}</span>
                  <template v-if="r.draft.id_number">
                    <span aria-hidden="true">·</span>
                    <bdi dir="ltr" :class="{ 'text-danger': r.status === 'id' }">{{ r.idNumber ?? r.draft.id_number }}</bdi>
                  </template>
                  <template v-if="r.birthDate">
                    <span aria-hidden="true">·</span>
                    <bdi dir="ltr">{{ formatDate(`${r.birthDate}T12:00:00`) }}</bdi>
                  </template>
                </p>
                <p v-if="r.draft.categoryFlag && r.draft.categoryRaw" class="mt-1 text-xs text-ink-2" dir="auto">{{ t('import.preview.inFile', { text: r.draft.categoryRaw }) }}</p>
                <p v-for="w in r.warnings" :key="w" class="mt-1 text-xs text-amber-ink">{{ t(`import.preview.warnings.${w}`) }}</p>
              </div>
            </div>

            <div v-if="editing === r.draft.key" class="mt-3 grid gap-3 border-t border-line pt-3">
              <label class="field">
                <span class="field-label">{{ t('import.map.fields.full_name') }}</span>
                <input :id="`imp-name-${r.draft.key}`" class="input" dir="auto" :value="r.draft.full_name" :aria-invalid="r.status === 'name'" @input="patch(r.draft.key, { full_name: ($event.target as HTMLInputElement).value })" />
              </label>
              <div class="grid grid-cols-2 gap-2">
                <label class="field">
                  <span class="field-label">{{ t('import.map.fields.phone') }}</span>
                  <input class="input input-ltr" inputmode="tel" :value="r.draft.phone" :aria-invalid="r.status === 'phone'" @input="patch(r.draft.key, { phone: ($event.target as HTMLInputElement).value })" />
                </label>
                <label class="field">
                  <span class="field-label">{{ t('import.map.fields.id_number') }}</span>
                  <input class="input input-ltr" inputmode="numeric" :value="r.draft.id_number" :aria-invalid="r.status === 'id'" @input="patch(r.draft.key, { id_number: ($event.target as HTMLInputElement).value })" />
                </label>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <label class="field">
                  <span class="field-label">{{ t('import.map.fields.licence_category') }}</span>
                  <select class="input" :value="r.draft.licence_category" :aria-invalid="r.status === 'class'" @change="patch(r.draft.key, { licence_category: ($event.target as HTMLSelectElement).value as CategoryKey })">
                    <option value="" disabled>{{ t('import.preview.pickClass') }}</option>
                    <option v-for="k in CATEGORY_KEYS" :key="k" :value="k">{{ categoryCode(k) }} · {{ CATEGORY_NAMES[k] }}</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field-label">{{ t('import.map.fields.birth_date') }}</span>
                  <input class="input input-ltr" inputmode="numeric" placeholder="dd/mm/yyyy" :value="r.draft.birth_date" @input="patch(r.draft.key, { birth_date: ($event.target as HTMLInputElement).value })" />
                </label>
              </div>
              <button type="button" class="btn btn-secondary btn-sm justify-self-end" @click="editing = null">{{ t('import.preview.editDone') }}</button>
            </div>

            <div class="mt-2 flex justify-end gap-1">
              <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('import.preview.edit', { name: rowName(r) })" :aria-expanded="editing === r.draft.key" @click="edit(r.draft.key)"><Pencil :size="17" /></button>
              <button type="button" class="btn btn-ghost btn-icon text-danger" :aria-label="t('import.preview.remove', { name: rowName(r) })" @click="remove(r.draft.key)"><Trash2 :size="17" /></button>
            </div>
          </li>
        </ul>
        <p v-if="!shown.length" class="py-4 text-center text-sm text-muted">{{ filter === 'problems' ? t('import.preview.noProblems') : t('import.preview.nothing') }}</p>

        <div class="footer sticky bottom-0 grid grid-cols-[auto_1fr] gap-2 bg-surface pt-2">
          <button type="button" class="btn btn-secondary btn-lg" :disabled="importing" @click="step = 'map'">{{ t('common.actions.back') }}</button>
          <button type="button" class="btn btn-plate btn-lg wrap" :disabled="!counts.ok || importing" data-testid="import-run" @click="runImport">
            <Spinner v-if="importing" />
            {{ importing ? t('import.preview.importing') : counts.ok ? t('import.preview.import', { count: counts.ok }) : t('import.preview.nothing') }}
          </button>
        </div>
      </template>

      <!-- 4. result -->
      <template v-else-if="step === 'result' && outcome">
        <div class="cockpit fade-up p-5" data-testid="import-result">
          <p class="relative display num" dir="ltr">{{ outcome.created }}</p>
          <p class="relative mt-1 text-sm font-semibold text-white/80">{{ t('import.result.created', { count: outcome.created }) }}</p>
        </div>
        <ul v-if="outcome.duplicates || outcome.invalid.length || outcome.skippedBefore" class="card fade-up-2 grid gap-2 p-4 text-sm">
          <li v-if="outcome.duplicates" class="text-ink-2">{{ t('import.result.duplicates', { count: outcome.duplicates }) }}</li>
          <li v-if="outcome.skippedBefore" class="text-ink-2">{{ t('import.result.skippedBefore', { count: outcome.skippedBefore }) }}</li>
          <li v-if="outcome.invalid.length" class="grid gap-1">
            <p class="font-semibold text-danger">{{ t('import.result.invalid', { count: outcome.invalid.length }) }}</p>
            <p v-for="x in outcome.invalid" :key="x.key" class="text-xs text-ink-2">
              <bdi>{{ t('import.preview.row', { n: x.line }) }}</bdi> · <bdi>{{ x.name }}</bdi> · {{ x.reason }}
            </p>
          </li>
        </ul>
        <div v-if="outcome.created" class="card fade-up-3 grid gap-2 p-4">
          <p class="font-bold">{{ t('import.result.invitesTitle') }}</p>
          <p class="text-sm leading-relaxed text-ink-2">{{ t('import.result.invitesText') }}</p>
          <button type="button" class="btn btn-secondary btn-block mt-1" :disabled="inviting" data-testid="import-invite" @click="sendInvite">
            <Spinner v-if="inviting" /><Link2 v-else :size="18" />{{ t('import.result.sendInvite') }}
          </button>
        </div>
        <button type="button" class="btn btn-plate btn-lg btn-block" data-testid="import-finish" @click="finish">{{ t('import.result.finish') }}</button>
      </template>
    </div>
  </BottomSheet>
  <InviteSheet :open="!!inviteToken" :token="inviteToken" @close="inviteToken = null" />
</template>

<style scoped>
.paste { min-height: 8rem; resize: vertical; font-size: 0.875rem; line-height: 1.5; white-space: pre; overflow-x: auto; }
.check { width: 1.25rem; height: 1.25rem; flex-shrink: 0; accent-color: var(--color-ink); }
.wrap { white-space: normal; text-align: center; line-height: 1.25; }
.row-flag { box-shadow: 0 0 0 1.5px var(--color-amber), var(--shadow-card); }
.text-amber-ink { color: #93520a; }
.bulk-ghost { background: rgb(255 255 255 / 0.1); color: #fff; }
.footer { box-shadow: 0 -12px 12px -12px rgb(11 13 18 / 0.12); }
.filter { transition: background-color var(--dur), color var(--dur); }
@media (prefers-reduced-motion: reduce) { .filter { transition: none; } }
</style>
