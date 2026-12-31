import { UserFacingError } from '@mobile-core/user-facing-error'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useBusinessAuth } from '@mobile-core/business-auth'
import { bindDriverWechatPhone, driverPasswordLogin, driverWechatPhoneLogin, refreshToken, signOut, SUPABASE_URL } from '@/api/supabase'
import { getDriverProfile } from '@/api/fleet/profile'
import { useProfileStore } from './profile'
import { useDictionaryStore } from './dictionary'

export const useAuthStore = defineStore('auth', () => {
  const sessionRevision = ref(0)
  const auth = useBusinessAuth({
    app: 'tms-driver',
    api: SUPABASE_URL,
    storageKey: 'tms-driver-session',
    password: driverPasswordLogin,
    phone: driverWechatPhoneLogin,
    refresh: refreshToken,
    revoke: signOut,
    async verify(token) {
      const summary = await getDriverProfile(token)
      return () => useProfileStore().$patch({ summary })
    },
    clear() {
      sessionRevision.value++
      useDictionaryStore().clear()
      useProfileStore().clear()
    }
  })

  async function bindWechatPhone(code: string) {
    if (!(await auth.ensureValidSession(false))) throw new UserFacingError('请先用账号密码重新登录，再绑定微信手机号')
    await bindDriverWechatPhone(code, auth.token.value)
  }

  return { ...auth, sessionRevision, bindWechatPhone }
})
