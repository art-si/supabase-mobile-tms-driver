<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { onHide } from '@dcloudio/uni-app'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileImagePreview from '@mobile-core/components/MobileImagePreview.vue'
import type { Vehicle } from '@/api/types'
import { getVehicleDocumentUrl } from '@/api/fleet/vehicle'
import { useAuthStore } from '@/stores/auth'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'TmsVehicleDocuments' })
const props = defineProps<{ vehicle: Vehicle; compact?: boolean }>()
const auth = useAuthStore()
const viewer = ref<InstanceType<typeof MobileImagePreview>>()
const opening = ref('')
const waiting = ref('')
const failed = ref('')
let pending = 0
let delay: ReturnType<typeof setTimeout> | undefined
const documents = computed(() => [
  { label: '行驶证', icon: 'document', files: files(props.vehicle.drivingLicenseFrontUrl, props.vehicle.drivingLicenseBackUrl) },
  { label: '运输证', icon: 'receipt', files: files(props.vehicle.operationLicenseUrl) },
] as const)

function files(...values: (string | undefined)[]) {
  return [...new Set(values.map(value => value?.trim() || '').filter(Boolean))]
}

function stopWaiting() {
  pending++
  clearTimeout(delay)
  opening.value = ''
  waiting.value = ''
}

onHide(stopWaiting)
onBeforeUnmount(stopWaiting)

async function preview(label: string, keys: string[]) {
  if (opening.value === label || !keys.length) return
  stopWaiting()
  const current = pending
  failed.value = ''
  opening.value = label
  delay = setTimeout(() => { waiting.value = label }, 180)
  const resolve = (key: string) => auth.withFreshAccess(token => getVehicleDocumentUrl(token, key))
  try {
    await viewer.value?.open(keys, label, 0, undefined, {
      async prepare() {
        try {
          return await Promise.all(keys.map(resolve))
        } catch {
          if (current === pending) failed.value = label
          return undefined
        }
      },
      retry: page => resolve(keys[page])
    })
  } finally {
    if (current === pending) stopWaiting()
  }
}
</script>

<template>
  <view>
    <view :class="{ 'vehicle-documents': compact }">
      <MobileAction
        v-for="(item, index) in documents" :key="item.icon"
        :variant="compact ? 'link' : 'row'"
        :class="compact ? 'vehicle-document' : ['mobile-row', 'driver-document-row', { 'mobile-row--divided': index > 0 }]"
        :aria-label="failed === item.label ? '重试预览' + item.label : item.files.length ? '预览' + item.label : item.label + '待上传'"
        :aria-busy="opening === item.label" :disabled="!item.files.length" @click="preview(item.label, item.files)"
      >
        <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
        <view v-if="!compact && index > 0" class="mobile-row__divider" aria-hidden="true" />
        <!-- #endif -->
        <view :class="compact ? 'vehicle-document__icon' : 'mobile-row__icon'" aria-hidden="true">
          <MobileLoadingStatus v-if="waiting === item.label" class="vehicle-document__progress" indicator-only :label="'正在打开' + item.label" />
          <MobileIcon v-else :name="failed === item.label ? 'refresh' : item.icon" size="17px" :tone="item.files.length ? 'accent' : 'muted'" />
        </view>
        <view :class="compact ? 'vehicle-document__body' : 'mobile-row__body'">
          <text :class="compact ? ['vehicle-document__name', { 'vehicle-document__name--missing': !item.files.length }] : 'mobile-row__label'">{{ item.label }}{{ failed === item.label ? ' · 重试' : '' }}</text>
          <text v-if="compact && !item.files.length" class="mobile-row__detail">待上传</text>
        </view>
        <text v-if="!compact" class="mobile-row__trailing mobile-row__detail vehicle-document__count">{{ item.files.length ? item.files.length + ' 张' : '待上传' }}</text>
        <MobileIcon v-if="item.files.length && !compact" class="mobile-row__chevron" name="chevron" size="14px" />
      </MobileAction>
    </view>
    <!-- Keep the previewer's live announcements available without moving the card. -->
    <view :class="{ 'vehicle-document__announcement': opening || failed }">
      <MobileImagePreview ref="viewer" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.vehicle-documents {
  --mobile-action-link-height: 48px;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: stretch;
  border-top: 1px solid var(--mobile-workspace-line);
}
.vehicle-document.mobile-action {
  flex: 1 1 118px;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 8px;
  box-sizing: border-box;
  color: var(--mobile-workspace-accent);
  /* #ifdef H5 */
  flex-basis: max(118px, 6rem);
  /* #endif */
}
.vehicle-document.mobile-action--disabled {
  color: var(--mobile-workspace-muted);
  opacity: 1;
}
/* #ifdef H5 */
.vehicle-documents { gap: 8px; }
/* #endif */
.vehicle-document__progress { --mobile-loading-size: 17px; }
.vehicle-document__announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
}
.vehicle-document__icon { display: flex; width: 17px; height: 17px; align-items: center; justify-content: center; margin-right: 6px; }
.vehicle-document__body { display: flex; flex-direction: column; align-items: center; }
.vehicle-document__name { font-size: var(--mobile-type-name); font-weight: 600; line-height: 1.4; }
/* #ifdef APP && VUE3-VAPOR */
.vehicle-document__name { color: var(--mobile-workspace-accent); }
.vehicle-document__name--missing { color: var(--mobile-workspace-muted); }
/* #ifdef APP-HARMONY */
/* Vapor adds the vertical insets to the 48px minimum on the action.
   Inset the label instead so a second line can still grow the row. */
.vehicle-document.mobile-action { padding: 0 8px; }
.vehicle-document__count { margin-right: 12px; }
.vehicle-document__body { padding-top: 8px; padding-bottom: 8px; }
/* #endif */
/* #endif */
</style>
