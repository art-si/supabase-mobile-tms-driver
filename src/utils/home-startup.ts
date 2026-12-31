import { getDriverProfile } from '@/api/fleet/profile'
import type { Waybill } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { useWaybillStore } from '@/stores/waybill'

// Hand off one read to the first home screen only. Never persist it across sessions.
let pending: { session: object; task: Promise<Waybill | null | undefined> } | undefined

export async function prepareHome() {
  pending = undefined
  const auth = useAuthStore()
  const waybill = useWaybillStore()
  const task = waybill.loadHomeTask().catch(() => undefined)
  const summary = await auth.withFreshAccess(getDriverProfile)
  if (!auth.session) return
  useProfileStore().summary = summary
  pending = { session: auth.session, task }
}

export function takeHomeTask() {
  const first = pending
  pending = undefined
  if (!first || first.session !== useAuthStore().session) return
  return first.task
}
