<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import type { Waybill } from '@/api/types'
import { STATUS_LABEL } from '@/utils/format'
import { getWaybillNavigationTarget, openWaybillNavigation } from '@/utils/navigation/navigation'
// #ifdef APP-HARMONY || APP-ANDROID
import TmsDestinationSheet from '../TmsDestinationSheet/index.vue'
// #endif
import TmsProgress from '../../layout/TmsProgress/index.vue'
import TmsRouteSummary from './modules/TmsRouteSummary.vue'

defineOptions({ options: { styleIsolation: 'apply-shared' }, name: 'TmsRouteCard' })

const props = withDefaults(defineProps<{
  waybill: Waybill
  showActions?: boolean
  showProgress?: boolean
  showStatus?: boolean
  clickable?: boolean
  variant?: 'default' | 'task' | 'compact' | 'list' | 'detail'
  title?: string
}>(), {
  showActions: false,
  showProgress: false,
  showStatus: true,
  clickable: true,
  variant: 'default'
})

const emit = defineEmits<{
  open: [waybill: Waybill]
}>()

const heading = computed(() => props.variant === 'task' ? props.title || '当前任务' : undefined)
const navigation = computed(() => {
  if (props.variant === 'list' || props.variant === 'compact' || props.waybill.status === 'cancelled') return null
  const target = getWaybillNavigationTarget(props.waybill)
  return target.point || target.address ? target : null
})
const destinationVisible = ref(false)
const addressNotice = ref({ title: '', message: '' })
const addressNoticeVisible = ref(false)
let navigationActive = true
onBeforeUnmount(() => { navigationActive = false })

function navigate() {
  if (!navigation.value || addressNoticeVisible.value) return
  // #ifdef APP-HARMONY || APP-ANDROID
  destinationVisible.value = true
  // #endif
  // #ifndef APP-HARMONY || APP-ANDROID
  openWaybillNavigation(navigation.value, (title, message) => {
    if (!navigationActive || addressNoticeVisible.value) return
    addressNotice.value = { title, message }
    addressNoticeVisible.value = true
  })
  // #endif
}

const accessibilityLabel = computed(() => {
  const item = props.waybill
  const origin = item.originCity || item.fromStationName || '发货地待确认'
  const destination = item.destinationCity || item.toStationName || '收货地待确认'
  const status = props.showStatus ? STATUS_LABEL[item.status] : ''
  return [`${origin}到${destination}`, `运单号 ${item.waybillNo || '待确认'}`, status, heading.value, item.cargoName].filter(Boolean).join('，')
})
</script>

<template>
  <view class="route-card" :class="[`route-card--${variant}`, { 'mobile-card-surface': variant !== 'compact' }]">
    <MobileAction
      v-if="clickable"
      class="route-card__open"
      block
      :aria-label="accessibilityLabel"
      @click="emit('open', waybill)"
    >
      <view class="route-card__summary" :class="{ 'route-card__summary--task': variant === 'task' }">
        <view class="route-card__content">
          <TmsRouteSummary :waybill="waybill" :variant="variant" :show-status="showStatus" :heading="heading" :navigation="navigation" />
        </view>
      </view>
    </MobileAction>
    <view v-else class="route-card__summary" :class="{ 'route-card__summary--task': variant === 'task' }">
      <view class="route-card__content">
        <TmsRouteSummary :waybill="waybill" :variant="variant" :show-status="showStatus" :heading="heading" :navigation="navigation">
          <template #operations>
            <slot v-if="variant === 'detail'" name="operations" />
          </template>
        </TmsRouteSummary>
      </view>
    </view>

    <view v-if="showProgress" class="route-card__progress" :class="{ 'route-card__progress--task': variant === 'task' }">
      <TmsProgress :status="waybill.status" />
    </view>

    <view v-if="!!navigation || showActions" class="route-card__actions" :class="{ 'route-card__actions--task': variant === 'task', 'route-card__actions--detail': variant === 'detail', 'route-card__actions--list': variant === 'list' }">
      <slot v-if="showActions" />
      <view v-if="navigation" class="route-card__nav" :class="{ 'route-card__nav--task': variant === 'task', 'route-card__nav--detail': variant === 'detail' }">
        <MobileAction variant="link" :block="variant === 'task'" leading-icon="nav" label="导航" icon-size="16px"
          :aria-label="`导航到${navigation.stop}`" @click="navigate" />
      </view>
    </view>

    <!-- #ifdef APP-HARMONY || APP-ANDROID -->
    <TmsDestinationSheet v-if="!!navigation" v-model="destinationVisible" :title="navigation.stop"
      :name="navigation.name" :address="navigation.address" :point="navigation.point" route />
    <!-- #endif -->
    <!-- #ifndef H5 -->
    <MobileConfirmDialog v-if="addressNotice.title" v-model="addressNoticeVisible"
      :title="addressNotice.title" :message="addressNotice.message"
      confirm-text="知道了" :show-cancel="false" :destructive="false" />
    <!-- #endif -->
  </view>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.route-card {
  --route-card-padding: var(--mobile-workspace-card-padding, 16px);
  min-width: 0;
  background: var(--mobile-workspace-surface, var(--tms-surface));
  border: 1px solid transparent;
  border-radius: var(--mobile-workspace-card-radius, 20px);
}

