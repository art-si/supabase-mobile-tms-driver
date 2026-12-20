<script setup lang="ts">
import { useSceneMotion } from '@mobile-core/native-motion'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { computed, onMounted, ref } from 'vue'
import { onPageShow } from '@dcloudio/uni-app'
import TmsVehicleSummary from '@/components/business/TmsVehicleSummary.vue'
import { useDriverProfile } from '@/composables/useDriverProfile'
import { usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import TmsBottomNav from '@/components/business/TmsBottomNav.vue'
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileAccountOverview from '@mobile-core/components/MobileAccountOverview.vue'
import MobileWechatPhoneBinding from '@mobile-core/components/MobileWechatPhoneBinding.vue'
import { isWechatPhoneLoginEnabled } from '@mobile-core/wechat-phone-login'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileSignOutDialog from '@mobile-core/components/MobileSignOutDialog.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import type { MobileIconName } from '@mobile-core/icons'
import MobileMetricGrid from '@mobile-core/components/MobileMetricGrid.vue'
import TmsPageSkeleton from '@mobile-core/components/TmsPageSkeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { maskIdCard, maskPhone } from '@/utils/format'
import { usePageTheme } from '@/composables/usePageTheme'
import { THEME_PRESETS } from '@mobile-core/theme'
// #ifdef APP-HARMONY
import TmsDriverPrivacy from '@/components/business/TmsDriverPrivacy.vue'
const privacyVisible = ref(false)
// #endif

defineOptions({ options: { styleIsolation: 'apply-shared' } })
const props = defineProps<{ embedded?: boolean }>()
const { theme, themeName, screenClass } = usePageTheme()
const selectedTheme = computed(() => THEME_PRESETS.find(item => item.id === theme.preset) ?? THEME_PRESETS[0])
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

const serviceGroups: readonly { title: string; shortcuts?: boolean; services: readonly { label: string; icon: MobileIconName; open: () => void }[] }[] = [
  {
    title: '常用服务', shortcuts: true,
    services: [
      { label: '提货预约', icon: 'schedule', open: () => openPage('/pages/appointment/index?kind=pickup') },
      { label: '送货预约', icon: 'location', open: () => openPage('/pages/appointment/index?kind=delivery') },
      { label: '异常报备', icon: 'warning', open: () => openPage('/pages/mine/exception') },
      { label: '在途费用', icon: 'expense', open: () => openService('expense') },
      { label: '过磅记录', icon: 'document', open: () => openService('weighbridge') },
      { label: '电子回单', icon: 'receipt', open: openCompletedWaybills },
    ],
  },
  {
    title: '司机服务',
    services: [
      { label: '司机认证', icon: 'user', open: () => openPage('/pages/mine/certification') },
      { label: '联系车队', icon: 'phone', open: contactCarrier },
      { label: '使用说明', icon: 'help', open: () => { helpVisible.value = true } },
    ],
  },
]

const displayName = computed(
  () => driver.value?.driverName || user.value?.nickName || user.value?.userName || '司机师傅'
)

const dialogOpen = computed(() => helpVisible.value || logoutConfirmVisible.value || contactNoticeVisible.value)
if (props.embedded) {
  onMounted(load)
  onPageShow(load)
} else {
  usePullDownRefresh(load, () => !syncing.value && !dialogOpen.value)
}

function openService(service: 'expense' | 'weighbridge') {
  openPage(`/pages/waybill/index?service=${service}`)
}

function openPage(url: string) { uni.navigateTo({ url }) }

function openCompletedWaybills() {
  uni.reLaunch({ url: '/pages/waybill/index?group=completed' })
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
  uni.navigateTo({ url: '/pages/settings/index' })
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
      :refreshing="syncing && !showSkeleton" :refresh-disabled="dialogOpen" @refresh="load">
      <MobileTopBar title="我的" capsule="always" />

      <view :style="sceneMotion" class="mobile-tab-body driver-content driver-content--tabbed" role="main">
        <TmsPageSkeleton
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
                <view v-for="group in serviceGroups" :key="group.title" class="mobile-group-section">
                  <MobileSectionHeading :title="group.title" />
                  <view class="mobile-group" :class="{ 'mine-shortcuts': group.shortcuts }">
                    <MobileAction v-for="(service, index) in group.services" :key="service.label"
                      :class="group.shortcuts ? 'mine-shortcut' : ['mobile-row mobile-business-account__row', { 'mobile-row--divided': index > 0 }]"
                      :aria-label="service.label" @click="service.open">
                      <view :class="group.shortcuts ? 'mobile-icon-box mobile-shortcut-icon mine-shortcut__icon' : 'mobile-row__icon'" aria-hidden="true">
                        <MobileIcon :name="service.icon" :size="group.shortcuts ? '23px' : '20px'" tone="accent" />
                      </view>
                      <text v-if="group.shortcuts" class="mine-shortcut__name">{{ service.label }}</text>
                      <template v-else>
                        <view class="mobile-row__body"><text class="mobile-row__label">{{ service.label }}</text></view>
                        <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" aria-hidden="true" />
                      </template>
                    </MobileAction>
                  </view>
                </view>

                <view class="mobile-group-section">
                  <MobileSectionHeading title="履约表现" />
                  <MobileMetricGrid :items="metrics" />
                </view>

                <view class="mobile-group-section">
                  <MobileSectionHeading title="账户信息" />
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
              <!-- #ifdef APP-HARMONY -->
              <MobileAction class="mobile-row" @click="privacyVisible = true">
                <view class="mobile-row__icon" aria-hidden="true"><MobileIcon name="document" size="17px" /></view>
                <view class="mobile-row__body"><text class="mobile-row__label">隐私政策</text></view>
                <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" aria-hidden="true" />
              </MobileAction>
              <!-- #endif -->
            </template>
          </MobileAccountOverview>
        </view>
      </view>

      <template #overlay>
        <TmsBottomNav v-if="!embedded" active="mine" />
        <!-- #ifdef APP-HARMONY -->
        <TmsDriverPrivacy v-model="privacyVisible" />
        <!-- #endif -->

        <MobileBottomSheet v-model="helpVisible" resizable title="使用说明" close-label="关闭使用说明" :z-index="60" material="glass">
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

.mine-shortcuts {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 6px;
}
.mine-shortcut.mobile-action {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1 0 33.333%;
  box-sizing: border-box;
  min-width: 0;
  min-height: 76px;
  color: var(--mobile-workspace-accent);
  padding: 8px 4px;
  border-radius: var(--mobile-control-radius);
  /* #ifndef APP */
  min-width: min(100%, 5em);
  font-size: var(--mobile-type-name);
  /* #endif */
  /* #ifdef H5 */
  @supports (width: 1ic) { min-width: min(100%, 5ic); }
  /* #endif */
}
.mine-shortcut__icon {
  width: 38px;
  height: 38px;
  border-radius: 14px;
  background-color: var(--mobile-workspace-accent-surface);
}
.mine-shortcut__name {
  margin-top: 6px;
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-name);
  font-weight: 500;
  line-height: 1.4;
  text-align: center;
}
.mine-shortcut.mobile-action:active { background: var(--mobile-workspace-accent-surface); }
/* #ifdef H5 */
.mine-shortcut.mobile-action:focus-visible { outline-offset: -3px; }
/* #endif */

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
.mine-help__copy { flex: 1; }
.mine-help__step { margin-bottom: 12px; }
.mine-modal-action.mobile-action { align-items: center; justify-content: center; }
/* #endif */
</style>
