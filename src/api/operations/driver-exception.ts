import { readWebDictionary } from '@mobile-core/web-dictionary'
import { UserFacingError } from '@mobile-core/user-facing-error'
import { ApiRequestError, getUserFacingErrorMessage, request, rpc } from '../supabase'

// Only values supported by the report RPC are eligible, even if a
// dictionary used by the dispatcher contains additional choices.
const exceptionTypes = ['delay', 'damage', 'lost', 'detained'] as const
const exceptionStages = ['pickup', 'transit', 'delivery'] as const
export type DriverExceptionType = typeof exceptionTypes[number]
export type DriverExceptionStage = typeof exceptionStages[number]

export async function reportOptions(token: string) {
  const read = (path: string) => request<unknown>(path, { token })
  async function options<T extends string>(code: string, allowed: readonly T[]) {
    const entries = await readWebDictionary(read, code)
    return entries.flatMap(entry => {
      const id = allowed.find(value => value === entry.id)
      return id ? [{ id, name: entry.name }] : []
    })
  }
  const [types, stages] = await Promise.all([
    options('tmsOrderExceptionType', exceptionTypes),
    options('tmsOrderExceptionStage', exceptionStages)
  ])
  return { types, stages }
}

export interface DriverException {
  id: string
  waybillNo: string
  exceptionType: DriverExceptionType
  stage: DriverExceptionStage
  occurredAt: string
  status: 'pending' | 'in_progress' | 'resolved' | 'closed'
  extraFreight: number | null
}

export interface DriverExceptionWorkspace {
  records: DriverException[]
  waybills: { id: string; waybillNo: string }[]
}

export async function getDriverExceptionWorkspace(token: string) {
  const result = await rpc<DriverExceptionWorkspace>(token, 'tms_get_driver_mobile_exception_workspace', {})
  if (!Array.isArray(result?.records) || !Array.isArray(result?.waybills)) {
    throw new UserFacingError('报备数据不完整，请刷新重试。')
  }
  return result
}

export function submitDriverException(token: string, input: {
  waybillId: string
  requestKey: string
  exceptionType: DriverExceptionType
  stage: DriverExceptionStage
  description: string
  occurredAt: string
  extraFreight: number | null
}) {
  return rpc<string>(token, 'tms_submit_driver_mobile_exception', {
    p_waybill_id: input.waybillId,
    p_request_key: input.requestKey,
    p_exception_type: input.exceptionType,
    p_stage: input.stage,
    p_description: input.description,
    p_occurred_at: input.occurredAt,
    p_extra_freight: input.extraFreight
  })
}

export function driverExceptionError(error: unknown, fallback: string) {
  if (error instanceof ApiRequestError && error.code === 'PGRST202') {
    return '异常报备服务尚未开通。当前有异常时，请先联系调度。'
  }
  return getUserFacingErrorMessage(error, fallback)
}
