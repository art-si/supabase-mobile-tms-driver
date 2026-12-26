<script setup lang="ts">
import { useSceneMotion } from '@mobile-core/native-motion'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import { computed, nextTick, onMounted, onScopeDispose, ref } from 'vue'
import { onLoad, onPageScroll, onPageShow, onReachBottom, onShow } from '@dcloudio/uni-app'
import { createLatestRequest } from '@mobile-core/latest-request'
import { usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import { watchMobilePageQuery } from '@mobile-core/watchMobilePageQuery'
import TmsBottomNav from '@/components/business/TmsBottomNav.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import TmsPageSkeleton from '@mobile-core/components/TmsPageSkeleton.vue'
import TmsRouteCard from '@/components/business/TmsRouteCard.vue'
import type { WaybillStatusGroup } from '@/api/waybill'
import type { Waybill } from '@/api/types'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { useWaybillStore } from '@/stores/waybill'
import { usePageTheme } from '@/composables/usePageTheme'
import { canReportWaybillExpense } from '@/utils/expense-status'
import { STATUS_LABEL } from '@/utils/format'

defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ searchKeyboard: [visible: boolean] }>()
const searchKeyboard = ref(false)
function onSearchKeyboard(height: number) {
  searchKeyboard.value = height > 0
  if (props.embedded) emit('searchKeyboard', searchKeyboard.value)
}
const { theme, themeName, screenClass } = usePageTheme()
const waybill = useWaybillStore()
const active = ref<WaybillStatusGroup>('all')
// Vapor retains the initial glass highlight when switching groups in place.
const statusFilterKey = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  return active.value
  // #endif
  // #ifndef APP && VUE3-VAPOR
  return 'waybill-status'
  // #endif
})
const service = ref<'weighbridge' | 'expense'>()
const pending = ref(true)
const result = ref<{ group: WaybillStatusGroup; items: Waybill[] }>()
const loadError = ref('')
const currentResult = computed(() => result.value?.group === active.value ? result.value : undefined)
const search = ref('')
const keyword = ref('')
const batchSize = 20
const visibleCount = ref(batchSize)
const available = computed(() => service.value === 'expense'
  ? currentResult.value?.items.filter(item => canReportWaybillExpense(item.status)) ?? []
  : currentResult.value?.items ?? [])
const rows = computed(() => {
  const query = keyword.value.toLowerCase()
  if (!query) return available.value
  return available.value.filter(item => [
    item.waybillNo, item.orderNo, item.cargoNo, item.goodsNo, item.cargoName,
    item.originCity, item.destinationCity, item.fromStationName, item.toStationName,
    item.senderAddress, item.shipperAddress, item.receiverAddress
  ].some(value => value?.toLowerCase().includes(query)))
})
const visibleRows = computed(() => rows.value.slice(0, visibleCount.value))
const hasMore = computed(() => visibleCount.value < rows.value.length)
const title = computed(() => service.value === 'weighbridge' ? '过磅记录' : service.value === 'expense' ? '在途费用' : '运单')
const resultTitle = computed(() => pending.value ? '正在更新任务…' : `${keyword.value ? '找到' : '共'} ${rows.value.length} 项任务`)
const requests = createLatestRequest()
let scrollTop = 0
let returnScroll: number | undefined
const tabs: Array<{ label: string; value: WaybillStatusGroup }> = [
  { label: '全部', value: 'all' },
  { label: STATUS_LABEL.pending, value: 'pending' },
  { label: '进行中', value: 'active' },
  { label: '已完成', value: 'completed' }
]

const filters = computed(() => service.value === 'expense' ? tabs.filter(tab => tab.value !== 'pending') : tabs)

function applySearch(value: string) {
  keyword.value = value
  visibleCount.value = batchSize
}

function showMore() {
  if (hasMore.value && !pending.value) visibleCount.value += batchSize
}

function readQuery(query?: Record<string, unknown>) {
  return {
    group: query?.service === 'expense' && query.group === 'pending' ? 'all'
      : tabs.find(tab => tab.value === query?.group)?.value ?? 'all',
    service: query?.service === 'weighbridge' || query?.service === 'expense' ? query.service : undefined
  } as const
}

onScopeDispose(requests.invalidate)
if (props.embedded) {
  onMounted(() => { void load() })
  onPageShow(() => { void refreshList() })
} else {
  onReachBottom(showMore)
  onLoad(query => {
    const route = readQuery(query)
    active.value = route.group
    service.value = route.service
  })
  watchMobilePageQuery('/pages/waybill/index', query => {
    const route = readQuery(query)
    if (active.value === route.group && service.value === route.service) return
    service.value = route.service
    search.value = ''
    applySearch('')
    if (active.value === route.group) scrollTo(0)
    else switchGroup(route.group)
  })

  onPageScroll((event) => {
    scrollTop = event.scrollTop
  })

  onShow(async () => {
    if (returnScroll !== undefined) {
      const position = returnScroll
      returnScroll = undefined
      await nextTick()
      // #ifdef H5
      // Wait for the H5 router to finish restoring its own position.
      requestAnimationFrame(() => requestAnimationFrame(() => scrollTo(position)))
      // #endif
      // #ifndef H5
      scrollTo(position)
      // #endif
    }
    void load()
  })

  usePullDownRefresh(refreshList, () => !pending.value)
}

