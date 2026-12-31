<script setup lang="ts">
import { useTabPanels } from '@mobile-core/native-motion'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
// #ifdef H5
import { onReady } from '@dcloudio/uni-app'
// #endif
import TmsBottomNav from '@/components/business/layout/TmsBottomNav/index.vue'
import TmsVehicleSummary from '@/components/business/vehicle/TmsVehicleSummary/index.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileInlineLabel from '@mobile-core/components/MobileInlineLabel.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import DriverRootHeader from '@/components/business/layout/DriverRootHeader/index.vue'
import DriverRootMenu from '@/components/business/layout/DriverRootMenu/index.vue'
import { name as driverName } from '../../manifest.json'
import { takeHomeTask } from '@/utils/home-startup'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import TmsRouteCard from '@/components/business/route/TmsRouteCard/index.vue'
import { useProfileStore } from '@/stores/profile'
import { refreshDriverProfile } from '@/composables/useDriverProfile'
import { useWaybillStore } from '@/stores/waybill'
import type { Waybill } from '@/api/types'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { usePageTheme } from '@/composables/usePageTheme'
import { appointmentTypes } from '../../utils/appointment'

const tab = ref<'home' | 'waybill' | 'mine'>('home')
const searchKeyboard = ref(false)
let inPlace = false
// #ifdef APP && VUE3-VAPOR
import DriverWaybills from '../waybill/index.vue'
import DriverAccount from '../mine/index.vue'

inPlace = true
// #endif

function selectTab(key: string) {
  if (key !== 'home' && key !== 'waybill' && key !== 'mine') return
  tab.value = key
  searchKeyboard.value = false
  if (key === 'home') void refresh()
}

const { theme, themeName, screenClass } = usePageTheme()
const profile = useProfileStore()
const waybill = useWaybillStore()
const actionsOpen = ref(false)
const refreshing = ref(false)
const pulling = ref(false)
const showRefresh = computed(() => inPlace ? pulling.value : refreshing.value)

async function pullHome() {
  if (!inPlace) return refresh()
  if (pulling.value) return
  // Vapor can drop the reset if a cached response finishes during the
  // native pull animation. Background tab refreshes should stay silent.
  pulling.value = true
  try {
    await Promise.all([refresh(), new Promise<void>(resolve => setTimeout(resolve, 350))])
  } finally {
    pulling.value = false
  }
}
const loadedTask = ref(false)
const loadError = ref('')
const task = ref<Waybill | null>(null)
const list = ref<Waybill[]>([])

const todoList = computed(() => {
  const candidates = list.value.filter((item) => item.id !== task.value?.id)
  const pending = candidates.filter((item) => item.status === 'pending')
  const supplements = candidates.filter((item) =>
    ['accepted', 'loading', 'transporting', 'unloading', 'signed'].includes(item.status)
  )
  return [...pending, ...supplements].slice(0, 3)
})
const archived = computed(() => task.value?.status === 'completed' || task.value?.status === 'cancelled')
const services = computed(() => {
  const status = task.value?.status
  const kind = status === 'accepted' ? 'pickup' : status === 'transporting' ? 'delivery' : undefined
  const items = [{ label: '异常报备', icon: 'warning', url: '/pages/mine/Exception' }]
  if (kind) items.unshift({ label: appointmentTypes[kind].title, icon: 'schedule', url: '/pages/appointment/index?kind=' + kind })
  return items
})
const taskAction = computed(() => {
  if (!task.value) return null
  const id = encodeURIComponent(task.value.id)
  const detail = `/pages/waybill/Detail?id=${id}`
  switch (task.value.status) {
    case 'pending': return { label: '核对并接受', icon: 'success', url: detail }
    case 'accepted': return { label: '装货打卡', icon: 'location', url: `/pages/waybill/CargoOperation?id=${id}&type=loading` }
    case 'loading': return { label: '录入发车信息', icon: 'vehicle', url: `/pages/waybill/ExecutionOperation?id=${id}&action=departure` }
    case 'transporting': return { label: '到达打卡', icon: 'location', url: `/pages/waybill/CargoOperation?id=${id}&type=unloading&mode=arrival` }
    case 'unloading': return { label: '查看卸货进度', icon: 'box', url: detail }
    case 'signed': return { label: '录入收车信息', icon: 'check', url: `/pages/waybill/ExecutionOperation?id=${id}&action=completion` }
    default: return { label: '查看任务详情', icon: 'arrow-right', url: detail }
  }
})
// #ifdef H5
// Warm the route chunk after the first render. Keep data fetching in the waybill page.
onReady(() => {
  uni.preloadPage({ url: '/pages/waybill/index', fail: () => {} })
})
// #endif

onShow(() => {
  if (tab.value === 'home') void refresh()
})

async function refresh() {
  if (refreshing.value) return
  loadError.value = ''
  refreshing.value = true
  try {
    const first = takeHomeTask()
    const currentTask = first
      ? first.then(current => current === undefined ? waybill.loadHomeTask() : current)
      : waybill.loadHomeTask()
    const results = await Promise.allSettled([
      currentTask.then(current => {
        task.value = current
        loadedTask.value = true
      }),
      waybill.loadList('all').then(items => { list.value = items }),
      first ? Promise.resolve() : refreshDriverProfile()
    ])
    const failed = results.find(result => result.status === 'rejected')
    if (failed?.status === 'rejected') loadError.value = getUserFacingErrorMessage(failed.reason, '首页同步失败，请重试')
  } finally {
    refreshing.value = false
  }
}

function openDetail(id?: string) {
  if (!id) return
  uni.navigateTo({ url: `/pages/waybill/Detail?id=${encodeURIComponent(id)}` })
}

function openService(url: string) {
  uni.navigateTo({ url })
}

