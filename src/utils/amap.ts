import { createAmapSdkLoader } from '@mobile-core/amap-js'
import type { MapLngLat, MapPoint, MobileMapInstance, MobileMapSdk } from '@mobile-core/map'

export type RouteMap = MobileMapInstance & { clearMap(): void }
export type RoadPoint = MapLngLat | MapPoint
export interface DrivingResult {
  info?: string
  routes?: { steps?: { path?: RoadPoint[] }[] }[]
}
export interface DrivingService {
  clear(): void
  search(start: MapPoint, end: MapPoint, done: (status: string, result?: DrivingResult) => void): void
}

export interface DriverAmap extends MobileMapSdk {
  Map: new (element: string | HTMLElement, options: Record<string, unknown>) => RouteMap
  Driving?: new (options: { policy: number; showTraffic: boolean }) => DrivingService
  DrivingPolicy: { LEAST_TIME: number }
  Geocoder?: new (options: { extensions: string; radius: number }) => {
    getAddress(point: MapPoint, done: (status: string, result: unknown) => void): void
  }
  plugin?: (names: string[], ready: () => void) => void
}

// A route and an expense sheet can open concurrently in the same browser.
export const loadAmap = createAmapSdkLoader<DriverAmap>({
  key: import.meta.env.VITE_AMAP_KEY || '',
  plugins: ['Driving', 'Geocoder'],
  readSdk: () => window.AMap,
  prepare() {
    const serviceHost = import.meta.env.VITE_AMAP_SERVICE_HOST?.trim()
    const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_JS_CODE
    if (!window._AMapSecurityConfig && (serviceHost || securityJsCode)) {
      window._AMapSecurityConfig = serviceHost ? { serviceHost } : { securityJsCode }
    }
  }
})
