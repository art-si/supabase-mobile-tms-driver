<script setup lang="ts">
import { computed } from 'vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileRoute from '@mobile-core/components/MobileRoute.vue'
import MobileRouteMeta from '@mobile-core/components/MobileRouteMeta.vue'
import type { Waybill } from '@/api/types'
import { formatDateTime, formatDuration, formatKm, formatTon } from '@/utils/format'
import { getEstimatedDurationMin, getRouteDistanceKm } from '@/utils/map/route'
import type { getWaybillNavigationTarget } from '@/utils/navigation/navigation'
import TmsStatusTag from '../../../layout/TmsStatusTag/index.vue'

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
const finished = computed(() => ['completed', 'cancelled'].includes(props.waybill.status))
const duration = computed(() => finished.value ? undefined : getEstimatedDurationMin(props.waybill))
const distance = computed(() => finished.value ? undefined : getRouteDistanceKm(props.waybill))
const distanceLabel = computed(() => Number.isFinite(props.waybill.remainingDistanceKm) ? '剩余' : '约')
const prominent = computed(() => props.variant === 'task' || props.variant === 'detail')
const task = computed(() => props.variant === 'task')
const nextStop = computed(() => prominent.value && props.navigation?.address ? props.navigation : null)
const schedule = computed(() => {
  const { plannedLoadTime, plannedUnloadTime } = props.waybill
  const stop = nextStop.value?.stop
  if (stop) {
    const time = stop === '装货地' ? plannedLoadTime : plannedUnloadTime
    return time ? ['计划 ' + formatDateTime(time)] : []
  }
  return [
    plannedLoadTime ? '计划装货 ' + formatDateTime(plannedLoadTime) : '',
    plannedUnloadTime ? '计划卸货 ' + formatDateTime(plannedUnloadTime) : ''
  ].filter(Boolean)
})
const amounts = computed(() => {
  const item = props.waybill
  return [
    Number(item.cargoQuantity) > 0 ? '数量 ' + item.cargoQuantity : '',
    item.cargoWeightTon != null ? formatTon(item.cargoWeightTon) : ''
  ].filter(Boolean)
})
const trip = computed(() => [
  duration.value !== undefined ? '预计 ' + formatDuration(duration.value) : '',
  distance.value !== undefined ? distanceLabel.value + ' ' + formatKm(distance.value) : ''
].filter(Boolean))
</script>

