<script setup lang="ts">
import { t } from '@/i18n'
</script>

<template>
  <span class="inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" role="status" :aria-label="t('common.status.loading')" />
</template>
