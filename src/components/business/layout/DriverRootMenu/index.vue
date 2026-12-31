<script setup lang="ts">
import MobileRootMenu from '@mobile-core/components/MobileRootMenu.vue'
import { directoryRequest, parseApplicationDirectory } from '@mobile-core/application-directory'
import { request } from '@/api/supabase'
import { useAuthStore } from '@/stores/auth'
import { driverRootReturn } from '@/utils/navigation/workspace-return'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'DriverRootMenu' })
defineProps<{ tab: string; nativeHosted?: boolean }>()
const shown = defineModel<boolean>({ required: true })
const auth = useAuthStore()
const returnAction = driverRootReturn()

function loadApps() {
  return auth.withFreshAccess(async token => parseApplicationDirectory(
    await request('/rest/v1/rpc/get_accessible_applications', { method: 'POST', token, body: directoryRequest() })
  ))
}
function appearance() {
  uni.navigateTo({ url: '/pages/settings/index' })
}
</script>

<template>
  <MobileRootMenu v-model="shown" active="tms" chooser-appearance :trigger-id="'driver-menu-' + tab" :on-return="returnAction"
    :on-appearance="appearance" :load-apps="loadApps" :native-hosted="nativeHosted" />
</template>
