<script setup lang="ts">
import { computed } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import type { Vehicle } from '@/api/types'
import { useDictionaryStore } from '@/stores/dictionary'
import { formatVehicleLoad } from '@/utils/format'
import TmsVehicleVisual from '../TmsVehicleVisual/index.vue'
import TmsVehicleDocuments from '../TmsVehicleDocuments/index.vue'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'TmsVehicleSummary' })
const props = defineProps<{ vehicle?: Vehicle | null; documents?: boolean }>()
const dictionary = useDictionaryStore()
const summary = computed(() => {
  const item = props.vehicle
  if (!item) return ''
  const model = dictionary.findLabel('vehicleType', item.vehicleType) || item.brandModel
  const status = dictionary.findLabel('vehicleOperationStatus', item.operationStatus)
  const load = item.approvedLoadMass ? '核载 ' + formatVehicleLoad(item.approvedLoadMass) : ''
  return [model, load, status].filter(Boolean).join(' · ')
})

function openVehicle() {
  uni.navigateTo({ url: '/pages/vehicle/index' })
}
</script>

<template>
  <view class="mobile-group-section">
    <MobileSectionHeading title="我的车辆" />
    <view class="mobile-group">
      <template v-if="vehicle">
        <MobileAction class="mobile-row" :aria-label="'查看车辆详情 ' + (vehicle.plateNo || '')" @click="openVehicle">
          <view class="vehicle-thumbnail">
            <TmsVehicleVisual height="48px" :photo-url="vehicle.vehiclePhotoUrl" />
          </view>
          <view class="mobile-row__body">
            <text class="mobile-row__label" translate="no">{{ vehicle.plateNo || '车牌待登记' }}</text>
            <text v-if="summary" class="mobile-row__detail vehicle-summary__detail">{{ summary }}</text>
          </view>
          <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" />
        </MobileAction>
        <TmsVehicleDocuments v-if="documents" :key="vehicle.id" :vehicle="vehicle" compact />
      </template>
      <view v-else class="mobile-row mobile-row--static">
        <view class="mobile-row__icon"><MobileIcon name="vehicle" size="18px" /></view>
        <view class="mobile-row__body">
          <text class="mobile-row__label">暂无绑定车辆</text>
          <text class="mobile-row__detail">请联系车队管理员绑定车辆。</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
/* #ifndef APP */
.vehicle-summary__detail {
  word-break: keep-all;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
/* #endif */
.vehicle-thumbnail {
  width: 58px;
  /* #ifdef APP && VUE3-VAPOR */
  margin-right: 12px;
  /* H5's 48px photo occupies a 52px line box including its baseline. */
  margin-bottom: 4px;
  /* #endif */
  flex-shrink: 0;
  border-radius: var(--mobile-control-radius);
  overflow: hidden;
}
</style>
