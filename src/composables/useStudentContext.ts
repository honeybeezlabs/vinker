// The student's instructor: name, phone and booking rules. Loaded once per session.
import { ref } from 'vue'
import { instructorProfile, instructorRules } from '@/lib/api'
import type { Instructor } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'

const rules = ref<Instructor | null>(null)
const instructor = ref<{ full_name: string; phone: string | null } | null>(null)
let loaded: Promise<void> | null = null

export function useStudentContext() {
  const auth = useAuthStore()
  function ensure() {
    if (!loaded) {
      loaded = (async () => {
        const id = auth.student?.instructor_id
        if (!id) return
        const [r, p] = await Promise.all([instructorRules(id), instructorProfile(id)])
        rules.value = r
        instructor.value = p
      })().catch(() => { loaded = null })
    }
    return loaded
  }
  /** Student may still cancel / move this lesson under the instructor's notice rule. */
  function canChange(startsAt: string, now = new Date()) {
    const hours = rules.value?.cancel_notice_hours ?? 24
    return new Date(startsAt).getTime() - now.getTime() >= hours * 3600_000
  }
  return { rules, instructor, ensure, canChange }
}
