<script setup lang="ts">
import { useSceneMotion } from '@mobile-core/native-motion'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { computed, onMounted, ref } from 'vue'
import { onPageShow } from '@dcloudio/uni-app'
// #ifdef H5
import { onHide, onShow } from '@dcloudio/uni-app'
// #endif
import TmsVehicleSummary from '@/components/business/vehicle/TmsVehicleSummary/index.vue'
import { useDriverProfile } from '@/composables/useDriverProfile'
import { runNativePull, usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import TmsBottomNav from '@/components/business/layout/TmsBottomNav/index.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileAccountOverview from '@mobile-core/components/MobileAccountOverview.vue'
import MobileWechatPhoneBinding from '@mobile-core/components/MobileWechatPhoneBinding.vue'
import { isWechatPhoneLoginEnabled } from '@mobile-core/wechat-phone-login'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileSignOutDialog from '@mobile-core/components/MobileSignOutDialog.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import DriverRootHeader from '@/components/business/layout/DriverRootHeader/index.vue'
import DriverRootMenu from '@/components/business/layout/DriverRootMenu/index.vue'
import type { MobileIconName } from '@mobile-core/icons'
import MobileMetricGrid from '@mobile-core/components/MobileMetricGrid.vue'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { maskIdCard, maskPhone } from '@/utils/format'
import { usePageTheme } from '@/composables/usePageTheme'
import { themePreset } from '@mobile-core/theme'
// #ifdef APP || H5
import TmsDriverPrivacy from '@/components/business/layout/TmsDriverPrivacy/index.vue'
const privacyVisible = ref(false)
// #endif

defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ embedded?: boolean }>()
const emit = defineEmits<{ rootMenu: [] }>()
const actionsOpen = ref(false)
function openMenu() {
  if (props.embedded) emit('rootMenu')
  else actionsOpen.value = true
}
const { theme, themeName, screenClass } = usePageTheme()
const selectedTheme = computed(() => themePreset(theme.preset))
const auth = useAuthStore()
const { profile, syncing, loadError, showSkeleton, load } = useDriverProfile('司机档案同步失败，请重试', props.embedded)

const driver = computed(() => profile.driver)
const user = computed(() => profile.user)
const carrier = computed(() => profile.carrier)
const helpVisible = ref(false)
const contactNoticeVisible = ref(false)
const logoutConfirmVisible = ref(false)

const metrics = computed(() => [
  { label: '运输次数', value: profile.summary?.completedCount ?? 0 },
  { label: '运输里程', value: profile.summary?.totalMileageKm ?? '—', unit: profile.summary?.totalMileageKm == null ? undefined : 'km' },
  { label: '服务评分', value: profile.summary?.rating ?? '—' }
])

const serviceGroups: readonly { title: string; icon: MobileIconName; services: readonly { label: string; icon: MobileIconName; open: () => void }[] }[] = [
  {
    title: '提送货预约', icon: 'calendar3',
    services: [
      { label: '提货预约', icon: 'box', open: () => openPage('/pages/appointment/index?kind=pickup') },
      { label: '送货预约', icon: 'flag', open: () => openPage('/pages/appointment/index?kind=delivery') },
    ],
  },
  {
    title: '运输服务', icon: 'vehicle',
    services: [
      { label: '异常报备', icon: 'warning', open: () => openPage('/pages/mine/Exception') },
      { label: '在途费用', icon: 'expense', open: () => openService('expense') },
      { label: '过磅记录', icon: 'clipboard', open: () => openService('weighbridge') },
      { label: '电子回单', icon: 'receipt', open: () => openService('receipt') },
    ],
  },
  {
    title: '司机服务', icon: 'user',
    services: [
      { label: '司机认证', icon: 'shield-check', open: () => openPage('/pages/mine/Certification') },
      { label: '联系车队', icon: 'phone', open: contactCarrier },
      { label: '使用说明', icon: 'help', open: () => { helpVisible.value = true } },
    ],
  },
]

const displayName = computed(
  () => driver.value?.driverName || user.value?.nickName || user.value?.userName || '司机师傅'
)

const dialogOpen = computed(() => helpVisible.value || logoutConfirmVisible.value || contactNoticeVisible.value)
const pulling = ref(false)
function pullProfile() {
  return runNativePull(pulling, () => {
    if (!syncing.value && !dialogOpen.value) return load()
  })
}
if (props.embedded) {
  onMounted(load)
  onPageShow(load)
} else {
  usePullDownRefresh(load, () => !syncing.value && !dialogOpen.value)
}

