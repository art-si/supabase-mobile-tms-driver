import { captureBrowserGcj02, captureNativeGcj02 } from '@mobile-core/location'
import { distanceMeters } from '@mobile-core/coordinates'
import type { CargoOperationLocation } from '@/api/types'
// #ifdef H5
import { reverseAddress } from '@/api/map'
// #endif

export async function getCurrentGcj02Location(
  locationText?: string,
  preferredAddress?: (longitude: number, latitude: number) => Promise<string | undefined>
): Promise<CargoOperationLocation> {
  // #ifdef H5
  const position = await captureBrowserGcj02()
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
