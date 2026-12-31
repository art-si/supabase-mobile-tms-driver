import { UserFacingError } from '@mobile-core/user-facing-error'
import { ApiRequestError, rpc } from '../supabase'
import type { ProfileSummary } from '../types'

export class DriverProfileDenied extends Error {
  constructor(readonly cause: ApiRequestError) {
    super('当前账号无法访问司机档案')
  }
}

export async function getDriverProfile(token: string) {
  try {
    const profile = await rpc<ProfileSummary>(token, 'tms_get_driver_mobile_profile', {})
    if (typeof profile?.driver?.id !== 'string' || !profile.driver.id.trim()) {
      throw new UserFacingError('司机档案响应不完整，请重试')
    }
    return profile
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 403 && error.code === 'DRIVER_NOT_BOUND') {
      throw new DriverProfileDenied(error)
    }
    throw error
  }
}

export interface DriverCertification {
  required: boolean
  certified: boolean
  reason: string | null
  reviewedAt: string | null
  identityStatus: string
  licenseStatus: string
  qualificationStatus: string
}

export function getDriverCertification(token: string) {
  return rpc<DriverCertification>(token, 'tms_get_driver_mobile_certification', {})
}
