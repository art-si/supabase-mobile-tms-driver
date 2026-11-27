import type { CargoOperationLocation } from '@/api/types'
import { getCurrentGcj02Location } from './location'

/** Capture the position first; a missing address must never discard its coordinates. */
export async function getExpenseLocation(): Promise<CargoOperationLocation> {
  let location = await getCurrentGcj02Location()

  // #ifdef H5
  const place = await reversePlaceName(location.longitude, location.latitude)
  location = { ...location, locationText: place || location.locationText }
  // #endif

  // WeChat's getLocation returns coordinates but normally no address. Its native
  // picker can provide a POI without shipping a map service secret in the client.
  // #ifdef MP-WEIXIN
  if (!location.locationText) {
    const selected = await chooseExpensePlace(location)
    location = selected ?? location
  }
  // #endif

  return location
}

// #ifdef MP-WEIXIN
function chooseExpensePlace(location: CargoOperationLocation): Promise<CargoOperationLocation | undefined> {
  return new Promise((resolve) => {
    uni.chooseLocation({
      latitude: location.latitude,
      longitude: location.longitude,
      success: ({ latitude, longitude, name, address }) => {
        const place = name?.trim()
        const detail = address?.trim()
        const locationText = place && detail && !detail.includes(place)
          ? `${place} · ${detail}` : place || detail
        // The user may select a point other than the original GPS fix.
        resolve({ latitude, longitude, locationText })
      },
      // Cancel or a failed picker leaves the GPS fix available for manual naming.
      fail: () => resolve(undefined)
    })
  })
}
// #endif

// #ifdef H5
interface AmapGeocoder {
  getAddress(point: [number, number], callback: (status: string, result: unknown) => void): void
}

interface AmapApi {
  Geocoder?: new (options: { extensions: string; radius: number }) => AmapGeocoder
  plugin?: (plugins: string[], callback: () => void) => void
}

let amapLoader: Promise<AmapApi> | undefined

async function reversePlaceName(longitude: number, latitude: number): Promise<string | undefined> {
  if (!import.meta.env.VITE_AMAP_KEY && !window.AMap) return undefined
  try {
    const amap = await loadGeocoder()
    if (!amap.Geocoder) return undefined
    const geocoder = new amap.Geocoder({ extensions: 'all', radius: 100 })
    return await new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(undefined), 5000)
      geocoder.getAddress([longitude, latitude], (status, result) => {
        clearTimeout(timeout)
        const value = result && typeof result === 'object' ? result as { regeocode?: unknown } : undefined
        resolve(status === 'complete' ? formatPlace(value?.regeocode) : undefined)
      })
    })
  } catch {
    return undefined
  }
}

function formatPlace(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined
  const value = result as { formattedAddress?: unknown; pois?: unknown }
  const address = typeof value.formattedAddress === 'string' ? value.formattedAddress.trim() : ''
  const pois = Array.isArray(value.pois) ? value.pois : []
  let nearestName = ''
  let nearestDistance = Infinity
  for (const item of pois) {
    if (!item || typeof item !== 'object') continue
    const poi = item as { name?: unknown; distance?: unknown }
    const name = typeof poi.name === 'string' ? poi.name.trim() : ''
    const distance = typeof poi.distance === 'number' || (typeof poi.distance === 'string' && poi.distance.trim())
      ? Number(poi.distance) : NaN
    if (name && Number.isFinite(distance) && distance >= 0 && distance <= 100 && distance < nearestDistance) {
      nearestName = name
      nearestDistance = distance
    }
  }
  if (!nearestName) return address || undefined
  if (!address || address.includes(nearestName)) return address || `${nearestName}附近`
  return `${nearestName}附近 · ${address}`
}

function loadGeocoder(): Promise<AmapApi> {
  if (amapLoader) return amapLoader
  const key = import.meta.env.VITE_AMAP_KEY
  const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_JS_CODE
  const serviceHost = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim()
  if (!window._AMapSecurityConfig && (serviceHost || securityJsCode)) {
    window._AMapSecurityConfig = serviceHost ? { serviceHost } : { securityJsCode }
  }

  amapLoader = new Promise<AmapApi>((resolve, reject) => {
    let settled = false
    let ownedScript: HTMLScriptElement | undefined
    const finish = (amap?: AmapApi) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      if (!amap?.Geocoder) ownedScript?.remove()
      amap?.Geocoder ? resolve(amap) : reject(new Error('地址解析服务不可用'))
    }
    const ensurePlugin = () => {
      const amap = window.AMap as AmapApi | undefined
      if (!amap) return finish()
      if (amap.Geocoder) return finish(amap)
      if (!amap.plugin) return finish()
      amap.plugin(['AMap.Geocoder'], () => finish(amap))
    }
    const timeout = setTimeout(() => finish(), 8000)
    if (window.AMap) return ensurePlugin()
    if (!key) return finish()
    const existing = document.querySelector<HTMLScriptElement>('script[src^="https://webapi.amap.com/maps?"]')
    const script = existing || document.createElement('script')
    script.addEventListener('load', ensurePlugin, { once: true })
    script.addEventListener('error', () => finish(), { once: true })
    if (!existing) {
      ownedScript = script
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.Geocoder`
      script.async = true
      document.head.appendChild(script)
    }
  }).catch((error: unknown) => {
    amapLoader = undefined
    throw error
  })
  return amapLoader
}
// #endif
