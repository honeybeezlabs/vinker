// The language the signed-in reader wants other people's text in: a student's spoken language
// (else the app language), an instructor's app language.
import { computed } from 'vue'
import { locale } from '@/i18n'
import { targetLanguage } from '@/lib/translate'
import { useAuthStore } from '@/stores/auth'

export function useReaderLanguage() {
  const auth = useAuthStore()
  return computed(() => targetLanguage({ role: auth.role, spokenLanguage: auth.student?.spoken_language, appLocale: locale.value }))
}
