<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import { brandAsset } from '@mobile-core/static-asset'
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileAuthMark from '@mobile-core/components/MobileAuthMark.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileLogin from '@mobile-core/components/MobileLogin.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileWorkspaceLogin from '@mobile-core/components/MobileWorkspaceLogin.vue'
import { workspaceAccount } from '@mobile-core/workspace-account'
import { driverWorkspaceReturn } from '@/utils/workspace-return'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { isWechatPhoneLoginEnabled, wechatPhoneLoginError } from '@mobile-core/wechat-phone-login'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { DriverProfileDenied } from '@/api/profile'
import { prepareHome, takeHomeTask } from '@/utils/home-startup'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
// #ifdef APP-HARMONY
import TmsDriverPrivacy from '@/components/business/TmsDriverPrivacy.vue'
const privacyVisible = ref(false)
// #endif

const brandBase = brandAsset('')

const { theme, themeName, screenClass } = usePageTheme()
const accountHelpVisible = ref(false)
const auth = useAuthStore()
const restoring = ref(false)
const fromWorkspace = workspaceAccount()
const useDriverLogin = ref(false)
const returnToWorkspace = driverWorkspaceReturn()

const brand = computed(() => ({
  name: 'TMS 司机端',
  badge: '',
  title: useDriverLogin.value ? '司机账号登录' : '账号登录',
  description: useDriverLogin.value ? '当前账号无法访问司机档案。请用车队已开通的司机账号登录。' : ''
}))

function openHome() {
  uni.reLaunch({
    url: '/pages/home/index',
    fail: () => {
      takeHomeTask()
      restoring.value = false
      showMobileNotice({ title: '暂时无法打开工作台，请重试', icon: 'none' })
    }
  })
}

function handleLocalError(cause: unknown) {
  if (cause instanceof DriverProfileDenied) useDriverLogin.value = true
}

onLoad(async () => {
  if (fromWorkspace) return
  auth.hydrate()
  if (!auth.isLoggedIn) return
  // Avoid mounting password fields and triggering autofill during session recovery.
  restoring.value = true
  try {
    if (!(await auth.ensureValidSession(false))) {
      restoring.value = false
      return
    }
    await prepareHome()
    if (auth.isLoggedIn) openHome()
    else restoring.value = false
  } catch (error) {
    restoring.value = false
    showMobileNotice({ title: getUserFacingErrorMessage(error, '暂时无法加载司机档案，请重试'), icon: 'none' })
  }
})

async function authenticate(account: string, password: string) {
  await auth.login(account, password)
}

async function authenticatePhone(code: string) {
  await auth.loginWithWechatPhone(code)
}

function explainError(error: unknown, channel?: 'phone') {
  if (channel === 'phone') return wechatPhoneLoginError(error)
  return getUserFacingErrorMessage(error, '登录失败，请检查账号与密码')
}
</script>

<template>
  <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'mobile-page', 'driver-page', 'mobile-workbench-auth', themeName, screenClass]" scroll-body-id="driver-login-body" protect-weixin-capsule>
    <view v-if="restoring" class="driver-restore">
      <MobileAuthMark :fallback="brandBase + 'driver-mark.png'" />
      <MobileLoadingStatus block label="正在恢复登录…" />
    </view>
    <MobileWorkspaceLogin v-else-if="fromWorkspace && !useDriverLogin" name="司机端" :mark="brandBase + 'driver-mark.png'"
      :enter="auth.enterFromWorkspace" @local-error="handleLocalError" @success="openHome" />
    <MobileLogin v-else
      :theme-name="themeName"
      :brand="brand"
      presentation="workbench"
      :backdrop-src="brandBase + 'driver-auth-art-' + theme.preset + '.svg'"
      account-label="司机账号"
      account-placeholder="手机号或邮箱"
      remember-key="tms-driver-account"
      forgot-password-text="忘记密码，请联系车队管理员重置。"
      :authenticate="authenticate"
      :authenticate-phone="isWechatPhoneLoginEnabled ? authenticatePhone : undefined"
      :explain-error="explainError"
      @success="openHome"
    >
      <template #logo>
        <MobileAuthMark :fallback="brandBase + 'driver-mark.png'" />
      </template>
      <template #login-options>
        <view class="driver-login-links">
          <MobileAction variant="link" @click="accountHelpVisible = true">
            <text class="driver-login-links__label">如何开通账号？</text>
          </MobileAction>
          <MobileAction v-if="returnToWorkspace" variant="link" @click="returnToWorkspace">
            <text class="driver-login-links__label">返回工作台</text>
          </MobileAction>
          <!-- #ifdef APP-HARMONY -->
          <MobileAction variant="link" @click="privacyVisible = true">
            <text class="driver-login-links__label">隐私政策</text>
          </MobileAction>
          <!-- #endif -->
        </view>
        <MobileConfirmDialog v-model="accountHelpVisible" title="开通司机账号"
          message="请联系车队管理员开通账号，再用登记的手机号或邮箱登录。"
          confirm-text="知道了" :show-cancel="false" :destructive="false" />
      </template>
    </MobileLogin>
    <!-- #ifdef APP-HARMONY -->
    <TmsDriverPrivacy v-model="privacyVisible" />
    <!-- #endif -->
  </MobileWorkspace>
</template>

<style scoped>
.driver-restore {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.driver-login-links {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  margin-top: var(--mobile-space-3);
}
.driver-login-links__label {
  font-size: var(--mobile-type-label);
  color: var(--mobile-auth-link, var(--mobile-workspace-accent));
}
</style>

<!-- #ifdef MP-WEIXIN -->
<style>
/* Keep account help beside the form. Give the phone action only the space left above the safe area. */
.login-page.login-page--workbench .login-page__phone-wrap {
  order: 1;
  margin-top: auto;
  padding-top: var(--mobile-space-6);
}
</style>
<!-- #endif -->
