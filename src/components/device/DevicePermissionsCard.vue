<script setup lang="ts">
// Settings: what this phone allows. Notifications are turned on in the card above (they need the
// push subscription too); camera is for photos and documents; the microphone is for the voice
// assistant and dictating summaries and messages.
import { onMounted, ref } from 'vue'
import { Bell, Camera, Mic, Check, Ban } from '@lucide/vue'
import { t } from '@/i18n'
import { permissionState, requestMedia, type PermName, type PermState } from '@/lib/devicePermissions'

const rows = [
  { name: 'notifications' as PermName, icon: Bell },
  { name: 'camera' as PermName, icon: Camera },
  { name: 'microphone' as PermName, icon: Mic },
]
const state = ref<Record<PermName, PermState>>({ notifications: 'prompt', camera: 'prompt', microphone: 'prompt' })
const busy = ref<PermName | null>(null)

async function refresh() {
  for (const r of rows) state.value[r.name] = await permissionState(r.name)
}
async function allow(name: PermName) {
  busy.value = name
  try {
    if (name === 'notifications') state.value[name] = (await Notification.requestPermission()) === 'default' ? 'prompt' : (Notification.permission as PermState)
    else state.value[name] = await requestMedia(name)
  } finally { busy.value = null }
}
onMounted(refresh)
</script>

<template>
  <section data-testid="device-permissions">
    <h2 class="h2 mb-1">{{ t('device.perms.title') }}</h2>
    <p class="mb-3 text-sm text-muted">{{ t('device.perms.lead') }}</p>
    <ul class="card divide-y divide-line">
      <li v-for="r in rows" :key="r.name" class="flex flex-wrap items-center gap-3 p-4" :data-testid="`perm-${r.name}`">
        <span class="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-paper-2 text-ink-2"><component :is="r.icon" :size="19" /></span>
        <div class="min-w-[10rem] flex-1">
          <p class="font-semibold leading-tight hyphens-auto [overflow-wrap:anywhere]">{{ t(`device.perms.${r.name}.title`) }}</p>
          <p class="text-sm text-muted hyphens-auto [overflow-wrap:anywhere]">{{ state[r.name] === 'denied' ? t('device.perms.deniedHint') : t(`device.perms.${r.name}.why`) }}</p>
        </div>
        <span v-if="state[r.name] === 'granted'" class="inline-flex items-center gap-1 text-sm font-semibold text-brand"><Check :size="16" />{{ t('device.perms.on') }}</span>
        <span v-else-if="state[r.name] === 'denied'" class="inline-flex items-center gap-1 text-sm font-semibold text-danger"><Ban :size="15" />{{ t('device.perms.blocked') }}</span>
        <span v-else-if="state[r.name] === 'unsupported'" class="text-sm text-muted">{{ t('device.perms.unsupported') }}</span>
        <button v-else type="button" class="btn btn-secondary btn-sm shrink-0" :disabled="busy === r.name" @click="allow(r.name)">{{ t('device.perms.allow') }}</button>
      </li>
    </ul>
  </section>
</template>
