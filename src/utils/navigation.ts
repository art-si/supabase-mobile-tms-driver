import type { Waybill } from '@/api/types'
// #ifdef H5
import { isAndroidApp } from '@mobile-core/platform'
// #endif
// #ifdef APP-HARMONY
import { openHarmonyMapDestination } from '@/uni_modules/mobile-pro-links'
// #endif
import { findWaybillEndpoint, type ValidRoutePoint } from './route'

// 独立打开操作页时没有上一页，直接 navigateBack 会触发原生端的退出提示。
export function returnFromWaybillOperation(id: string) {
  if (getCurrentPages().length > 1) {
    uni.navigateBack()
    return
  }
  const url = id ? '/pages/waybill/detail?id=' + encodeURIComponent(id) : '/pages/waybill/index'
  uni.reLaunch({ url })
}

export function getWaybillNavigationTarget(waybill: Waybill) {
  const pickup = waybill.status === 'pending' || waybill.status === 'accepted'
  const point = findWaybillEndpoint(waybill, pickup ? 'shipper' : 'receiver')
  const stop = pickup ? '装货地' : '卸货地'
  const station = pickup ? waybill.fromStationName : waybill.toStationName
  const city = pickup ? waybill.originCity : waybill.destinationCity
  const street = pickup ? waybill.senderAddress || waybill.shipperAddress : waybill.receiverAddress
  const address = street || point?.address || station || city || ''
  return { point, address, stop, name: station || point?.name || city || stop }
}

export function openWaybillNavigation(
  { point, address, name }: ReturnType<typeof getWaybillNavigationTarget>,
  showAddress?: (title: string, address: string) => void
) {
  if (!point && !address) {
    uni.showToast({ title: '暂无导航地址', icon: 'none' })
    return
  }
  // #ifdef H5
  const url = point
    ? mapUrl('routeplan', {
      type: 'drive', to: name || address || '目的地', tocoord: `${point.latitude},${point.longitude}`, policy: '1'
    })
    : mapUrl('search', { keyword: address })
  openWebMapUrl(url)
  // #endif

  // #ifndef H5
  if (!point) {
    copyMapAddress(name, address, showAddress)
    return
  }
  void launchDeviceMap(point, name, address, true).then(opened => {
    if (!opened) copyMapAddress(name, address, showAddress)
  })
  // #endif
}

export function openCoordinateOnMap(point: Pick<ValidRoutePoint, 'latitude' | 'longitude'>, address = '') {
  // #ifdef H5
  const coordinates = `${point.latitude},${point.longitude}`
  openWebMapUrl(mapUrl('geocoder', { coord: coordinates }), true)
  // #endif

  // #ifndef H5
  void launchDeviceMap(point, '费用发生位置', address, false).then(opened => {
    if (!opened) uni.showToast({ title: '地图暂不可用，请稍后重试', icon: 'none' })
  })
  // #endif
}

// Keep the in-app destination visible when a map provider is missing or rejects the request.
export async function launchDeviceMap(
  point: Pick<ValidRoutePoint, 'latitude' | 'longitude'>, name: string, address: string, route: boolean
): Promise<boolean> {
  try {
    // #ifdef APP-HARMONY
    return await openHarmonyMapDestination(point.latitude, point.longitude, name, route)
    // #endif
    // #ifndef APP-HARMONY
    return await new Promise<boolean>(resolve => {
      uni.openLocation({
        latitude: point.latitude,
        longitude: point.longitude,
        name,
        address,
        scale: route ? 15 : 16,
        success() { resolve(true) },
        fail() { resolve(false) }
      })
    })
    // #endif
  } catch {
    return false
  }
}

// #ifdef H5
function mapUrl(endpoint: 'routeplan' | 'search' | 'geocoder', values: Record<string, string>) {
  const params = new URLSearchParams({ ...values, referer: 'tms-driver' })
  return `https://apis.map.qq.com/uri/v1/${endpoint}?${params}`
}

function openWebMapUrl(url: string, preserveDraft = false) {
  if (isAndroidApp()) {
    void openAndroidMap(url, preserveDraft)
    return
  }
  const opened = window.open(url, '_blank')
  if (!opened && preserveDraft) uni.showToast({ title: '请允许浏览器打开地图后重试', icon: 'none' })
  else if (!opened) window.location.href = url
}

async function openAndroidMap(url: string, preserveDraft = false) {
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url })
  } catch {
    if (preserveDraft) uni.showToast({ title: '地图暂不可用，请稍后重试', icon: 'none' })
    else window.location.assign(url)
  }
}
// #endif

// #ifndef H5
function copyMapAddress(name: string, address: string, showAddress?: (title: string, address: string) => void) {
  uni.setClipboardData({
    data: address,
    success() {
      uni.showToast({ title: '已复制目的地地址', icon: 'none' })
    },
    fail() {
      if (showAddress) showAddress(name, address)
      else uni.showToast({ title: '地图暂不可用，请稍后重试', icon: 'none' })
    }
  })
}
// #endif
