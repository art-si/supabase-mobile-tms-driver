// #ifdef APP-HARMONY
import { openHarmonyHostedPrivacyPolicy } from '@/uni_modules/mobile-pro-links'

export async function openDriverPrivacyPolicy() {
  if (await openHarmonyHostedPrivacyPolicy()) return
  uni.showToast({ title: '暂时无法打开隐私政策，请稍后重试', icon: 'none' })
}
// #endif
