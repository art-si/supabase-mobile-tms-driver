<script setup lang="ts">
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import { computed } from 'vue'
import { useDriverProfile } from '@/composables/useDriverProfile'
import TmsVehicleDocuments from '@/components/business/vehicle/TmsVehicleDocuments/index.vue'
import MobileMetricGrid from '@mobile-core/components/MobileMetricGrid.vue'
import MobileStatusTag from '@mobile-core/components/MobileStatusTag.vue'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import TmsVehicleVisual from '@/components/business/vehicle/TmsVehicleVisual/index.vue'
import { useDictionaryStore } from '@/stores/dictionary'
import { formatMeters, normalizeVehicleLoadTon } from '@/utils/format'
import { usePageTheme } from '@/composables/usePageTheme'

const { theme, themeName, screenClass } = usePageTheme()
const { profile, showSkeleton, loadError, load } = useDriverProfile('车辆档案同步失败，请重试')
const dictionary = useDictionaryStore()

const vehicle = computed(() => profile.vehicle)
const approvedLoadTon = computed(() => normalizeVehicleLoadTon(vehicle.value?.approvedLoadMass))

const vehicleTypeLabel = computed(() => dictionary.findLabel('vehicleType', vehicle.value?.vehicleType))
const fuelTypeLabel = computed(() => dictionary.findLabel('vehicleFuelType', vehicle.value?.fuelType))
const vehicleStatusLabel = computed(() =>
  dictionary.findLabel('vehicleOperationStatus', vehicle.value?.operationStatus) || '状态待同步'
)
const auditStatusLabel = computed(() =>
  dictionary.findLabel('vehicleAuditStatus', vehicle.value?.auditStatus) ||
  ({
    approved: '已通过',
    pending: '审核中',
    rejected: '未通过'
  } as Record<string, string>)[vehicle.value?.auditStatus || ''] ||
  '待审核'
)

const vehicleDescription = computed(() => [vehicleTypeLabel.value, vehicle.value?.brandModel].filter(Boolean).join(' · '))

const vehicleMetrics = computed(() => {
  const items = []
  if (approvedLoadTon.value != null && approvedLoadTon.value > 0) {
    items.push({ label: '核定载重', value: approvedLoadTon.value, unit: '吨' })
  }
  if (vehicle.value?.overallLength) items.push({ label: '车长', value: formatMeters(vehicle.value.overallLength) })
  return items
})
const vehicleFacts = computed(() => [
  { label: '运营状态', icon: 'vehicle', value: vehicleStatusLabel.value },
  { label: '燃料类型', icon: 'info', value: fuelTypeLabel.value }
].filter(item => item.value))
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass]">
      <MobileTopBar title="车辆详情" show-back back-fallback="/pages/mine/index" capsule="always" />
      <view class="driver-content" role="main">
        <MobilePageSkeleton
          v-if="showSkeleton"
          label="正在同步车辆档案…"
          :error="loadError"
          @retry="load"
        />
        <template v-else>
          <MobileLoadError v-if="loadError" title="车辆档案同步失败" message="当前显示上次同步的信息。" @retry="load" />

          <template v-if="vehicle">
            <view class="driver-card driver-stack vehicle-card">
              <view class="vehicle-card__identity">
                <TmsVehicleVisual class="vehicle-card__image" height="76px" :photo-url="vehicle.vehiclePhotoUrl" />
                <view class="mobile-row__body">
                  <text class="vehicle-card__plate" translate="no">{{ vehicle.plateNo || '车牌待登记' }}</text>
                  <text v-if="vehicleDescription" class="mobile-row__detail">{{ vehicleDescription }}</text>
                </view>
              </view>
              <MobileMetricGrid v-if="vehicleMetrics.length" class="vehicle-card__metrics" :items="vehicleMetrics" />
            </view>

            <view>
              <text class="mobile-group-title" role="heading" aria-level="2">车辆信息</text>
              <view class="mobile-group vehicle-specs">
                <view class="mobile-row mobile-row--static driver-document-row">
                  <view class="mobile-row__icon"><MobileIcon name="shield" tone="accent" size="18px" /></view>
                <view class="mobile-row__body"><text class="mobile-row__label">审核状态</text></view>
                  <MobileStatusTag :label="auditStatusLabel"
                    :tone="vehicle.auditStatus === 'approved' ? 'green' : vehicle.auditStatus === 'rejected' ? 'red' : 'gray'" />
                </view>
                <view v-for="fact in vehicleFacts" :key="fact.label" class="mobile-row mobile-row--static mobile-row--divided driver-document-row">
                  <!-- #ifdef APP && VUE3-VAPOR -->
                  <view class="mobile-row__divider" aria-hidden="true" />
                  <!-- #endif -->
                  <view class="mobile-row__icon"><MobileIcon :name="fact.icon" tone="accent" size="18px" /></view>
                  <view class="mobile-row__body"><text class="mobile-row__label">{{ fact.label }}</text></view>
                  <text class="mobile-row__trailing mobile-row__detail mobile-row__value">{{ fact.value }}</text>
                </view>
              </view>
            </view>

            <view>
              <text class="mobile-group-title" role="heading" aria-level="2">证件</text>
              <view class="mobile-group">
                <TmsVehicleDocuments :key="vehicle.id" :vehicle="vehicle" />
              </view>
            </view>
          </template>

          <MobileEmptyState v-else class="driver-card" icon="vehicle" title="暂无绑定车辆" description="绑定车辆后可查看档案与证件。" />
        </template>
      </view>
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.vehicle-card__identity {
  @include native-layout.grid-flow(row);
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  @include native-layout.gap(var(--mobile-space-3));
}

.vehicle-card__image {
  border-radius: var(--mobile-control-radius);
}

.vehicle-card__plate {
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-value);
  overflow-wrap: anywhere;
  font-weight: 700;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}


/* #ifdef APP && VUE3-VAPOR */
.vehicle-specs { margin-bottom: 12px; }
.vehicle-card__metrics { margin-top: 12px; }
.vehicle-card__image { width: 88px; margin-right: 12px; }
/* #endif */
</style>