async function load(group: WaybillStatusGroup = active.value) {
  const isCurrent = requests.start()
  pending.value = true
  loadError.value = ''
  try {
    const items = await waybill.loadList(group)
    if (isCurrent()) result.value = { group, items }
  } catch (error) {
    if (isCurrent()) {
      const label = tabs.find(tab => tab.value === group)?.label
      loadError.value = getUserFacingErrorMessage(error, label ? `${label}任务同步失败，请重试` : '运单加载失败，请重试')
    }
  } finally {
    if (isCurrent()) pending.value = false
  }
}

function refreshList() {
  if (!pending.value) return load()
}

function switchGroup(value: WaybillStatusGroup) {
  if (value === active.value) return
  active.value = value
  visibleCount.value = batchSize
  scrollTo(0)
  void load(value)
}

function scrollTo(position: number) {
  // #ifdef H5
  // The H5 shell scrolls the body, while Uni's pageScrollTo scrolls the window.
  document.body.scrollTop = position
  // #endif
  // #ifndef H5
  uni.pageScrollTo({ scrollTop: position, duration: 0 })
  // #endif
}

function openFromList(url: string) {
  if (!props.embedded) returnScroll = scrollTop
  // #ifdef H5
  returnScroll = document.body.scrollTop
  // #endif
  uni.navigateTo({ url, fail() { returnScroll = undefined } })
}

function openWaybill(item: Waybill) {
  const id = encodeURIComponent(item.id)
  openFromList(`/pages/waybill/${service.value || 'detail'}?id=${id}`)
}

const sceneMotion = useSceneMotion(() => 'waybill')
</script>


<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass]"
      :scroll-body-id="embedded ? 'driver-waybills' : undefined" :refreshable="embedded"
      :refreshing="pending && !!result" @refresh="refreshList" @more="showMore">
      <MobileTopBar :title="title" :show-back="Boolean(service)" capsule="always" back-fallback="/pages/mine/index" />

      <view :style="sceneMotion" class="mobile-tab-body driver-content" :class="{ 'driver-content--tabbed': !service }" role="main">
        <text v-if="service" class="driver-copy waybill-service-note">{{ service === 'weighbridge' ? '选择运单，查看装卸货称重和磅单。' : '选择运单，查看费用和审核状态。' }}</text>
        <view class="waybill-filters driver-stack" :class="{ 'waybill-filters--primary': !service }">
          <MobileSegmented :key="statusFilterKey" single-row class="waybill-status-options"
            :model-value="active"
            :options="filters"
            label="运单状态筛选"
            @update:model-value="switchGroup"
          />
          <MobileSearch v-model="search" name="waybill-search" label="搜索运单号、货物或地点"
            placeholder="搜索运单号、货物或地点" :debounce="120" liquid dismiss-on-submit fit-keyboard
            @keyboard="onSearchKeyboard"
            @search="applySearch" @clear="applySearch('')" />
        </view>

        <MobileLoadError v-if="loadError && currentResult" inline title="运单刷新失败"
          message="当前显示上次查询结果。" @retry="refreshList" />
        <TmsPageSkeleton
          v-if="!currentResult"
          compact
          label="正在同步运输任务…"
          :error="loadError"
          @retry="refreshList"
        />
        <view v-else-if="rows.length" :key="active" class="driver-stack mobile-results" :aria-busy="pending">
          <view class="waybill-count" role="status">
            <MobileSectionHeading :title="resultTitle" :icon="keyword ? 'search' : 'waybill'" />
          </view>
          <TmsRouteCard
            v-for="item in visibleRows"
            :key="item.id"
            class="waybill-list-card"
            :waybill="item"
            variant="list"
            :show-actions="!service && canReportWaybillExpense(item.status)"
            @open="openWaybill(item)"
          >
            <MobileAction
              class="route-expense-action" variant="link"
              :aria-label="'上报运单 ' + item.waybillNo + ' 的费用'"
              @click="openFromList(`/pages/waybill/expense?id=${encodeURIComponent(item.id)}&create=1`)"
            >
              <MobileInlineLabel icon="expense" label-tone="accent" label="费用上报" />
            </MobileAction>
          </TmsRouteCard>
          <MobileListFooter v-if="rows.length > batchSize" auto-load
            :auto-load-key="visibleRows.length" :count="visibleRows.length" :can-load-more="hasMore && !pending"
            :finished="!hasMore" @more="showMore" />
        </view>
        <MobileEmptyState v-else-if="keyword" class="driver-card" icon="waybill" title="没有匹配的运单"
          description="试试运单号的一部分、货物名或站点名称。" action-label="清空搜索" @action="search = ''; applySearch('')" />
        <MobileEmptyState v-else class="driver-card" icon="waybill" title="当前筛选下暂无任务" description="可以切换状态，或下拉刷新查看新任务。"
          :action-label="active === 'all' ? '刷新任务' : '查看全部'"
          @action="active === 'all' ? refreshList() : switchGroup('all')" />
      </view>

      <template #overlay>
        <TmsBottomNav v-if="!embedded && !service && !searchKeyboard" active="waybill" />
      </template>
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.waybill-filters { min-width: 0; @include native-layout.gap(12px); }
.waybill-count { margin-top: 4px; font-variant-numeric: tabular-nums; }
/* #ifdef APP && VUE3-VAPOR */
.waybill-service-note { margin-bottom: 16px; }
.waybill-filters--primary { margin-top: -8px; }
.waybill-status-options { margin-bottom: 12px; }
.waybill-count { margin-top: 16px; --mobile-section-heading-gap: 0px; }
.waybill-list-card { margin-top: 10px; }
/* #endif */
</style>
