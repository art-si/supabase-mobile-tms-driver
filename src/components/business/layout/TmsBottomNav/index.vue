<script setup lang="ts">
defineOptions({ name: 'TmsBottomNav' })
import MobileBottomNav from '@mobile-core/components/MobileBottomNav.vue'

type NavKey = 'home' | 'waybill' | 'mine'
defineProps<{ active: NavKey; inPlace?: boolean }>()
defineEmits<{ navigate: [key: string] }>()

const items = [
  { key: 'home', label: '任务', icon: 'vehicle', url: '/pages/home/index' },
  { key: 'waybill', label: '运单', icon: 'waybill', url: '/pages/waybill/index' },
  { key: 'mine', label: '我的', icon: 'user', url: '/pages/mine/index' }
]
</script>

<template>
  <MobileBottomNav :active="active" :items="items" :in-place="inPlace" liquid wide-rail @navigate="$emit('navigate', $event)" />
</template>
