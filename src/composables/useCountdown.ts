// "בעוד שעה ו־12 דק׳", ticking. Past the start it says "עכשיו" until the lesson ends.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { relativeDayLabel } from '@/lib/time'
import { t } from '@/i18n'

export function useCountdown(target: () => string | null | undefined) {
  const now = ref(new Date())
  let timer: number | undefined
  onMounted(() => { timer = window.setInterval(() => (now.value = new Date()), 15_000) })
  onUnmounted(() => window.clearInterval(timer))

  const label = computed(() => {
    const iso = target()
    if (!iso) return ''
    const m = Math.round((new Date(iso).getTime() - now.value.getTime()) / 60000)
    if (m <= 0) return t('notifications.countdown.now')
    const minutes = (n: number) => t('notifications.countdown.minutes', { count: n })
    if (m < 60) return t('notifications.countdown.in', { span: minutes(m) })
    const h = Math.floor(m / 60)
    const rest = m % 60
    if (h < 24) {
      const hours = t('notifications.countdown.hours', { count: h })
      return rest ? t('notifications.countdown.inHoursMinutes', { hours, minutes: minutes(rest) }) : t('notifications.countdown.in', { span: hours })
    }
    return relativeDayLabel(iso, now.value)
  })
  return { label, now }
}