<template>
  <view class="route-summary" :class="`route-summary--${variant}`">
    <view v-if="task" class="route-summary__identity route-summary__identity--top">
      <!-- #ifdef APP-HARMONY -->
      <MobileIcon name="waybill" :size="19" tone="muted" aria-hidden="true" />
      <!-- #endif -->
      <!-- #ifndef APP-HARMONY -->
      <MobileIcon name="waybill" :size="19" tone="accent" aria-hidden="true" />
      <!-- #endif -->
      <text class="route-summary__label">{{ heading }}</text>
      <TmsStatusTag v-if="showStatus" :status="waybill.status" />
      <MobileIcon name="chevron" class="route-summary__disclosure" size="14px" tone="muted" aria-hidden="true" />
    </view>
    <view v-else-if="variant === 'detail'" class="route-summary__identity route-summary__identity--top">
      <text class="route-summary__number" translate="no">{{ waybill.waybillNo || '暂无运单号' }}</text>
    </view>

    <view v-if="!task" class="route-summary__head mobile-card-identity" :class="{ 'route-summary__list-row': variant === 'list' }">
      <view class="route-summary__route mobile-card-identity__main">
        <MobileRoute :origin="origin" :destination="destination" emphasis="subtitle" />
      </view>
      <TmsStatusTag v-if="showStatus" :status="waybill.status" />
    </view>

    <view v-if="nextStop" class="route-summary__destination">
      <view class="route-summary__when">
        <MobileInlineLabel icon="location" label-tone="accent" :label="nextStop.stop" icon-size="14px" />
        <text v-for="time in schedule" :key="time" class="route-summary__time route-summary__time--scheduled">{{ time }}</text>
      </view>
      <text class="route-summary__next-address">{{ nextStop.address }}</text>
    </view>
    <view v-else-if="variant !== 'compact' && (pickup || delivery)" class="route-summary__stops" :class="{ 'route-summary__stops--list': variant === 'list' }">
      <view v-if="pickup" class="route-summary__stop mobile-inline-pair mobile-inline-pair--start" :class="{ 'route-summary__stop--list': variant === 'list' }">
        <view class="mobile-inline-pair__icon"><text class="route-summary__stop-label">装</text></view>
        <text class="route-summary__address">{{ pickup }}</text>
      </view>
      <view v-if="delivery" class="route-summary__stop mobile-inline-pair mobile-inline-pair--start" :class="{ 'route-summary__stop--list': variant === 'list' }">
        <view class="mobile-inline-pair__icon"><text class="route-summary__stop-label route-summary__stop-label--end">卸</text></view>
        <text class="route-summary__address">{{ delivery }}</text>
      </view>
    </view>
    <MobileRouteMeta v-if="(prominent || variant === 'list') && !nextStop && schedule.length"
      :class="{ 'route-summary__schedule--list': variant === 'list' }" :items="schedule" />
    <view v-if="task" class="route-summary__identity route-summary__task-route">
      <MobileRoute :origin="origin" :destination="destination" />
      <text class="route-summary__number" translate="no">{{ waybill.waybillNo || '暂无运单号' }}</text>
    </view>

    <slot name="operations" />

    <view v-if="variant !== 'detail' && (waybill.cargoName || amounts.length)" class="route-summary__cargo mobile-inline-pair mobile-inline-pair--start"
      :class="{ 'route-summary__list-row': variant === 'list', 'route-summary__cargo--summary': variant === 'compact' || variant === 'list' }">
      <view class="mobile-inline-pair__icon" aria-hidden="true"><MobileIcon name="box" size="14px" tone="muted" /></view>
      <view class="route-summary__shipment">
        <text v-if="waybill.cargoName" class="route-summary__cargo-name">{{ waybill.cargoName }}</text>
        <MobileRouteMeta v-if="amounts.length" :items="amounts" />
      </view>
    </view>
    <text v-if="variant === 'compact' && waybill.fromStationName && waybill.fromStationName !== origin"
      class="route-summary__station">{{ waybill.fromStationName }}</text>
    <text v-if="variant === 'list' && cargoNo" class="route-summary__station" translate="no">货号 {{ cargoNo }}</text>
    <view v-if="prominent && trip.length" class="route-summary__trip mobile-inline-pair mobile-inline-pair--start">
      <view class="mobile-inline-pair__icon" aria-hidden="true"><MobileIcon name="time" size="14px" tone="muted" /></view>
      <MobileRouteMeta class="route-summary__trip-values" :items="trip" />
    </view>
    <view v-if="!prominent" class="route-summary__identity">
      <text class="route-summary__number" translate="no">{{ waybill.waybillNo || '暂无运单号' }}</text>
      <text v-if="duration !== undefined" class="route-summary__time">预计 {{ formatDuration(duration) }}</text>
      <text v-else-if="waybill.status === 'completed' && waybill.completedAt" class="route-summary__time">完成于 {{ formatDateTime(waybill.completedAt) }}</text>
      <MobileIcon name="chevron" class="route-summary__disclosure" size="13px" tone="muted" aria-hidden="true" />
    </view>
  </view>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.route-summary {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(6px);
  color: var(--mobile-workspace-muted);
  text-align: start;
  overflow-wrap: anywhere;
}
.route-summary--task, .route-summary--detail { @include native-layout.gap(8px); }
.route-summary__identity, .route-summary__when {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  @include native-layout.gap(4px 10px);
  min-width: 0;
  font-size: var(--mobile-type-caption);
  font-weight: 500;
  line-height: 1.35;
}
.route-summary__label {
  flex: 1;
  min-width: 0;
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-subtitle, 16px);
  font-weight: 700;
}
.route-summary__task-route { justify-content: space-between; }
.route-summary__task-route .route-summary__number { flex: 0 1 auto; }
.route-summary__number {
  flex: 1 1 104px;
  min-width: 0;
  color: var(--mobile-workspace-muted);
  font-size: var(--mobile-type-caption);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.route-summary__route { --mobile-route-size: var(--mobile-type-subtitle); min-width: 0; }
.route-summary__destination {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(4px);
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--mobile-workspace-accent-surface);
}
.route-summary__when {
  justify-content: space-between;
  color: var(--mobile-workspace-accent);
  font-weight: 700;
}
.route-summary__time { min-width: 0; font-size: var(--mobile-type-caption); font-variant-numeric: tabular-nums; }
/* #ifdef H5 */
.route-summary__next-address, .route-summary__address {
  text-wrap: balance;
  overflow-wrap: anywhere;
}
/* #endif */
.route-summary__next-address {
  min-width: 0;
  font-size: var(--mobile-type-body);
  color: var(--mobile-workspace-ink);
  line-height: 1.4;
  font-weight: 550;
}
.route-summary__stops { @include native-layout.grid-flow; @include native-layout.gap(6px); }
.route-summary__cargo, .route-summary__trip, .route-summary__stop {
  --mobile-inline-pair-gap: 6px;
  --mobile-inline-pair-leading: 1.4;
  min-width: 0;
  font-size: var(--mobile-type-name);
}
.route-summary__address { min-width: 0; color: var(--mobile-workspace-ink); font-size: var(--mobile-type-label); line-height: 1.4; }
.route-summary__shipment {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  @include native-layout.gap(2px 8px);
}
.route-summary__cargo-name {
  min-width: 0;
  /* #ifndef APP */
  max-width: 100%;
  /* #endif */
  overflow-wrap: anywhere;
  font-size: var(--mobile-type-label);
  line-height: 1.4;
  color: var(--mobile-workspace-ink);
  font-weight: 550;
}
.route-summary__trip, .route-summary__trip-values, .route-summary__station {
  color: var(--mobile-workspace-muted);
  font-size: var(--mobile-type-caption);
  line-height: 1.35;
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

/* #ifdef APP && VUE3-VAPOR */
.route-summary__head, .route-summary__stops, .route-summary__destination, .route-summary__cargo { margin-bottom: 8px; }
.route-summary__number, .route-summary__route { flex: 1; }
.route-summary__when, .route-summary__stop { margin-bottom: 4px; }
.route-summary__identity--top { margin-bottom: 8px; }
.route-summary__list-row { margin-bottom: 6px; }
.route-summary__stops--list { margin-bottom: 4px; }
.route-summary__address, .route-summary__shipment, .route-summary__trip-values {
  flex: 1;
  margin-left: 6px;
}
.route-summary__cargo-name { margin-right: 8px; flex-shrink: 1; }
.route-summary__label { margin: 0 8px; }
.route-summary__task-route { margin-bottom: 8px; }
.route-summary__station, .route-summary__time { color: var(--mobile-workspace-muted); }
.route-summary__time--scheduled { color: var(--mobile-workspace-accent); font-weight: 700; }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.route-summary { --mobile-route-meta-row-gap: 0px; }
.route-summary__identity, .route-summary__number, .route-summary__label, .route-summary__time { line-height: 1.35; }
.route-summary__number, .route-summary__time { font-size: var(--mobile-type-caption, 12px); }
.route-summary--compact { --route-summary-row-gap: 6px; }
.route-summary__head, .route-summary__cargo { margin-bottom: var(--route-summary-row-gap, 8px); }
.route-summary__list-row { margin-bottom: 6px; }
.route-summary__label { margin: 0 10px; }
.route-summary__disclosure { margin-left: 10px; }
/* The web grid counts the 14px icon line box even when its text is smaller. */
.route-summary__stop--list, .route-summary__cargo--summary { min-height: 19.6px; }
.route-summary__stop--list, .route-summary__station { margin-bottom: 6px; }
.route-summary__stops--list { margin-bottom: 0; }
/* The last line already contributes 3px of the 6px gap before cargo. */
.route-summary__schedule--list { --mobile-route-meta-row-gap: 3px; margin-bottom: 3px; }
.route-summary__when { --mobile-inline-label-size: 12px; }
/* #endif */
</style>
