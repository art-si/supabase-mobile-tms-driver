import { ApiRequestError, createSupabaseRest } from '@mobile-core/supabase-rest'
export { ApiRequestError, getUserFacingErrorMessage } from '@mobile-core/supabase-rest'
export { toCamelKey, toSnakeKey, keysToCamel, keysToSnake, buildQuery, restPath } from '@mobile-core/supabase-rest'
import type { Session } from './types'

export const SUPABASE_URL =
  // #ifdef MP-WEIXIN
  import.meta.env.VITE_SUPABASE_MP_URL ||
  // #endif
  import.meta.env.VITE_SUPABASE_URL
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY

const client = createSupabaseRest<Session>(SUPABASE_URL, SUPABASE_KEY)
export const { request, rpc, refreshToken, signOut, getStoragePublicUrl, removeStorageObjects } = client

// Only an explicit permission, validation or transaction rejection proves an
// uploaded attachment was not linked. A lost response can follow a commit.
export function isRejectedAttachmentWrite(error: unknown) {
  if (!(error instanceof ApiRequestError) || !error.code) return false
  if (error.status === 401 || error.status === 403) {
    return ['42501', 'PGRST301', 'PGRST302', 'PGRST303'].includes(error.code)
  }
  return error.status === 400 && ['P0001', '22P02', '23502', '23514'].includes(error.code)
}

export async function driverPasswordLogin(account: string, password: string) {
  return request<Session>('/functions/v1/driver-auth', {
    method: 'POST',
    body: { type: 'password', account, password },
    headers: { Authorization: `Bearer ${SUPABASE_KEY}` }
  })
}

export async function driverWechatPhoneLogin(phoneCode: string) {
  return request<Session>('/functions/v1/mobile-wechat-auth', {
    method: 'POST',
    body: { app: 'driver', phoneCode },
    headers: { Authorization: `Bearer ${SUPABASE_KEY}` }
  })
}

export async function bindDriverWechatPhone(phoneCode: string, token: string) {
  const result = await request<{ bound?: boolean }>('/functions/v1/mobile-wechat-auth', {
    method: 'POST', token, body: { app: 'driver', action: 'bind', phoneCode }
  })
  if (result.bound !== true) throw new ApiRequestError({ code: 'WECHAT_PHONE_UNAVAILABLE' }, '绑定未完成，请重新授权')
}

export const uploadFileToStorage = client.overwriteStorageFile
