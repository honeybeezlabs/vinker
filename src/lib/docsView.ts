// Small helpers shared by the instructor's and the student's document screens:
// sizes, file names, the short hash and a clean printable page for a signed document.
import { t } from '@/i18n'
import type { SignRequest } from '@/lib/platform'
import { textDir } from '@/lib/signTemplates'
import { formatDate, formatTime } from '@/lib/time'

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return t('docs.size.kb', { n: Math.max(1, Math.round(bytes / 1024)) })
  return t('docs.size.mb', { n: (bytes / (1024 * 1024)).toFixed(1) })
}

/** "3f9a1c2e…8b07d4aa": enough to compare by eye, short enough for a phone. */
export const shortHash = (hex: string) => (hex.length > 20 ? `${hex.slice(0, 8)}…${hex.slice(-8)}` : hex)

const EXT: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif',
}
export function fileNameFor(title: string, mime: string): string {
  const base = title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'
  const ext = EXT[mime]
  return ext && !base.toLowerCase().endsWith(`.${ext}`) ? `${base}.${ext}` : base
}

export const isImage = (mime: string) => mime.startsWith('image/')
export const isPdf = (mime: string) => mime === 'application/pdf'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** The page that gets printed: the exact text, the signature, who and when, and the full hash. */
export function signedDocumentHtml(req: SignRequest): string {
  const dir = textDir(`${req.title}\n${req.body}`)
  const lang = document.documentElement.lang || 'he'
  const uiDir = document.documentElement.dir || 'rtl'
  const when = req.signed_at ? `${formatDate(req.signed_at)} ${formatTime(req.signed_at)}` : ''
  const sig = req.signature && req.signature.startsWith('data:image/png;base64,') ? req.signature : ''
  return `<!doctype html><html lang="${esc(lang)}" dir="${esc(uiDir)}"><head><meta charset="utf-8">
<title>${esc(t('docs.signed.printTitle', { title: req.title }))}</title>
<style>
  @page { margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Rubik Variable', 'Heebo Variable', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; color: #0b0d12; font-size: 12pt; line-height: 1.6; }
  h1 { font-size: 18pt; margin: 0 0 10pt; line-height: 1.25; }
  .doc { white-space: pre-wrap; overflow-wrap: anywhere; }
  .sign { margin-top: 24pt; padding-top: 12pt; border-top: 1px solid #cfd3da; break-inside: avoid; }
  .sign img { display: block; max-width: 70mm; max-height: 32mm; margin: 4pt 0 8pt; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3pt 12pt; margin: 0; font-size: 10.5pt; }
  dt { color: #6b7280; }
  dd { margin: 0; }
  .ltr { direction: ltr; unicode-bidi: isolate; font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 9pt; overflow-wrap: anywhere; }
  .foot { margin-top: 16pt; font-size: 9pt; color: #6b7280; }
</style></head><body>
<main dir="${dir}">
  <h1>${esc(req.title)}</h1>
  <div class="doc">${esc(req.body)}</div>
</main>
<section class="sign">
  ${sig ? `<img src="${esc(sig)}" alt="${esc(t('docs.signed.signatureAlt', { name: req.signer_name ?? '' }))}">` : ''}
  <dl>
    <dt>${esc(t('docs.signed.by'))}</dt><dd>${esc(req.signer_name ?? '')}</dd>
    <dt>${esc(t('docs.signed.at'))}</dt><dd><bdi dir="ltr">${esc(when)}</bdi></dd>
    <dt>${esc(t('docs.signed.hash'))}</dt><dd class="ltr">${esc(req.body_sha256)}</dd>
  </dl>
  <p class="foot">${esc(t('docs.signed.printFooter'))}</p>
</section>
</body></html>`
}

/** Print through a hidden frame, so the app itself never shows up on paper. */
export function printSignedDocument(req: SignRequest) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;'
  frame.srcdoc = signedDocumentHtml(req)
  const cleanup = () => setTimeout(() => frame.remove(), 500)
  frame.onload = () => {
    const w = frame.contentWindow
    if (!w) return cleanup()
    w.addEventListener('afterprint', cleanup, { once: true })
    w.focus()
    w.print()
    setTimeout(() => { if (frame.isConnected) frame.remove() }, 120_000)
  }
  document.body.appendChild(frame)
}
