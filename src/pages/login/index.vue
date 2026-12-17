<script setup lang="ts">
import { brandAsset } from '@mobile-core/static-asset'
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileAuthMark from '@mobile-core/components/MobileAuthMark.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import MobileLogin from '@mobile-core/components/MobileLogin.vue'
import MobileWorkspaceLogin from '@mobile-core/components/MobileWorkspaceLogin.vue'
import { workspaceAccount } from '@mobile-core/workspace-account'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { isWechatPhoneLoginEnabled, wechatPhoneLoginError } from '@mobile-core/wechat-phone-login'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
// #ifdef APP-HARMONY
import { openDriverPrivacyPolicy } from '@/utils/driver-privacy'
// #endif

const brandBase = brandAsset('')

const { theme, themeName, screenClass } = usePageTheme()
const accountHelpVisible = ref(false)
const auth = useAuthStore()
const fromWorkspace = workspaceAccount()
const profile = useProfileStore()

const brand = {
  name: 'TMS 司机端',
  badge: '',
  title: '账号登录',
  description: ''
}

function openHome() {
  uni.reLaunch({ url: '/pages/home/index' })
}

onLoad(async () => {
  if (fromWorkspace) return
  auth.hydrate()
  if (!auth.isLoggedIn) return
  try {
    if (!(await auth.ensureValidSession(false))) return
    await profile.load(true)
    openHome()
  } catch {
    auth.clearSession()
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
  <MobileWorkspace :container-class="['mobile-page', 'driver-page', 'mobile-workbench-auth', themeName, screenClass]" scroll-body-id="driver-login-body" protect-weixin-capsule>
    <MobileWorkspaceLogin v-if="fromWorkspace" name="司机端" :mark="brandBase + 'driver-mark.png'" :enter="auth.enterFromWorkspace" @success="openHome" />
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
          <!-- #ifdef APP-HARMONY -->
          <MobileAction variant="link" @click="openDriverPrivacyPolicy">
            <text class="driver-login-links__label">隐私政策</text>
          </MobileAction>
          <!-- #endif -->
        </view>
        <MobileConfirmDialog v-model="accountHelpVisible" title="开通司机账号"
          message="请联系车队管理员开通账号，再用登记的手机号或邮箱登录。"
          confirm-text="知道了" :show-cancel="false" :destructive="false" />
      </template>
    </MobileLogin>
  </MobileWorkspace>
</template>

<style scoped>
.driver-login-links {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  margin-top: var(--mobile-space-3);
}
.driver-login-links__label { font-size: var(--mobile-type-label); color: var(--mobile-workspace-accent); }
</style>
