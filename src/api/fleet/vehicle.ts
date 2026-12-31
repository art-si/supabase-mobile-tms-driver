import { UserFacingError } from '@mobile-core/user-facing-error'
import { keysToCamel, request, restPath, SUPABASE_URL } from '../supabase'
import type { Vehicle } from '../types'

const documentBucket = 'vms-vehicle-private'

// Profile entries can be legacy image URLs or private object keys. Sign only on demand.
export async function getVehicleDocumentUrl(token: string, file: string) {
  if (/^https?:\/\//i.test(file)) return file

  const parts = file.split('/')
  if (parts[0] === documentBucket) parts.shift()
  if (!parts.length || parts.some(part => !part || part === '.' || part === '..')) {
    throw new UserFacingError('无效的车辆证件路径')
  }
  const key = parts.map(part => encodeURIComponent(part)).join('/')
  const path = '/object/sign/' + documentBucket + '/' + key
  const result = await request<{ signedURL: string }>('/storage/v1' + path, {
    token, method: 'POST', body: { expiresIn: 300 }
  })
  if (!result.signedURL?.startsWith(path + '?')) throw new UserFacingError('未能获取车辆证件预览地址')
  return SUPABASE_URL.replace(/\/$/, '') + '/storage/v1' + result.signedURL
}

const VEHICLE_SELECT =
  'id,plate_no,carrier_id,primary_driver_id,vehicle_type,brand_model,operation_status,vehicle_photo_url,approved_load_mass,overall_length,fuel_type,audit_status,driving_license_front_url,driving_license_back_url,operation_license_url,license_plate_code'

export async function getVehicleById(token: string, id?: string) {
  if (!id) return null
  const rows = await request<unknown[]>(
    restPath('vehicle_archive', `?select=${VEHICLE_SELECT}&id=eq.${id}&limit=1`),
    { token }
  )
  return keysToCamel<Vehicle[]>(rows)[0] || null
}

export async function listVehicles(token: string, carrierId?: string) {
  const query = carrierId
    ? `?select=${VEHICLE_SELECT}&carrier_id=eq.${carrierId}&order=create_time.desc`
    : `?select=${VEHICLE_SELECT}&order=create_time.desc&limit=20`
  const rows = await request<unknown[]>(restPath('vehicle_archive', query), { token })
  return keysToCamel<Vehicle[]>(rows)
}
