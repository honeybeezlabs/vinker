<script setup lang="ts">
import { computed } from 'vue'
import { Home, CalendarCheck, CircleUser, Route, BookOpenCheck } from '@lucide/vue'
import { t } from '@/i18n'
import TabBar from '@/components/ui/TabBar.vue'
// Computed so the labels follow a language switch.
const tabs = computed(() => [
  { to: '/s', label: t('student.tabs.home'), icon: Home, exact: true, tour: 'tab-home', match: ['/s/messages', '/s/notifications'] },
  { to: '/s/lessons', label: t('student.tabs.lessons'), icon: CalendarCheck, tour: 'tab-lessons' },
  { to: '/s/progress', label: t('student.tabs.progress'), icon: Route, tour: 'tab-progress' },
  { to: '/s/theory', label: t('student.tabs.theory'), icon: BookOpenCheck, tour: 'tab-theory' },
  { to: '/s/me', label: t('student.tabs.account'), icon: CircleUser, tour: 'tab-account', match: ['/s/me', '/s/documents', '/s/sign'] },
])
</script>

<template>
  <!-- One root, so the app-level route transition can animate the whole shell. -->
  <div>
    <RouterView />
    <TabBar :tabs="tabs" />
  </div>
</template>
