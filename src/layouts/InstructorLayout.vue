<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { CalendarDays, Sun, Users, Award, Ellipsis } from '@lucide/vue'
import { t } from '@/i18n'
import TabBar from '@/components/ui/TabBar.vue'
import ActingBanner from '@/components/team/ActingBanner.vue'
import CommandPalette from '@/components/search/CommandPalette.vue'
const route = useRoute()
// Computed so the labels follow a language switch.
const tabs = computed(() => [
  { to: '/i', label: t('nav.today'), icon: Sun, exact: true, tour: 'tab-today' },
  { to: '/i/calendar', label: t('nav.calendar'), icon: CalendarDays, tour: 'tab-calendar' },
  { to: '/i/students', label: t('nav.students'), icon: Users, tour: 'tab-students' },
  { to: '/i/tests', label: t('nav.tests'), icon: Award, tour: 'tab-tests' },
  { to: '/i/more', label: t('nav.more'), icon: Ellipsis, tour: 'tab-more', match: ['/i/more', '/i/vehicles', '/i/finance', '/i/reports', '/i/settings', '/i/notifications', '/i/school', '/i/team', '/i/page'] },
])
</script>

<template>
  <!-- One root, so the app-level route transition can animate the whole shell. -->
  <div>
    <!-- While the owner runs an employee's diary: whose, and the way back. -->
    <ActingBanner />
    <RouterView />
    <!-- A focused flow (the page builder) hides the tabs: its answer box sits where they would. -->
    <TabBar v-if="!route.meta.focus" :tabs="tabs" />
    <CommandPalette />
  </div>
</template>
