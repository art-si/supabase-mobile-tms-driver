<script setup lang="ts">
defineOptions({ name: 'TmsDestinationSheet' })
import { computed, ref, watch } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobilePlaceSummary from '@mobile-core/components/MobilePlaceSummary.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileDestinationMap from '@mobile-core/components/MobileDestinationMap.vue'
import { launchDeviceMap } from '@/utils/navigation/navigation'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{
  title: string
  name: string
  address: string
  point?: { longitude: number; latitude: number } | null
  route?: boolean
}>()
const points = computed(() => props.point ? [props.point] : [])
const opening = ref(false)
const message = ref('')
const location = computed(() => props.address || (props.point
  ? `${props.point.latitude.toFixed(6)}, ${props.point.longitude.toFixed(6)}`
  : props.name))

watch(visible, () => { message.value = '' })

function copy() {
  uni.setClipboardData({
    data: location.value,
    showToast: false,
    success() { message.value = '位置已复制' },
    fail() { message.value = '无法访问剪贴板，请长按上方地址复制' }
  })
}

async function open() {
  if (opening.value || !props.point) return
  opening.value = true
  message.value = ''
  try {
    const opened = await launchDeviceMap(props.point, props.name, props.address, !!props.route)
    if (!opened) message.value = '未能打开地图应用，请复制位置后在地图中搜索'
  } finally {
    opening.value = false
  }
}
</script>

<template>
  <MobileBottomSheet v-model="visible" :title="title" close-label="关闭地图" :z-index="85" material="glass" resizable :fit-height="point ? 470 : 276">
    <view class="destination">
      <MobileDestinationMap v-if="visible && !!point" :points="points" />
      <view :class="{ 'destination__summary': !!point }">
        <MobilePlaceSummary v-if="name && name !== title && name !== location" :place="name" :hint="location" />
        <MobilePlaceSummary v-else :place="location" />
      </view>
      <text v-if="message" class="destination__message" role="status">{{ message }}</text>
    </view>
    <template #footer>
      <view class="destination__actions">
        <MobileAction class="destination__copy" :class="{ 'tms-primary-action': !point }"
          :variant="point ? 'link' : 'plain'" :glass-material="point ? undefined : 'tinted'" @click="copy">
          <MobileInlineLabel control icon="clipboard" :icon-size="17" label="复制位置" :label-tone="point ? 'accent' : 'on-accent'" />
        </MobileAction>
        <MobileAction v-if="!!point" class="tms-primary-action destination__open" :disabled="opening" @click="open">
          <MobileInlineLabel control icon="route-arrow" :icon-size="17" :label="route ? '规划路线' : '打开地图'" label-tone="on-accent" />
        </MobileAction>
      </view>
    </template>
  </MobileBottomSheet>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;
.destination { @include native-layout.sheet-content-insets(14px, 16px); }
.destination__summary { margin-top: 14px; }
.destination__message { margin-top: 8px; font-size: var(--mobile-type-label); color: var(--mobile-workspace-muted); }
.destination__actions { display: flex; flex-direction: row; }
.destination__copy.mobile-action, .destination__open.mobile-action { flex: 1; align-items: center; justify-content: center; }
.destination__open.mobile-action { margin-left: 12px; }
</style>
