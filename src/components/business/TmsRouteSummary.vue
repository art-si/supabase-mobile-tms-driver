<script setup lang="ts">
import { computed } from 'vue'
import MobileRoute from '@mobile-core/components/MobileRoute.vue'
import MobileRouteMeta from '@mobile-core/components/MobileRouteMeta.vue'
import type { Waybill } from '@/api/types'
import { formatDateTime, formatDuration, formatKm, formatTon } from '@/utils/format'
import { getEstimatedDurationMin, getRouteDistanceKm } from '@/utils/route'
import type { getWaybillNavigationTarget } from '@/utils/navigation'
import TmsStatusTag from './TmsStatusTag.vue'

const props = defineProps<{
  waybill: Waybill
  showStatus: boolean
  variant: 'default' | 'task' | 'compact' | 'list' | 'detail'
  heading?: string
  navigation: ReturnType<typeof getWaybillNavigationTarget> | null
}>()

const cargoNo = computed(() => props.waybill.cargoNo || props.waybill.goodsNo || props.waybill.orderNo)
const origin = computed(() => props.waybill.originCity || props.waybill.fromStationName || '发货地待确认')
const destination = computed(() => props.waybill.destinationCity || props.waybill.toStationName || '收货地待确认')
const pickup = computed(() => props.waybill.senderAddress || props.waybill.shipperAddress || props.waybill.fromStationName)
const delivery = computed(() => props.waybill.receiverAddress || props.waybill.toStationName)
const duration = computed(() => getEstimatedDurationMin(props.waybill))
const distance = computed(() => props.variant === 'task' ? getRouteDistanceKm(props.waybill) : undefined)
const distanceLabel = computed(() => Number.isFinite(props.waybill.remainingDistanceKm) ? '剩余' : '全程')
const nextStop = computed(() => (props.variant === 'task' || props.variant === 'detail') && props.navigation?.address ? props.navigation : null)
const showStops = computed(() => props.variant !== 'compact' && !nextStop.value)
const showSchedule = computed(() => props.variant !== 'compact' && props.variant !== 'list')
const loadTime = computed(() => props.variant === 'task' && nextStop.value?.stop === '卸货地' ? undefined : props.waybill.plannedLoadTime)
const unloadTime = computed(() => props.variant === 'task' && nextStop.value?.stop === '装货地' ? undefined : props.waybill.plannedUnloadTime)
const originStation = computed(() => props.variant === 'compact' && props.waybill.fromStationName !== origin.value
  ? props.waybill.fromStationName
  : undefined)
const shipmentMeta = computed(() => [
  props.heading ? props.waybill.waybillNo : undefined,
  originStation.value,
  cargoNo.value && props.variant !== 'task' && props.variant !== 'compact' ? `货号 ${cargoNo.value}` : undefined,
  props.waybill.cargoName,
  props.waybill.cargoWeightTon ? formatTon(props.waybill.cargoWeightTon) : undefined,
  duration.value !== undefined ? `预计 ${formatDuration(duration.value)}` : undefined,
  distance.value !== undefined ? `${distanceLabel.value} ${formatKm(distance.value)}` : undefined
].filter((value): value is string => Boolean(value)))
const scheduleMeta = computed(() => [
  loadTime.value ? `计划装货 ${formatDateTime(loadTime.value)}` : undefined,
  unloadTime.value ? `计划卸货 ${formatDateTime(unloadTime.value)}` : undefined
].filter((value): value is string => Boolean(value)))
</script>

