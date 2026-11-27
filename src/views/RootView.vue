<script setup lang="ts">
// Sends each visitor to their own home; shown for the blink before the guard resolves.
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { homeFor } from '@/router'
import { useAuthStore } from '@/stores/auth'
import AppLogo from '@/components/ui/AppLogo.vue'

const auth = useAuthStore()
const router = useRouter()

onMounted(async () => {
  await auth.init()
  if (!auth.session) return router.replace({ name: 'auth' })
  router.replace(homeFor(auth.role, auth.peekPendingInvite()))
})
</script>

<template>
  <div class="min-h-dvh grid place-items-center">
    <AppLogo :size="64" draw />
  </div>
</template>