function openService(service: 'expense' | 'weighbridge' | 'receipt') {
  openPage(`/pages/waybill/index?service=${service}`)
}

// #ifdef H5
let returnScroll: number | undefined
let restoreFrame = 0
onShow(() => {
  if (returnScroll === undefined) return
  const position = returnScroll
  returnScroll = undefined
  // The H5 router resets the body after showing the previous page.
  restoreFrame = requestAnimationFrame(() => {
    restoreFrame = requestAnimationFrame(() => { document.body.scrollTop = position })
  })
})
onHide(() => cancelAnimationFrame(restoreFrame))
// #endif

function openPage(url: string) {
  // #ifdef H5
  returnScroll = document.body.scrollTop
  // #endif
  uni.navigateTo({
    url,
    // #ifdef H5
    fail() { returnScroll = undefined }
    // #endif
  })
}

function contactCarrier() {
  const phone = carrier.value?.contactPhone
  if (phone) {
    uni.makePhoneCall({ phoneNumber: phone })
  } else {
    contactNoticeVisible.value = true
  }
}

function openSettings() {
  openPage('/pages/settings/index')
}

async function confirmLogout() {
  profile.clear()
  await auth.logout()
}
const sceneMotion = useSceneMotion(() => 'mine')
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page mobile-page mobile-business-account', screenClass]"
      :scroll-body-id="embedded ? 'driver-account' : undefined" :refreshable="embedded"
      :refreshing="pulling" :refresh-disabled="dialogOpen" @refresh="pullProfile">
      <DriverRootHeader tab="mine" title="我的" @menu="openMenu" />

      <view :style="sceneMotion" class="mobile-tab-body driver-content driver-content--tabbed" role="main">
        <MobilePageSkeleton
          v-if="showSkeleton"
          label="正在同步司机档案…"
          :error="loadError"
          @retry="load"
        />
        <view v-else class="mine-page__content">
          <MobileAccountOverview
            :name="displayName" :detail="carrier?.companyName || '暂未绑定承运商'" :avatar-url="user?.avatar" initials
            :error="loadError" appearance-label="外观设置" :theme-name="selectedTheme.name" :theme-color="selectedTheme.color"
            can-sign-out @retry="load" @appearance="openSettings" @sign-out="logoutConfirmVisible = true"
          >
            <template #services>
              <view class="mine-services">
                <TmsVehicleSummary :vehicle="profile.vehicle" documents />
                <view v-for="group in serviceGroups" :key="group.title" class="mobile-group-section mobile-stack-item mine-service-group">
                  <MobileSectionHeading :title="group.title" :icon="group.icon" />
                  <view class="mobile-group">
                    <MobileAction v-for="(service, index) in group.services" :key="service.label"
                      class="mobile-row mobile-business-account__row"
                      :aria-label="service.label" @click="service.open">
                      <!-- #ifdef APP && VUE3-VAPOR -->
                      <view v-if="index > 0" class="mobile-row__divider" aria-hidden="true" />
                      <!-- #endif -->
                      <view class="mobile-row__icon" aria-hidden="true">
                        <MobileIcon :name="service.icon" size="20px" tone="accent" />
                      </view>
                      <view class="mobile-row__body"><text class="mobile-row__label">{{ service.label }}</text></view>
                      <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" aria-hidden="true" />
                    </MobileAction>
                  </view>
                </view>

                <view class="mobile-group-section mobile-stack-item">
                  <MobileSectionHeading title="履约表现" icon="speedometer2" />
                  <MobileMetricGrid :items="metrics" />
                </view>

                <view class="mobile-group-section mobile-stack-item">
                  <MobileSectionHeading title="账户信息" icon="person-card" />
                  <view class="mobile-group">
                    <view class="mobile-row mobile-row--static">
                      <view class="mobile-row__body"><text class="mobile-row__label">手机号</text></view>
                      <text class="mobile-row__trailing mobile-row__detail mobile-row__value">{{ maskPhone(driver?.phone || user?.userPhone) }}</text>
                    </view>
                    <view class="mobile-row mobile-row--static mobile-row--divided">
                      <view class="mobile-row__body"><text class="mobile-row__label">身份证号</text></view>
                      <text class="mobile-row__trailing mobile-row__detail mobile-row__value mine-document-number">{{ maskIdCard(driver?.idCardNo) }}</text>
                    </view>
                    <view class="mobile-row mobile-row--static mobile-row--divided">
                      <view class="mobile-row__body"><text class="mobile-row__label">准驾车型</text></view>
                      <text class="mobile-row__trailing mobile-row__detail mobile-row__value">{{ driver?.licenseType || '--' }}</text>
                    </view>
                  </view>
                </view>
              </view>
            </template>
            <template #settings>
              <MobileWechatPhoneBinding v-if="isWechatPhoneLoginEnabled && auth.isLoggedIn" :key="auth.user?.id" :bind-phone="auth.bindWechatPhone" />
              <!-- #ifdef APP || H5 -->
              <MobileAction class="mobile-row mobile-business-account__row" @click="privacyVisible = true">
                <!-- #ifdef APP && VUE3-VAPOR -->
                <view class="mobile-row__divider" aria-hidden="true" />
                <!-- #endif -->
                <view class="mobile-row__icon" aria-hidden="true"><MobileIcon name="document" size="17px" tone="accent" /></view>
                <view class="mobile-row__body"><text class="mobile-row__label">隐私政策</text></view>
                <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" aria-hidden="true" />
              </MobileAction>
              <!-- #endif -->
            </template>
          </MobileAccountOverview>
        </view>
      </view>

      <template #overlay>
        <TmsBottomNav v-if="!embedded" active="mine" />
        <DriverRootMenu v-if="!embedded" v-model="actionsOpen" tab="mine" native-hosted />
        <!-- #ifdef APP || H5 -->
        <TmsDriverPrivacy v-model="privacyVisible" />
        <!-- #endif -->

        <MobileBottomSheet v-model="helpVisible" resizable content-insets title="使用说明" close-label="关闭使用说明" :z-index="60" material="glass">
          <view class="mine-help__panel">
            <view class="mine-help__steps">
              <view class="mine-help__step"><text class="mine-help__number">1</text><text class="mine-help__copy">在运单列表核对站点与货物信息，接受任务。</text></view>
              <view class="mine-help__step"><text class="mine-help__number">2</text><text class="mine-help__copy">到达装货地打卡，填写重量并上传照片与磅单。</text></view>
              <view class="mine-help__step"><text class="mine-help__number">3</text><text class="mine-help__copy">录入发车信息。到达后完成卸货、签收和回单上传。</text></view>
              <view class="mine-help__step"><text class="mine-help__number">4</text><text class="mine-help__copy">录入收车里程与车辆照片。垫付费用可在运单内上报。</text></view>
            </view>
          </view>
          <template #footer>
            <MobileAction class="tms-primary-action mine-modal-action mine-help__done" @click="helpVisible = false">
              <text class="mobile-action__label">我知道了</text>
            </MobileAction>
          </template>
        </MobileBottomSheet>

        <MobileConfirmDialog
          v-model="contactNoticeVisible"
          title="联系车队"
          message="当前承运商尚未配置联系电话，请联系车队管理员。"
          confirm-text="我知道了"
          :show-cancel="false"
          :destructive="false"
        />

        <MobileSignOutDialog v-model="logoutConfirmVisible" :sign-out="confirmLogout" />
      </template>
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.mine-services {
  @include native-layout.grid-flow;
  min-width: 0;
  margin-top: var(--mobile-business-account-stack, 16px);
  @include native-layout.gap(var(--mobile-business-account-stack));
}

