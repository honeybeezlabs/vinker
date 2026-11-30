import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = createRouter({
  history: createWebHistory(),
  // A hash (e.g. /i/settings#public-page) scrolls to that card once the page has rendered.
  scrollBehavior: (to) => (to.hash ? new Promise((resolve) => setTimeout(() => resolve({ el: to.hash, top: 16, behavior: 'smooth' }), 350)) : { top: 0 }),
  routes: [
    { path: '/', name: 'root', component: () => import('@/views/RootView.vue') },
    { path: '/auth', name: 'auth', component: () => import('@/views/auth/AuthView.vue'), meta: { guest: true } },
    { path: '/join/:token', name: 'join', component: () => import('@/views/auth/JoinView.vue') },
    { path: '/reset', name: 'reset', component: () => import('@/views/auth/ResetPasswordView.vue') },
    { path: '/privacy', name: 'privacy', component: () => import('@/views/legal/PrivacyView.vue') },
    { path: '/accessibility', name: 'accessibility', component: () => import('@/views/legal/AccessibilityView.vue') },
    { path: '/terms', name: 'terms', component: () => import('@/views/legal/TermsView.vue') },
    { path: '/t/:slug', name: 'instructor-page', component: () => import('@/views/public/InstructorPageView.vue') },
    { path: '/school/:token', name: 'join-school', component: () => import('@/views/school/JoinSchoolView.vue') },
    { path: '/onboarding', name: 'onboarding', component: () => import('@/views/instructor/OnboardingView.vue'), meta: { auth: true } },
    {
      path: '/i',
      component: () => import('@/layouts/InstructorLayout.vue'),
      meta: { auth: true, role: 'instructor' },
      children: [
        { path: '', name: 'i-home', component: () => import('@/views/instructor/DashboardView.vue') },
        { path: 'calendar', name: 'i-calendar', component: () => import('@/views/instructor/CalendarView.vue') },
        { path: 'students', name: 'i-students', component: () => import('@/views/instructor/StudentsView.vue') },
        { path: 'students/:id', name: 'i-student', component: () => import('@/views/instructor/StudentDetailView.vue') },
        { path: 'settings', name: 'i-settings', component: () => import('@/views/instructor/SettingsView.vue') },
        { path: 'tests', name: 'i-tests', component: () => import('@/views/instructor/TestsView.vue') },
        { path: 'more', name: 'i-more', component: () => import('@/views/instructor/MoreView.vue') },
        { path: 'vehicles', name: 'i-vehicles', component: () => import('@/views/instructor/VehiclesView.vue') },
        { path: 'vehicles/:id', name: 'i-vehicle', component: () => import('@/views/instructor/VehicleDetailView.vue') },
        { path: 'finance', name: 'i-finance', component: () => import('@/views/instructor/FinanceView.vue') },
        { path: 'reports', name: 'i-reports', component: () => import('@/views/instructor/ReportsView.vue') },
        { path: 'notifications', name: 'i-notifications', component: () => import('@/views/NotificationsView.vue') },
        { path: 'school', name: 'i-school', component: () => import('@/views/instructor/SchoolView.vue') },
        { path: 'team', name: 'i-team', component: () => import('@/views/instructor/TeamView.vue') },
      ],
    },
    {
      path: '/s',
      component: () => import('@/layouts/StudentLayout.vue'),
      meta: { auth: true, role: 'student' },
      children: [
        { path: '', name: 's-home', component: () => import('@/views/student/HomeView.vue') },
        { path: 'book', name: 's-book', component: () => import('@/views/student/BookView.vue') },
        { path: 'lessons', name: 's-lessons', component: () => import('@/views/student/LessonsView.vue') },
        { path: 'me', name: 's-me', component: () => import('@/views/student/AccountView.vue') },
        { path: 'progress', name: 's-progress', component: () => import('@/views/student/ProgressView.vue') },
        { path: 'notifications', name: 's-notifications', component: () => import('@/views/NotificationsView.vue') },
        { path: 'theory', name: 's-theory', component: () => import('@/views/student/TheoryView.vue') },
        { path: 'documents', name: 's-documents', component: () => import('@/views/student/DocumentsView.vue') },
        { path: 'sign/:id', name: 's-sign', component: () => import('@/views/student/SignView.vue') },
        { path: 'messages', name: 's-messages', component: () => import('@/views/student/MessagesView.vue') },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

/** Where a signed-in user belongs. */
export function homeFor(role: 'instructor' | 'student' | null, pendingInvite: string | null): string {
  if (role === 'instructor') return '/i'
  if (role === 'student') return '/s'
  if (pendingInvite) return `/join/${pendingInvite}`
  return '/onboarding'
}

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.init()
  const signedIn = !!auth.session

  if (to.meta.auth && !signedIn) return { name: 'auth', query: { next: to.fullPath } }
  if (to.meta.guest && signedIn) return homeFor(auth.role, auth.peekPendingInvite())
  if (to.meta.role && auth.role !== to.meta.role) return homeFor(auth.role, auth.peekPendingInvite())
  if (to.name === 'onboarding' && auth.role) return homeFor(auth.role, null)
  return true
})

export default router
