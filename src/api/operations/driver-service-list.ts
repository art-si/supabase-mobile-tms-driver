import type { WaybillCursor } from './waybill'
import type { EligibleAppointmentWaybill } from './appointment'
import type { DriverException } from './driver-exception'
import { rpc } from '../supabase'

export type ServiceKind = 'pickup' | 'delivery' | 'exception'
type Result<T> = { records: T[]; nextCursor: WaybillCursor | null }

export function serviceChoices(token: string, kind: ServiceKind, keyword = '', cursor: WaybillCursor | null = null, id?: string, limit = 20) {
  return rpc<Result<EligibleAppointmentWaybill>>(token, 'tms_list_driver_mobile_service_page', {
    p_kind: kind, p_keyword: keyword, p_before_time: cursor?.time ?? null, p_before_id: cursor?.id ?? null,
    p_waybill_id: id || null, p_limit: limit
  })
}
export function exceptionRecords(token: string, cursor: WaybillCursor | null) {
  return rpc<Result<DriverException>>(token, 'tms_list_driver_mobile_service_page', {
    p_kind: 'exception_history', p_before_time: cursor?.time ?? null, p_before_id: cursor?.id ?? null
  })
}