.mine-help__panel {
  @include native-layout.sheet-content-insets(16px, 20px);
}

.mine-help__steps {
  @include native-layout.grid-flow;
  @include native-layout.gap(18px);
  margin: 0;
  color: var(--mobile-workspace-muted);
  font-size: var(--mobile-type-body, 16px);
  line-height: 1.5;
}

.mine-help__step {
  @include native-layout.grid-flow(row);
  grid-template-columns: 24px minmax(0, 1fr);
  @include native-layout.gap(8px);
}

.mine-help__number {
  width: 24px;
  height: 24px;
  text-align: center;
  line-height: 24px;
  border-radius: 12px;
  background-color: var(--mobile-workspace-accent-surface);
  color: var(--mobile-workspace-accent);
  font-weight: 700;
}

.mine-modal-action.mobile-action {
  @include native-layout.grid-flow;
  width: 100%;
  place-items: center;
}

/* #ifdef APP && VUE3-VAPOR */
.mobile-row__value.mine-document-number { flex-basis: 56%; }
.mine-help__number { margin-right: 8px; font-size: var(--mobile-type-body, 16px); }
.mine-help__copy {
  flex: 1;
  color: var(--mobile-workspace-muted, #566174);
  font-size: var(--mobile-type-body, 16px);
  line-height: 1.5;
}
.mine-help__step { margin-bottom: 18px; }
.mine-modal-action.mobile-action { align-items: center; justify-content: center; }
/* #endif */
</style>
