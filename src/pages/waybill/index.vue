<script setup lang="ts">
import { useSceneMotion } from '@mobile-core/native-motion'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import { computed, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue'
import { onLoad, onPageScroll, onPageShow, onReachBottom, onShow } from '@dcloudio/uni-app'
import { createLatestRequest } from '@mobile-core/latest-request'
import { mergePageRows } from '@mobile-core/list-rows'
import { createNativeScrollPosition } from '@mobile-core/native-scroll-position'
import { runNativePull, usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import { watchMobilePageQuery } from '@mobile-core/watchMobilePageQuery'
import TmsBottomNav from '@/components/business/layout/TmsBottomNav/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileSegmented from '@mobile-core/components/MobileSegmented.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import DriverRootHeader from '@/components/business/layout/DriverRootHeader/index.vue'
import DriverRootMenu from '@/components/business/layout/DriverRootMenu/index.vue'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import TmsRouteCard from '@/components/business/route/TmsRouteCard/index.vue'
import type { WaybillCursor, WaybillPage, WaybillStatusGroup } from '@/api/operations/waybill'
import type { Waybill } from '@/api/types'
import { ApiRequestError, getUserFacingErrorMessage } from '@/api/supabase'
import { useAuthStore } from '@/stores/auth'
import { useWaybillStore } from '@/stores/waybill'
import { usePageTheme } from '@/composables/usePageTheme'
import { canReportWaybillExpense } from '@/utils/expense/expense-status'
import { STATUS_LABEL } from '@/utils/format'

defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ searchKeyboard: [visible: boolean]; rootMenu: [] }>()
const actionsOpen = ref(false)
function openMenu() {
  if (props.embedded) emit('rootMenu')
  else actionsOpen.value = true
}
const searchKeyboard = ref(false)
function onSearchKeyboard(height: number) {
  searchKeyboard.value = height > 0
  if (props.embedded) emit('searchKeyboard', searchKeyboard.value)
}
const { theme, themeName, screenClass } = usePageTheme()
const waybill = useWaybillStore()
const auth = useAuthStore()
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
const service = ref<'weighbridge' | 'expense' | 'receipt'>()
const pending = ref(true)
const result = ref<{ key: string; items: Waybill[]; total: number; cursor: WaybillCursor | null }>()
const loadError = ref('')
const moreError = ref(''), moreBusy = ref(false)
const search = ref('')
const keyword = ref('')
const batchSize = 20
const query = computed(() => ({ group: active.value, keyword: keyword.value, expenseOnly: service.value === 'expense' }))
const queryKey = computed(() => JSON.stringify(query.value))
const currentResult = computed(() => result.value?.key === queryKey.value ? result.value : undefined)
const rows = computed(() => {
  const items = currentResult.value?.items ?? []
  return service.value === 'receipt' ? items.filter(item => item.status === 'signed' || item.status === 'completed') : items
})
const hasMore = computed(() => !!currentResult.value?.cursor)
const title = computed(() => service.value === 'weighbridge' ? '过磅记录' : service.value === 'expense' ? '在途费用' : service.value === 'receipt' ? '电子回单' : '运单')
const resultTitle = computed(() => pending.value ? '正在更新任务…' : service.value === 'receipt'
  ? '已加载 ' + rows.value.length + ' 笔签收运单' : `${keyword.value ? '找到' : '共'} ${currentResult.value?.total ?? 0} 项任务`)
const requests = createLatestRequest()
watch(() => auth.sessionRevision, () => {
  requests.invalidate()
  result.value = undefined
  pending.value = moreBusy.value = false
  loadError.value = moreError.value = ''
}, { flush: 'sync' })
const scrollBodyId = props.embedded ? 'driver-waybills' : undefined
const embeddedScroll = scrollBodyId ? createNativeScrollPosition(scrollBodyId) : undefined
let scrollTop = 0
let returnScroll: number | undefined
const tabs: Array<{ label: string; value: WaybillStatusGroup }> = [
  { label: '全部', value: 'all' },
  { label: STATUS_LABEL.pending, value: 'pending' },
  { label: '进行中', value: 'active' },
  { label: '已完成', value: 'completed' }
]

const filters = computed(() => {
  if (service.value === 'receipt') return tabs.filter(tab => tab.value !== 'pending')
    .map(tab => tab.value === 'active' ? { ...tab, label:'待收车' } : tab)
  return service.value === 'expense' ? tabs.filter(tab => tab.value !== 'pending') : tabs
})

function applySearch(value: string) {
  if (value.trim() === keyword.value) return
  embeddedScroll?.reset()
  keyword.value = value.trim()
  void load()
}

async function showMore(automatic = false) {
  const list = currentResult.value, cursor = list?.cursor
  if (!list || !cursor || pending.value || moreBusy.value || loadError.value ||
      (automatic && moreError.value) || keyword.value !== search.value.trim()) return
  const current = requests.snapshot()
  moreBusy.value = true
  moreError.value = ''
  try {
    const page = await waybill.loadPage(query.value, cursor, batchSize)
    if (!current() || currentResult.value?.key !== list.key) return
    result.value = { ...list, items: mergePageRows(list.items, page.records, row => row.id),
      cursor: page.nextCursor?.id === cursor.id ? null : page.nextCursor }
  } catch (cause) {
    if (current()) {
      if (cause instanceof ApiRequestError && (cause.status === 401 || cause.status === 403)) {
        result.value = undefined
        loadError.value = getUserFacingErrorMessage(cause, '当前账号无法查看运单')
      } else moreError.value = getUserFacingErrorMessage(cause, '更多运单加载失败，请重试')
    }
  } finally { if (current()) moreBusy.value = false }
}

function readQuery(query?: Record<string, unknown>) {
  return {
    group: (query?.service === 'expense' || query?.service === 'receipt') && query.group === 'pending' ? 'all'
      : tabs.find(tab => tab.value === query?.group)?.value ?? 'all',
    service: query?.service === 'weighbridge' || query?.service === 'expense' || query?.service === 'receipt' ? query.service : undefined
  } as const
}

onScopeDispose(requests.invalidate)
if (props.embedded) {
  onMounted(() => { void load() })
  onPageShow(() => {
    void nextTick(() => embeddedScroll?.restore())
    void refreshList()
  })
} else {
  onReachBottom(() => { void showMore(true) })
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
    keyword.value = ''
    if (active.value === route.group) { scrollTo(0); void load() }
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

async function load() {
  const isCurrent = requests.start()
  const scope = query.value, key = queryKey.value
  const target = Math.max(batchSize, currentResult.value?.items.length ?? 0)
  pending.value = true
  moreBusy.value = false
  loadError.value = moreError.value = ''
  try {
    const seenCursors = new Set<string>()
    let items: Waybill[] = [], cursor: WaybillCursor | null = null, total = 0
    do {
      const page: WaybillPage = await waybill.loadPage(scope, cursor, Math.min(100, target - items.length))
      if (!isCurrent()) return
      if (!cursor) total = page.total ?? page.records.length
      items = mergePageRows(items, page.records, row => row.id)
      cursor = page.records.length ? page.nextCursor : null
      if (cursor && seenCursors.has(cursor.id)) cursor = null
      if (cursor) seenCursors.add(cursor.id)
    } while (cursor && items.length < target)
    result.value = { key, items, total, cursor }
  } catch (error) {
    if (isCurrent()) {
      if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) result.value = undefined
      const label = tabs.find(tab => tab.value === scope.group)?.label
      loadError.value = getUserFacingErrorMessage(error, label ? `${label}任务同步失败，请重试` : '运单加载失败，请重试')
    }
  } finally {
    if (isCurrent()) pending.value = false
  }
}

const pulling = ref(false)
function pullList() {
  return runNativePull(pulling, refreshList)
}
function refreshList() {
  if (!pending.value) return load()
}

function switchGroup(value: WaybillStatusGroup) {
  if (value === active.value) return
  active.value = value
  if (embeddedScroll) embeddedScroll.reset()
  else scrollTo(0)
  void load()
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
  if (embeddedScroll) embeddedScroll.remember()
  else returnScroll = scrollTop
  // #ifdef H5
  returnScroll = document.body.scrollTop
  // #endif
  uni.navigateTo({ url, fail() {
    embeddedScroll?.clear()
    returnScroll = undefined
  } })
}

function openWaybill(item: Waybill) {
  const id = encodeURIComponent(item.id)
  const page = service.value === 'weighbridge' ? 'Weighbridge' : service.value === 'expense' ? 'Expense' : 'Detail'
  openFromList(`/pages/waybill/${page}?id=${id}`)
}

const sceneMotion = useSceneMotion(() => 'waybill')
</script>


<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass]"
      :scroll-body-id="scrollBodyId" :refreshable="embedded"
      :refreshing="pulling" @refresh="pullList" @more="showMore(true)">
      <MobileTopBar v-if="service" :title="title" show-back capsule="always" back-fallback="/pages/mine/index" />
      <DriverRootHeader v-else tab="waybill" :title="title" @menu="openMenu" />

      <view :style="sceneMotion" class="mobile-tab-body driver-content" :class="{ 'driver-content--tabbed': !service }" role="main">
        <text v-if="service" class="driver-copy waybill-service-note">{{ service === 'receipt' ? '选择签收运单，查看电子回单和签收凭证。' : service === 'weighbridge' ? '选择运单，查看装卸货称重和磅单。' : '选择运单，查看费用和审核状态。' }}</text>
        <!-- ArkUI clips the search shadow at a stack's last child. Keep the lens in the page's flex column. -->
        <!-- #ifndef APP-HARMONY -->
        <view class="waybill-filters driver-stack" :class="{ 'waybill-filters--primary': !service }">
        <!-- #endif -->
          <MobileSegmented surface="hybrid" :key="statusFilterKey" single-row class="waybill-status-options"
            :model-value="active"
            :options="filters"
            label="运单状态筛选"
            @update:model-value="switchGroup"
          />
          <MobileSearch v-model="search" name="waybill-search" label="搜索运单号、货物或地点"
            placeholder="搜索运单号、货物或地点" :debounce="120" liquid separate-clear dismiss-on-submit fit-keyboard
            @keyboard="onSearchKeyboard"
            @search="applySearch" @clear="applySearch('')" />
        <!-- #ifndef APP-HARMONY -->
        </view>
        <!-- #endif -->

        <MobileLoadError v-if="loadError && currentResult" inline title="运单刷新失败"
          message="当前显示上次查询结果。" @retry="refreshList" />
        <MobilePageSkeleton
          v-if="!currentResult"
          compact
          label="正在同步运输任务…"
          :error="loadError"
          @retry="refreshList"
        />
        <view v-else-if="rows.length || hasMore" :key="active" class="driver-stack mobile-results" :aria-busy="pending">
          <view class="waybill-count" role="status">
            <MobileSectionHeading :title="resultTitle" :icon="keyword ? 'search' : 'waybill'" />
          </view>
          <TmsRouteCard
            v-for="item in rows"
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
              @click="openFromList(`/pages/waybill/Expense?id=${encodeURIComponent(item.id)}&create=1`)"
            >
              <MobileInlineLabel icon="expense" label-tone="accent" label="费用上报" />
            </MobileAction>
          </TmsRouteCard>
          <MobileListFooter v-if="hasMore || rows.length > batchSize || moreError" auto-load
            :auto-load-key="currentResult?.cursor?.id || ''" :count="rows.length" :can-load-more="hasMore && !pending && !loadError"
            :loading="moreBusy" :error="moreError" :finished="!hasMore" @more="showMore" />
        </view>
        <MobileEmptyState v-else-if="keyword" class="driver-card waybill-empty" icon="waybill" title="没有匹配的运单"
          description="试试运单号的一部分、货物名或站点名称。" action-label="清空搜索" @action="search = ''; applySearch('')" />
        <MobileEmptyState v-else class="driver-card waybill-empty" icon="waybill" title="当前筛选下暂无任务" description="可以切换状态，或下拉刷新查看新任务。"
          :action-label="active === 'all' ? '刷新任务' : '查看全部'"
          @action="active === 'all' ? refreshList() : switchGroup('all')" />
      </view>

      <template #overlay>
        <TmsBottomNav v-if="!embedded && !service && !searchKeyboard" active="waybill" />
        <DriverRootMenu v-if="!embedded && !service" v-model="actionsOpen" tab="waybill" native-hosted />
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
.waybill-status-options { margin-bottom: 12px; }
.waybill-count { margin-top: 16px; --mobile-section-heading-gap: 0px; }
/* #ifndef APP-HARMONY */
.waybill-filters--primary { margin-top: -8px; }
.waybill-list-card { margin-top: 10px; }
/* #endif */
/* #ifdef APP-HARMONY */
.waybill-list-card { margin-top: 12px; }
.waybill-empty { margin-top: 12px; margin-bottom: 0; }
/* #endif */
/* #endif */
</style>