<template>
  <view class="route-summary" :class="`route-summary--${variant}`">
    <view class="route-summary__head mobile-card-identity">
      <view v-if="variant === 'detail'" class="route-summary__detail-route mobile-card-identity__main">
        <MobileRoute :origin="origin" :destination="destination" />
      </view>
      <text v-else-if="heading" class="route-summary__label mobile-card-identity__main">{{ heading }}</text>
      <text v-else class="route-summary__label route-summary__number mobile-card-identity__main" translate="no">{{ waybill.waybillNo || '暂无运单号' }}</text>
      <TmsStatusTag v-if="showStatus" :status="waybill.status" />
    </view>

    <text v-if="variant === 'detail'" class="route-summary__label route-summary__number" translate="no">{{ waybill.waybillNo || '暂无运单号' }}</text>
    <MobileRoute v-else class="route-summary__route" :class="{ 'route-summary__route--task': variant === 'task' }"
      :origin="origin" :destination="destination" />

    <view v-if="nextStop" class="route-summary__next-stop mobile-inline-pair mobile-inline-pair--start">
      <view class="mobile-inline-pair__icon"><text class="route-summary__stop-label">{{ nextStop.stop }}</text></view>
      <text class="route-summary__next-address">{{ nextStop.address }}</text>
    </view>
    <view v-else-if="showStops && (pickup || delivery)" class="route-summary__stops">
      <view v-if="pickup" class="route-summary__stop mobile-inline-pair mobile-inline-pair--start">
        <view class="mobile-inline-pair__icon"><text class="route-summary__stop-label">装</text></view>
        <text class="route-summary__address">{{ pickup }}</text>
      </view>
      <view v-if="delivery" class="route-summary__stop mobile-inline-pair mobile-inline-pair--start">
        <view class="mobile-inline-pair__icon"><text class="route-summary__stop-label route-summary__stop-label--end">卸</text></view>
        <text class="route-summary__address">{{ delivery }}</text>
      </view>
    </view>

    <slot name="operations" />

    <MobileRouteMeta v-if="shipmentMeta.length" class="route-summary__meta" :items="shipmentMeta" />
    <MobileRouteMeta v-if="showSchedule && scheduleMeta.length" :items="scheduleMeta" />
  </view>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.route-summary {
  @include native-layout.grid-flow;
  flex: 1;
  min-width: 0;
  gap: 8px;
  color: var(--mobile-workspace-muted, var(--tms-text-secondary));
  text-align: start;
  overflow-wrap: anywhere;
}

.route-summary__label { font-size: var(--mobile-type-label); font-weight: 660; line-height: 1.35; }
.route-summary__number { font-variant-numeric: tabular-nums; }
.route-summary__route { --mobile-route-size: var(--mobile-type-subtitle); }
.route-summary__route--task { --mobile-route-size: var(--mobile-type-value); }
.route-summary--task .route-summary__label { color: var(--mobile-workspace-ink, var(--tms-text-strong)); }
.route-summary__detail-route {
  --mobile-route-size: var(--mobile-type-value);
  flex: 1 1 10.5rem;
  min-width: 0;
}
.route-summary__stops { @include native-layout.grid-flow; gap: 4px; }
.route-summary__next-stop {
  --mobile-inline-pair-gap: 8px;
  --mobile-inline-pair-leading: 1.45;
  font-size: var(--mobile-type-name);
}
.route-summary__address, .route-summary__next-address { min-width: 0; }
.route-summary__next-address { color: var(--mobile-workspace-ink, var(--tms-text)); }
.route-summary__stop {
  --mobile-inline-pair-gap: 7px;
  --mobile-inline-pair-leading: 1.4;
  font-size: var(--mobile-type-label);
}
.route-summary__stop-label {
  flex: none;
  padding: 1px 3px;
  border-radius: 4px;
  color: var(--tms-primary);
  background: var(--tms-primary-soft);
  font-size: var(--mobile-type-caption);
  font-weight: 700;
}
.route-summary__stop-label--end { color: var(--tms-text-secondary); background: var(--tms-surface-muted); }

/* #ifdef APP-HARMONY */
.route-summary__head { margin-bottom: 6px; }
.route-summary__label { font-size: 13px; color: var(--mobile-workspace-ink, #172033); }
.route-summary__route { --mobile-route-size: 19px; margin-bottom: 6px; }
.route-summary__route--task, .route-summary__detail-route { --mobile-route-size: 24px; }
.route-summary__detail-route { flex: 1; }
.route-summary__next-stop, .route-summary__stops { margin-bottom: 6px; }
.route-summary__stop { margin-bottom: 4px; }
.route-summary__address, .route-summary__next-address {
  flex: 1;
  margin-left: 6px;
  font-size: 13px;
  line-height: 1.4;
}
.route-summary__address { color: var(--mobile-workspace-muted, #566174); }
.route-summary__meta { margin-top: 4px; }
/* #endif */
</style>
