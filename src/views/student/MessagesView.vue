<script setup lang="ts">
// The student's conversation with their instructor.
import { computed, onMounted } from 'vue'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { useStudentContext } from '@/composables/useStudentContext'
import TopBar from '@/components/ui/TopBar.vue'
import MessageThread from '@/components/messages/MessageThread.vue'

const auth = useAuthStore()
const { instructor, ensure } = useStudentContext()
const name = computed(() => instructor.value?.full_name || t('messages.instructorFallback'))
onMounted(() => {
  void ensure()
  document.title = `${t('messages.title')} · ${t('common.appName')}`
})
</script>

<template>
  <main class="screen">
    <TopBar :title="t('messages.title')" :subtitle="instructor?.full_name" back="/s" />
    <MessageThread v-if="auth.student" :student-id="auth.student.id" :instructor-id="auth.student.instructor_id" :counterpart-name="name" />
  </main>
</template>
