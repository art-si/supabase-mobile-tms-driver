<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileDestinationMap from '@mobile-core/components/MobileDestinationMap.vue'
import { launchDeviceMap } from '@/utils/navigation'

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
  <MobileBottomSheet v-model="visible" :title="title" close-label="关闭地图" :z-index="85" material="glass">
    <view class="destination">
      <MobileDestinationMap v-if="visible && !!point" :points="points" />
      <text v-if="name !== title && name !== location" class="destination__name">{{ name }}</text>
      <text class="destination__address" selectable user-select>{{ location }}</text>
      <text v-if="message" class="destination__message" role="status">{{ message }}</text>
    </view>
    <template #footer>
      <view class="destination__actions">
        <MobileAction class="destination__copy" :class="point ? 'tms-secondary-action' : 'tms-primary-action'" @click="copy">
          <text class="mobile-action__label">复制位置</text>
        </MobileAction>
        <MobileAction v-if="!!point" class="tms-primary-action destination__open" :disabled="opening" @click="open">
          <text class="mobile-action__label">{{ route ? '规划路线' : '打开地图' }}</text>
        </MobileAction>
      </view>
    </template>
  </MobileBottomSheet>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;
.destination { @include native-layout.sheet-content-insets(14px, 16px); }
.destination__name {
  margin-top: 14px;
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-heading, 17px);
  font-weight: 600;
}
.destination__address { margin-top: 8px; font-size: var(--mobile-type-name); color: var(--mobile-workspace-ink); line-height: 1.5; }
.destination__message { margin-top: 8px; font-size: var(--mobile-type-label); color: var(--mobile-workspace-muted); }
.destination__actions { display: flex; flex-direction: row; }
.destination__copy.mobile-action, .destination__open.mobile-action { flex: 1; align-items: center; justify-content: center; }
.destination__open.mobile-action { margin-left: 12px; }
</style>
