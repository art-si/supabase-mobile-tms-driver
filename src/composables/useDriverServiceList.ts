import { useCursorList } from '@mobile-core/cursor-list'
import { watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import type { WaybillCursor } from '@/api/operations/waybill'
import { ApiRequestError, getUserFacingErrorMessage } from '@/api/supabase'

export function useDriverServiceList<Row extends { id: string }>(
  read: (token: string, cursor: WaybillCursor | null) => Promise<{ records: Row[]; nextCursor: WaybillCursor | null }>,
  available: () => boolean,
  preserveOnRefreshError = false,
) {
  const auth = useAuthStore()
  const list = useCursorList<Row, WaybillCursor>({
    canRead: () => available() && auth.isLoggedIn,
    preserveOnRefreshError,
    read: async cursor => {
      const page = await auth.withFreshAccess(token => read(token, cursor))
      return { items: page.records, next: page.nextCursor }
    },
    key: row => row.id,
    retryable: cause => !(cause instanceof ApiRequestError && [401,403].includes(cause.status || 0)),
    explain: cause => getUserFacingErrorMessage(cause, '暂时无法读取记录，请重试。'),
  })
  watch(() => auth.sessionRevision, list.clear, { flush: 'sync' })
  return list
}
