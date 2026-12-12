<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import MobileLogin from '@mobile-core/components/MobileLogin.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { isWechatPhoneLoginEnabled, wechatPhoneLoginError } from '@mobile-core/wechat-phone-login'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

// The H5 bundler resolves assets against the deployment base; native reads its packaged static directory.
let atlas = '/static/login-atlas.png'
let driverMark = '/static/brand/driver-mark.png'
// #ifdef H5
atlas = new URL('../../static/login-atlas.png', import.meta.url).href
driverMark = new URL('../../static/brand/driver-mark.png', import.meta.url).href
// #endif

const { themeName } = usePageTheme()
const auth = useAuthStore()
const profile = useProfileStore()

const brand = {
  name: 'TMS',
  badge: '司机端',
  title: '司机登录',
  description: ''
}

function openHome() {
  uni.reLaunch({ url: '/pages/home/index' })
}

onLoad(async () => {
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
  <MobileWorkspace container-class="driver-page mobile-workbench-auth" scroll-body-id="driver-login-body" protect-weixin-capsule>
    <MobileLogin
      :theme-name="themeName"
      :brand="brand"
      presentation="workbench"
      :backdrop-src="atlas"
      account-label="司机账号"
      account-placeholder="手机号或邮箱"
      remember-key="tms-driver-account"
      help-text="账号开通请联系车队管理员"
      forgot-password-text="忘记密码，请联系车队管理员重置。"
      :authenticate="authenticate"
      :authenticate-phone="isWechatPhoneLoginEnabled ? authenticatePhone : undefined"
      :explain-error="explainError"
      @success="openHome"
    >
      <template #logo>
        <image class="driver-login-mark" :src="driverMark" mode="aspectFit" aria-hidden="true" alt="" />
      </template>
    </MobileLogin>
  </MobileWorkspace>
</template>

<style scoped>
.driver-login-mark { width: var(--mobile-icon-tile-size, 38px); height: var(--mobile-icon-tile-size, 38px); border-radius: var(--mobile-space-2, 8px); flex-shrink: 0; }
</style>
