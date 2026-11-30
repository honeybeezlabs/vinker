import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Session } from '@supabase/supabase-js'
import type { RouteLocationRaw } from 'vue-router'
import { getActingInstructor, setActingInstructor, supabase, type Instructor, type Profile, type Student } from '@/lib/supabase'
import { myTeam, myPermissions, type Permission, type Permissions, mySchoolName, type TeamMember } from '@/lib/team'
import { invalidate } from '@/composables/useAsync'
import { LOCALES, locale, setLocale, type Locale } from '@/i18n'

const PENDING_INVITE = 'hege:pending-invite'
// The employee whose diary the owner is running, for this tab only.
const ACTING = 'hege:acting'
const readActing = () => { try { return sessionStorage.getItem(ACTING) } catch { return null } }
const writeActing = (id: string | null) => {
  try { if (id) sessionStorage.setItem(ACTING, id); else sessionStorage.removeItem(ACTING) } catch { /* private mode: acting lasts until reload */ }
}

export const useAuthStore = defineStore('auth', () => {
  const session = ref<Session | null>(null)
  const profile = ref<Profile | null>(null)
  const instructor = ref<Instructor | null>(null)
  const student = ref<Student | null>(null)
  const ready = ref(false)
  // The team: me first, then the employees I manage (my_team). `actingId` null = my own diary.
  const team = ref<TeamMember[]>([])
  const schoolName = ref<string | null>(null)
  const actingId = ref<string | null>(null)
  const actingInstructor = ref<Instructor | null>(null)
  // What an employed instructor may do in their own app (the owner decides; the database enforces).
  const perms = ref<Permissions>({ money: true, students: true, settings: true })

  const userId = computed(() => session.value?.user.id ?? null)
  /** The instructor whose diary the screens show: the employee while acting, otherwise me. */
  const instructorId = computed(() => actingId.value ?? userId.value)
  /** That instructor's row (prices, rules, defaults). */
  const currentInstructor = computed(() => (actingId.value ? actingInstructor.value : instructor.value))
  const acting = computed(() => !!actingId.value)
  const may = (p: Permission) => acting.value || perms.value[p]
  const actingName = computed(() => team.value.find((m) => m.instructor_id === actingId.value)?.full_name ?? '')
  /** I own a school with at least one employee: the team switch and the team day are mine. */
  const isTeamOwner = computed(() => team.value.length > 1 && team.value[0]?.role === 'owner')
  const employees = computed(() => team.value.filter((m) => !m.is_me))
  /** The school I work for as an employee (it sets my prices), or null. */
  const employedAt = computed(() => (team.value[0]?.role === 'employee' ? schoolName.value ?? '' : null))
  const role = computed<'instructor' | 'student' | null>(() =>
    instructor.value ? 'instructor' : student.value ? 'student' : null,
  )
  const firstName = computed(() => (profile.value?.full_name ?? '').trim().split(/\s+/)[0] ?? '')

  async function loadContext() {
    if (!userId.value) {
      profile.value = instructor.value = student.value = null
      return
    }
    // While acting, my own instructors row is out of reach (the database scopes it to the
    // employee), so it keeps what it had and the employee's row is refreshed instead.
    const actingNow = !!actingId.value
    const [p, i, s] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId.value).maybeSingle(),
      actingNow ? Promise.resolve({ data: instructor.value }) : supabase.from('instructors').select('*').eq('id', userId.value).maybeSingle(),
      supabase.from('students').select('*').eq('profile_id', userId.value).maybeSingle(),
    ])
    profile.value = p.data ?? null
    // The language follows the account across devices.
    const saved = profile.value?.locale
    if (saved && saved !== locale.value && (LOCALES as readonly string[]).includes(saved)) setLocale(saved as Locale)
    instructor.value = i.data ?? null
    student.value = s.data ?? null
    if (actingNow) await loadActing()
  }

  // ---- the team and acting for an employee

  async function loadTeam() {
    if (!instructor.value) { team.value = []; schoolName.value = null; return }
    const [rows, name, p] = await Promise.all([myTeam(), mySchoolName().catch(() => null), myPermissions()])
    team.value = rows
    schoolName.value = name
    perms.value = p
  }

  async function loadActing() {
    const id = actingId.value
    if (!id) { actingInstructor.value = null; return }
    const { data } = await supabase.from('instructors').select('*').eq('id', id).maybeSingle()
    if (actingId.value === id) actingInstructor.value = data ?? null
  }

  function applyActing(id: string | null) {
    actingId.value = id
    setActingInstructor(id)
    writeActing(id)
    if (!id) actingInstructor.value = null
  }

  async function go(to: RouteLocationRaw) {
    // Imported here: the router imports this store.
    const { default: router } = await import('@/router')
    await router.push(to)
  }

  /** Run an employee's diary: every screen now shows theirs. */
  async function startActing(id: string, to: RouteLocationRaw = '/i') {
    if (!team.value.length) await loadTeam()
    const member = team.value.find((m) => m.instructor_id === id)
    if (!member || member.is_me) return stopActing(to)
    applyActing(id)
    actingInstructor.value = null
    await loadActing()
    invalidate('')
    await go(to)
  }

  /** Back to my own diary. */
  async function stopActing(to: RouteLocationRaw = '/i') {
    const was = actingId.value
    applyActing(null)
    if (was) invalidate('')
    await go(to)
  }

  /** After a reload in the same tab: pick up acting again, only if the employee is still mine. */
  async function restoreActing() {
    const saved = readActing()
    if (!saved || !instructor.value) { if (saved) applyActing(null); return }
    try {
      if (!team.value.length) await loadTeam()
      const member = team.value.find((m) => m.instructor_id === saved && !m.is_me)
      if (!member) { applyActing(null); return }
      applyActing(saved)
      await loadActing()
    } catch { applyActing(null) }
  }

  async function onUserChanged() {
    applyActing(null)
    team.value = []
    schoolName.value = null
    await loadContext()
    await loadTeam().catch(() => undefined)
  }

  async function init() {
    if (ready.value) return
    const { data } = await supabase.auth.getSession()
    session.value = data.session
    // My own context first, without the acting header; then acting, if this tab was acting.
    if (getActingInstructor()) setActingInstructor(null)
    await loadContext()
    await loadTeam().catch(() => undefined)
    await restoreActing()
    ready.value = true
    supabase.auth.onAuthStateChange((_event, next) => {
      const changedUser = next?.user.id !== session.value?.user.id
      session.value = next
      if (changedUser) void onUserChanged()
    })
  }

  async function signIn(email: string, password: string, captchaToken?: string | null) {
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined })
    if (error) throw error
    const { data } = await supabase.auth.getSession()
    session.value = data.session
    await onUserChanged()
  }

  async function signUp(email: string, password: string, fullName: string, phone: string | null, captchaToken?: string | null) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // The language the person signed up in becomes their account language (see handle_new_user).
      options: { data: { full_name: fullName, phone, locale: locale.value }, ...(captchaToken ? { captchaToken } : {}) },
    })
    if (error) throw error
    if (!data.session) return 'confirm-email' as const
    session.value = data.session
    await onUserChanged()
    return 'ok' as const
  }

  async function signOut() {
    // A shared phone must not keep receiving the previous user's pushes.
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
      const sub = await reg?.pushManager?.getSubscription()
      if (sub) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
        await sub.unsubscribe()
      }
    } catch { /* best effort: never block signing out */ }
    applyActing(null)
    await supabase.auth.signOut()
    session.value = null
    await onUserChanged()
  }

  const setPendingInvite = (token: string) => localStorage.setItem(PENDING_INVITE, token)
  const takePendingInvite = () => {
    const t = localStorage.getItem(PENDING_INVITE)
    if (t) localStorage.removeItem(PENDING_INVITE)
    return t
  }
  const peekPendingInvite = () => localStorage.getItem(PENDING_INVITE)

  return {
    session, profile, instructor, student, ready, userId, role, firstName,
    team, schoolName, perms, may, actingId, actingInstructor, instructorId, currentInstructor, acting, actingName, isTeamOwner, employees, employedAt,
    init, loadContext, loadTeam, startActing, stopActing, signIn, signUp, signOut,
    setPendingInvite, takePendingInvite, peekPendingInvite,
  }
})
