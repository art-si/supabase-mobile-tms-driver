import { defineStore } from 'pinia'
import { useBusinessAuth } from '@mobile-core/business-auth'
import { bindDriverWechatPhone, driverPasswordLogin, driverWechatPhoneLogin, refreshToken, signOut, SUPABASE_URL } from '@/api/supabase'
import { getDriverProfile } from '@/api/profile'
import { useProfileStore } from './profile'
import { useDictionaryStore } from './dictionary'

export const useAuthStore = defineStore('auth', () => {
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
      useDictionaryStore().clear()
      useProfileStore().clear()
    }
  })

  async function bindWechatPhone(code: string) {
    if (!(await auth.ensureValidSession(false))) throw new Error('请先用账号密码重新登录，再绑定微信手机号')
    await bindDriverWechatPhone(code, auth.token.value)
  }

  return { ...auth, bindWechatPhone }
})
