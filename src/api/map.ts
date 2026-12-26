import { validCoordinates } from '@mobile-core/coordinates'
import type { MapPoint } from '@mobile-core/map'

// Only the deployment's reverse proxy owns the AMap Web Service credential.
const base = import.meta.env.VITE_AMAP_WEB_SERVICE_HOST?.trim().replace(/\/+$/, '') || ''
export const hasMapService = /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[a-z0-9_-]+)*$/i.test(base)

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

async function mapRequest(path: '/v3/direction/driving' | '/v3/geocode/regeo', params: Record<string, string>) {
  const response = await uni.request({
    url: base + path, data: { ...params, extensions: 'base' }, timeout: 5000
  })
  const payload: unknown = response.data
  if (response.statusCode !== 200 || !record(payload) || payload.status !== '1') throw new Error('地图请求失败')
  return payload
}

export async function reverseAddress(longitude: number, latitude: number) {
  if (!hasMapService || !validCoordinates(longitude, latitude)) return
  try {
    const payload = await mapRequest('/v3/geocode/regeo', { location: `${longitude},${latitude}`, roadlevel: '0' })
    return payload.regeocode
  } catch {
    // A missing address must not discard a successful location fix.
    return undefined
  }
}

type Point = { longitude: number; latitude: number }

export async function requestDrivingPath(start: Point, end: Point): Promise<MapPoint[]> {
  if (!hasMapService || !validCoordinates(start.longitude, start.latitude) || !validCoordinates(end.longitude, end.latitude))
    throw new Error('无法规划驾车路线')
  const payload = await mapRequest('/v3/direction/driving', {
    origin: `${start.longitude},${start.latitude}`, destination: `${end.longitude},${end.latitude}`, strategy: '0'
  })
  const paths = record(payload.route) ? payload.route.paths : undefined
  const first: unknown = Array.isArray(paths) ? paths[0] : undefined
  if (!record(first) || !Array.isArray(first.steps)) throw new Error('路线数据不完整')
  const points: MapPoint[] = []
  for (const step of first.steps) {
    if (!record(step) || typeof step.polyline !== 'string') throw new Error('路线数据不完整')
    for (const pair of step.polyline.split(';')) {
      if (!pair.trim()) continue
      const [lng, lat, extra] = pair.split(',')
      if (!lng?.trim() || !lat?.trim() || extra !== undefined || !validCoordinates(Number(lng), Number(lat)))
        throw new Error('路线坐标无效')
      points.push([Number(lng), Number(lat)])
    }
  }
  if (points.length < 2) throw new Error('路线数据不完整')
  return points
}
