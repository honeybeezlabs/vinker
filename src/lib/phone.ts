/** Normalise what an Israeli types ("052-123-4567", "0521234567", "+972 52 123 4567") to "+972521234567". */
export function normalizeIsraeliPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '')
  let national: string
  if (digits.startsWith('+972')) national = digits.slice(4)
  else if (digits.startsWith('972')) national = digits.slice(3)
  else if (digits.startsWith('0')) national = digits.slice(1)
  else national = digits
  if (!/^\d{8,9}$/.test(national)) return null
  return `+972${national}`
}

/** "+972521234567" → "052-123-4567" */
export function formatIsraeliPhone(e164: string | null | undefined): string {
  if (!e164) return ''
  // Mobile 05X-XXX-XXXX (9 national digits), landline 0X-XXX-XXXX (8).
  const m = e164.match(/^\+972(\d{2}|\d)(\d{3})(\d{4})$/)
  if (!m) return e164
  const [, a, b, c] = m
  return `0${a}-${b}-${c}`
}

export const telHref = (e164: string) => `tel:${e164}`
export const whatsappHref = (e164: string, text?: string) =>
  `https://wa.me/${e164.replace('+', '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`
