import { UserFacingError } from '@mobile-core/user-facing-error'
import { locationFailure } from '@mobile-core/location-error'
import { captureBrowserGcj02, captureCapacitorGcj02, captureNativeGcj02, type LocationCoordinates } from '@mobile-core/location'
import { distanceMeters } from '@mobile-core/coordinates'
import type { CargoOperationLocation } from '@/api/types'
import { isAndroidApp } from '@mobile-core/platform'
// #ifdef H5
import { reverseAddress } from '@/api/map'
// #endif

export async function getCurrentGcj02Location(
  locationText?: string,
  preferredAddress?: (longitude: number, latitude: number) => Promise<string | undefined>
): Promise<CargoOperationLocation> {
  // #ifdef H5
  const position = await (isAndroidApp() ? getAndroidGcj02Location() : captureBrowserGcj02())
  const { longitude, latitude } = position
  const label = locationText?.trim() || await preferredAddress?.(longitude, latitude)
  return { ...position, locationText: label || formatLocationAddress(await reverseAddress(longitude, latitude)) }
  // #endif

  // #ifndef H5
  let requirePrecise = false
  // #ifdef APP && VUE3-VAPOR
  requirePrecise = true
  // #endif
  const { address, ...coordinates } = await captureNativeGcj02({ requirePrecise })
  return { ...coordinates, locationText: locationText?.trim() || formatLocationAddress(address) }
  // #endif
}

// #ifdef H5
async function getAndroidGcj02Location(): Promise<LocationCoordinates> {
  try {
    const { Geolocation } = await import('@capacitor/geolocation')
    // Approximate Android location can be several kilometers from the check-in point.
    return await captureCapacitorGcj02(Geolocation, {
      requirePrecise: true, timeout: 15000, maximumAge: 5000
    })
  } catch (error) {
    const reason = locationFailure(error)
    if (reason === 'denied') {
      throw new UserFacingError('请在 Android 系统设置中允许应用访问精确位置后重试')
    }
    if (reason === 'timeout') throw new UserFacingError('定位超时，请移至开阔区域后重试')
    throw new UserFacingError('暂时无法获取位置，请开启手机定位服务后重试')
  }
}

// #endif

function formatLocationAddress(address: unknown) {
  if (typeof address === 'string') return address.trim() || undefined
  if (!address || typeof address !== 'object') return undefined
  const value = address as Record<string, unknown>
  const formatted = [value.formattedAddress, value.formatted_address, value.address]
    .find((item): item is string => typeof item === 'string' && Boolean(item.trim()))
  if (formatted) return formatted.trim()
  const parts = [
    value.province,
    value.city,
    value.district,
    value.street,
    value.streetNum,
    value.poiName
  ].filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
  return parts.join('') || undefined
}

export function calculateDistanceMeters(
  location: Pick<CargoOperationLocation, 'longitude' | 'latitude'>,
  centerLongitude?: number | null,
  centerLatitude?: number | null
): number | null {
  if (centerLongitude == null || centerLatitude == null) return null

  return distanceMeters(
    [location.longitude, location.latitude],
    [centerLongitude, centerLatitude]
  ) ?? null
}