.route-card__summary {
  display: flex;
  align-items: center;
  min-width: 0;
  @include native-layout.gap(8px);
  padding: var(--route-card-padding);
}

/* #ifndef APP && VUE3-VAPOR */
.route-card__open { display: block; border-radius: inherit; }
/* #endif */

.route-card__content { flex: 1; min-width: 0; }

.route-card__progress { margin: 0 var(--route-card-padding) 14px; }
.route-card__actions {
  --mobile-action-link-color: var(--mobile-workspace-accent, var(--tms-primary));
  --mobile-action-link-font-size: var(--mobile-type-label);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  @include native-layout.gap(4px 8px);
  margin-inline: var(--route-card-padding);
  padding-block: 3px;
  border-top: 1px solid var(--mobile-workspace-line, var(--tms-line-subtle));
}

.route-card__summary--task { padding-bottom: 8px; }

.route-card__progress--task {
  padding-top: 8px;
  margin-bottom: 0;
  border-top: 1px solid var(--mobile-workspace-line);
}

.route-card__actions--task {
  padding-block: 8px var(--route-card-padding);
  border-top: 0;
  @include native-layout.gap(8px);
}
.route-card__nav--task {
  flex: 1 1 88px;
  min-width: 0;
  margin-inline-start: auto;
  /* #ifdef H5 */
  flex-basis: max(88px, 5.25rem);
  @supports (width: 1ic) {
    flex-basis: max(88px, 5.25rem, 4.5ic);
  }
  /* #endif */
}

/* #ifdef H5 */
@supports (width: 1ic) {
  .route-card__progress :deep(.progress__label) { padding-inline: max(1px, 0.5ic - 7px); }
}
/* #endif */

.route-card__actions--detail {
  --mobile-action-link-padding: 0 4px;
  justify-content: space-between;
  @include native-layout.gap(4px, column);
}

.route-card__actions--list { justify-content: flex-end; }
/* #ifdef H5 */
@media (prefers-contrast: more), (forced-colors: active) {
  .route-card { border-color: var(--mobile-workspace-ink); }
}
/* #endif */

.route-card--compact {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.route-card--compact .route-card__open:focus-visible { outline-offset: -3px; }

.route-card__nav--detail {
  display: flex;
  min-width: 0;
}

/* #ifndef APP && VUE3-VAPOR */
.route-card__actions:empty { display: none; }
/* #endif */

@media (hover: hover) {
  .route-card__open:hover { background: var(--tms-surface-soft); }
}

/* #ifdef APP && VUE3-VAPOR */
.route-card__open {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 0;
}
.route-card__summary {
  flex-direction: row;
  align-self: stretch;
  padding: 12px;
}
.route-card__summary--task { padding-bottom: 8px; }
.route-card__progress { margin: 0 12px; }
.route-card__actions { margin: 0 12px; padding: 3px 0; }
.route-card__actions--task { padding: 8px 0 12px; }
.route-card__nav--task { margin-left: 8px; }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
/* Reserve the web card's edge outside the 12px content inset. */
.route-card--list, .route-card--compact {
  border-width: 1px;
  border-color: transparent;
}
/* #endif */
</style>
