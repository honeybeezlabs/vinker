<script setup lang="ts">
// "Registered with the Ministry of Transport": the instructor finds the licensed school they teach
// under in the public registry; the server checks it and, when their name is the school's manager,
// marks it verified. Shown as a badge on the public page.
import { onMounted, ref } from 'vue'
import { BadgeCheck, Building2, Search, X } from '@lucide/vue'
import { t } from '@/i18n'
import { linkSchool, myRegistryLink, searchSchools, unlinkSchool, type RegistryLink, type RegistrySchool } from '@/lib/registry'
import { humanError } from '@/lib/errors'
import { useToast } from '@/composables/useToast'
import Spinner from '@/components/ui/Spinner.vue'

const toast = useToast()
const link = ref<RegistryLink | null>(null)
const q = ref('')
const results = ref<RegistrySchool[] | null>(null)
const searching = ref(false)
const busy = ref<number | 'unlink' | null>(null)

onMounted(async () => { link.value = await myRegistryLink().catch(() => null) })

async function search() {
  searching.value = true
  try { results.value = await searchSchools(q.value) } catch (e) { toast.error(humanError(e)) } finally { searching.value = false }
}
async function choose(s: RegistrySchool) {
  busy.value = s.code
  try {
    link.value = await linkSchool(s.code)
    results.value = null; q.value = ''
    toast.success(link.value.status === 'verified' ? t('registry.verifiedToast') : t('registry.linkedToast'))
  } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
async function unlink() {
  busy.value = 'unlink'
  try { await unlinkSchool(); link.value = null } catch (e) { toast.error(humanError(e)) } finally { busy.value = null }
}
</script>

<template>
  <section data-testid="registry-card">
    <h2 class="h2 mb-1">{{ t('registry.title') }}</h2>
    <p class="mb-3 text-sm text-muted">{{ t('registry.lead') }}</p>

    <div v-if="link" class="card flex items-start gap-3 p-4" data-testid="registry-link">
      <span class="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" :class="link.status === 'verified' ? 'bg-brand-50 text-brand' : 'bg-paper-2 text-ink-2'">
        <BadgeCheck v-if="link.status === 'verified'" :size="22" /><Building2 v-else :size="21" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="font-bold leading-tight">{{ link.school_name }}</p>
        <p class="text-sm text-muted">{{ t('registry.code', { code: link.school_code }) }}<template v-if="link.region"> · {{ link.region }}</template></p>
        <p class="mt-1 text-sm font-semibold" :class="link.status === 'verified' ? 'text-brand' : 'text-ink-2'" data-testid="registry-status">
          {{ link.status === 'verified' ? t('registry.verified') : t('registry.linked', { manager: link.manager || '—' }) }}
        </p>
      </div>
      <button type="button" class="btn btn-ghost btn-icon shrink-0" :aria-label="t('registry.unlink')" :disabled="busy === 'unlink'" @click="unlink"><X :size="18" /></button>
    </div>

    <template v-else>
      <form class="flex gap-2" role="search" @submit.prevent="search">
        <label class="sr-only" for="registry-q">{{ t('registry.searchLabel') }}</label>
        <input id="registry-q" v-model="q" class="input min-w-0 flex-1" :placeholder="t('registry.placeholder')" data-testid="registry-q" />
        <button type="submit" class="btn btn-secondary shrink-0" :disabled="searching || q.trim().length < 2" data-testid="registry-search">
          <Spinner v-if="searching" /><Search v-else :size="18" />{{ t('registry.search') }}
        </button>
      </form>
      <p v-if="results && !results.length" class="mt-3 text-sm text-muted">{{ t('registry.none') }}</p>
      <ul v-else-if="results" class="card mt-3 divide-y divide-line" data-testid="registry-results">
        <li v-for="s in results" :key="s.code">
          <button type="button" class="flex w-full items-center gap-3 p-3 text-start hover:bg-paper" :disabled="busy !== null" @click="choose(s)">
            <span class="min-w-0 flex-1">
              <span class="block font-semibold leading-tight">{{ s.name }}</span>
              <span class="block text-sm text-muted">{{ s.manager }} · {{ s.region }} · {{ t('registry.code', { code: s.code }) }}</span>
            </span>
            <Spinner v-if="busy === s.code" /><span v-else class="tag tag-muted shrink-0">{{ t('registry.pick') }}</span>
          </button>
        </li>
      </ul>
      <p class="mt-2 text-xs text-muted">{{ t('registry.source') }}</p>
    </template>
  </section>
</template>