function openWaybillList() {
  // #ifdef APP && VUE3-VAPOR
  selectTab('waybill')
  // #endif
  // #ifndef APP && VUE3-VAPOR
  uni.reLaunch({ url: '/pages/waybill/index' })
  // #endif
}

function handleTaskAction() {
  if (taskAction.value) uni.navigateTo({ url: taskAction.value.url })
}
const panels = useTabPanels(() => tab.value, ['home', 'waybill', 'mine'] as const)
</script>

<template>
  <wd-config-provider :theme="themeName">
    <!-- #ifdef APP && VUE3-VAPOR -->
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', screenClass]">
      <view v-if="panels.waybill.visible" :style="panels.waybill.style" :aria-hidden="panels.waybill.leaving">
        <DriverWaybills embedded @root-menu="actionsOpen = true" @search-keyboard="searchKeyboard = tab === 'waybill' && $event" />
      </view>
      <view v-if="panels.mine.visible" :style="panels.mine.style" :aria-hidden="panels.mine.leaving">
        <DriverAccount embedded @root-menu="actionsOpen = true" />
      </view>
      <view v-if="panels.home.visible" :style="panels.home.style" :aria-hidden="panels.home.leaving">
    <!-- #endif -->
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass]"
      scroll-body-id="driver-home-body"
      protect-weixin-capsule refreshable :refreshing="showRefresh"
      :refresh-disabled="actionsOpen" @refresh="pullHome">
      <template #header>
        <DriverRootHeader tab="home" :title="driverName" @menu="actionsOpen = true" />
      </template>

      <view :style="inPlace ? {} : panels.home.style" class="mobile-tab-body driver-content driver-content--tabbed home-page__content" role="main">
        <MobilePageSkeleton
          v-if="!loadedTask"
          label="正在同步运输任务…" :error="loadError" @retry="refresh"
        />
        <template v-else>
          <MobileLoadError v-if="loadError" title="工作台刷新失败" :message="loadError" @retry="refresh" />

          <view class="mobile-group-section">
            <TmsRouteCard
              v-if="task" :waybill="task" variant="task" :show-progress="task.status !== 'cancelled'" :show-actions="!!taskAction"
              :title="archived ? '最近任务' : '当前任务'" @open="openDetail(task.id)"
            >
              <MobileAction
                v-if="taskAction" class="task-card__button"
                :class="{ 'tms-primary-action': !archived }" :variant="archived ? 'link' : 'plain'"
                :glass-material="archived ? undefined : 'tinted'" @click="handleTaskAction"
              >
                <MobileInlineLabel control :icon="taskAction.icon" :label-tone="archived ? 'accent' : 'on-accent'" :label="taskAction.label" :icon-size="16" />
              </MobileAction>
            </TmsRouteCard>
            <template v-else>
              <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
              <MobileEmptyState class="driver-card home-task-empty" icon="waybill" title="当前没有运输任务"
                action-label="查看运单" @action="openWaybillList" />
              <!-- #endif -->
              <!-- #ifndef APP-HARMONY && VUE3-VAPOR -->
              <MobileEmptyState class="driver-card" icon="waybill" title="当前没有运输任务">
                <MobileAction variant="link" class="driver-inline" @click="openWaybillList">查看运单</MobileAction>
              </MobileEmptyState>
              <!-- #endif -->
            </template>
          </view>

          <view v-if="todoList.length" class="mobile-group-section home-tasks">
            <MobileSectionHeading class="home-tasks__heading" icon="waybill" title="其他任务" action-label="全部运单" @action="openWaybillList" />
            <view class="mobile-group">
              <view v-for="(item, index) in todoList" :key="item.id" class="home-task-row" :class="{ 'home-task-row--divided': index > 0 }">
                <TmsRouteCard :waybill="item" variant="compact" @open="openDetail(item.id)" />
              </view>
            </view>
          </view>

          <view class="mobile-group-section home-tasks">
            <MobileSectionHeading icon="clipboard" title="常用服务" />
            <view class="mobile-group">
              <MobileAction v-for="(service, index) in services" :key="service.url" class="mobile-row driver-service-option"
                :class="{ 'mobile-row--divided': index > 0 }" @click="openService(service.url)">
                <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
                <view v-if="index > 0" class="mobile-row__divider" aria-hidden="true" />
                <!-- #endif -->
                <view class="mobile-row__icon" aria-hidden="true"><MobileIcon :name="service.icon" :size="20" tone="accent" /></view>
                <view class="mobile-row__body"><text class="mobile-row__label">{{ service.label }}</text></view>
                <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" aria-hidden="true" />
              </MobileAction>
            </view>
          </view>
          <TmsVehicleSummary v-if="profile.vehicle" :vehicle="profile.vehicle" />
        </template>
      </view>

    <!-- #ifdef APP && VUE3-VAPOR -->
    </MobileWorkspace>
    </view>
    <!-- #endif -->
      <template #overlay>
      <TmsBottomNav v-if="!searchKeyboard" :active="tab" :in-place="inPlace" @navigate="selectTab" />
      <DriverRootMenu v-model="actionsOpen" :tab="tab" :native-hosted="inPlace" />
      </template>
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
.home-task-row--divided { border-top: 1px solid var(--mobile-workspace-line); }
/* #ifndef APP */
.home-tasks { gap: 0; }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.home-page__content { --mobile-group-section-gap: 12px; }
/* The group supplies the external gap. The card owns the space before its link. */
.home-task-empty { margin-bottom: 0; }
.home-tasks { --mobile-section-heading-gap: 0px; }
.home-tasks__heading { padding-right: 8px; }
/* #endif */
.task-card__button {
  flex: 2 1 154px;
  min-width: 0;
  /* #ifdef H5 */
  flex-basis: max(154px, 8rem);
  /* #endif */
}
</style>
