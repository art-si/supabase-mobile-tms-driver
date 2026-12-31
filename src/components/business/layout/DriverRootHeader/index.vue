<script setup lang="ts">
import { brandAsset } from '@mobile-core/static-asset'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import { driverRootReturn } from '@/utils/navigation/workspace-return'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'DriverRootHeader' })
defineProps<{ tab: string; title: string }>()
const emit = defineEmits<{ menu: [] }>()
const mark = brandAsset('driver-mark.png')
const returnAction = driverRootReturn()
</script>

<template>
  <MobileTopBar capsule="always" :title="title" :mark-src="tab === 'home' ? mark : undefined"
    show-menu menu-icon="menu" :menu-id="'driver-menu-' + tab" :menu-label="returnAction ? '工作台操作' : '切换业务平台'" @menu="emit('menu')" />
</template>
