<script setup lang="ts">
// The privacy policy or the terms, in the reading layout. Used by the /privacy and /terms pages
// and inside a sheet (sign-up form, consent banner) so the reader never loses their place.
// A section body is plain text: blank lines separate paragraphs, lines starting with "- " are a list.
import { computed } from 'vue'
import { FileWarning } from '@lucide/vue'
import { t } from '@/i18n'
import { DELETION_DAYS, TERMS_VERSION } from '@/lib/legal'
import { formatDate, israelDateTime } from '@/lib/time'

const props = defineProps<{ doc: 'privacy' | 'terms' | 'accessibility'; compact?: boolean }>()

const SECTIONS = {
  privacy: ['summary', 'who', 'collect', 'why', 'sees', 'storage', 'docs', 'outside', 'noads', 'pilot', 'retention', 'rights', 'minors', 'incidents', 'changes', 'contact'],
  terms: ['summary', 'service', 'account', 'instructors', 'students', 'docs', 'use', 'pilot', 'liability', 'ending', 'changes', 'law', 'contact'],
  accessibility: ['summary', 'done', 'limits', 'contact', 'updated'],
} as const

type Block = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] }
function parse(body: string): Block[] {
  const out: Block[] = []
  for (const chunk of body.split(/\n{2,}/)) {
    for (const line of chunk.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const last = out[out.length - 1]
      if (line.startsWith('- ')) {
        if (last?.kind === 'ul') last.items.push(line.slice(2))
        else out.push({ kind: 'ul', items: [line.slice(2)] })
      } else {
        out.push({ kind: 'p', text: line })
      }
    }
  }
  return out
}

const sections = computed(() => SECTIONS[props.doc].map((key) => ({
  key,
  id: `${props.doc}-${key}`,
  title: t(`legal.${props.doc}.sections.${key}.title`),
  blocks: parse(t(`legal.${props.doc}.sections.${key}.body`, { days: DELETION_DAYS })),
})))
const versionLabel = computed(() => t('legal.version', { version: formatDate(israelDateTime(TERMS_VERSION, '12:00')) }))

// In-page jumps scroll the section into view; a #hash would go through the router (which scrolls to the top).
function jump(id: string) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}
</script>

<template>
  <article class="legal" :data-testid="`legal-${doc}`">
    <header v-if="!compact" class="cockpit fade-up mb-5 p-5">
      <span v-if="doc !== 'accessibility'" class="tag tag-plate mb-3">{{ t('legal.draft.stamp') }}</span>
      <h1 class="h1 text-white hyphens-auto [overflow-wrap:anywhere]">{{ t(`legal.${doc}.title`) }}</h1>
      <p class="mt-2 text-[0.9375rem] leading-relaxed text-white/75">{{ t(`legal.${doc}.lead`) }}</p>
      <div class="lane my-4" aria-hidden="true" />
      <p class="num text-sm font-semibold text-white/60">{{ versionLabel }}</p>
    </header>
    <p v-else class="num mb-3 text-sm font-semibold text-muted">{{ versionLabel }}</p>

    <!-- The accessibility statement is not waiting on a lawyer; the privacy policy and terms are. -->
    <aside v-if="doc !== 'accessibility'" class="draft fade-up-2 mb-6 flex gap-3 rounded-2xl p-4" role="note" data-testid="legal-draft">
      <FileWarning :size="22" class="mt-0.5 shrink-0" aria-hidden="true" />
      <div class="min-w-0">
        <p class="font-bold">{{ t('legal.draft.title') }}</p>
        <p class="mt-1 text-sm leading-relaxed">{{ t('legal.draft.body') }}</p>
      </div>
    </aside>

    <nav v-if="!compact" class="fade-up-2 mb-8" :aria-label="t('legal.onThisPage')">
      <p class="eyebrow mb-2">{{ t('legal.onThisPage') }}</p>
      <ol class="card toc overflow-hidden">
        <li v-for="(s, i) in sections" :key="s.key">
          <button type="button" class="row w-full text-start" @click="jump(s.id)">
            <span class="num w-6 shrink-0 text-sm font-bold text-muted">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1 text-[0.9375rem] font-semibold">{{ s.title }}</span>
          </button>
        </li>
      </ol>
    </nav>

    <section v-for="(s, i) in sections" :id="s.id" :key="s.key" class="section">
      <h2 class="section-title"><span class="num section-n" aria-hidden="true">{{ i + 1 }}</span>{{ s.title }}</h2>
      <template v-for="(b, j) in s.blocks" :key="j">
        <p v-if="b.kind === 'p'" class="para">{{ b.text }}</p>
        <ul v-else class="list">
          <li v-for="(item, k) in b.items" :key="k">{{ item }}</li>
        </ul>
      </template>
    </section>
  </article>
</template>

<style scoped>
.legal { color: var(--color-ink); }
.draft { background: var(--color-amber-100); color: #7a4306; box-shadow: inset 0 0 0 1.5px rgb(247 144 9 / 0.35); }

.toc { list-style: none; margin: 0; padding: 0; }
.toc li + li { border-top: 1px solid var(--color-line); }
.toc .row + .row { border-top: 0; }

.section { scroll-margin-top: 1rem; padding-block: 1.25rem; }
.section + .section { border-top: 1px solid var(--color-line); }
.section-title {
  display: flex; align-items: baseline; gap: 0.625rem;
  font-size: 1.1875rem; line-height: 1.3; font-weight: 700; letter-spacing: -0.01em; margin-bottom: 0.625rem;
  text-wrap: balance;
}
.section-n {
  display: inline-grid; place-items: center; flex-shrink: 0; min-width: 1.625rem; height: 1.625rem; padding-inline: 0.25rem;
  border-radius: 0.5rem; background: var(--color-asphalt); color: var(--color-plate); font-size: 0.8125rem;
  transform: translateY(-0.0625rem);
}
.para { font-size: 1rem; line-height: 1.75; color: var(--color-ink-2); text-wrap: pretty; overflow-wrap: anywhere; }
.para + .para, .list + .para, .para + .list { margin-top: 0.75rem; }
.list { display: grid; gap: 0.5rem; padding-inline-start: 1.25rem; list-style: disc; }
.list li { font-size: 1rem; line-height: 1.7; color: var(--color-ink-2); text-wrap: pretty; overflow-wrap: anywhere; padding-inline-start: 0.125rem; }
.list li::marker { color: var(--color-plate-2); }
</style>
