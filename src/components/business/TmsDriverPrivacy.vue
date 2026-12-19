<script setup lang="ts">
import { ref, watch } from 'vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import { driverPrivacySections } from '@/utils/driver-privacy'
import { getHarmonyPrivacyStatement, openDeviceLink } from '@/uni_modules/mobile-pro-links'

const visible = defineModel<boolean>({ required: true })
const hosted = ref('')
const failed = ref(false)
watch(visible, (open) => {
  failed.value = false
  hosted.value = ''
  if (!open) return
  try {
    hosted.value = getHarmonyPrivacyStatement()
  } catch {
    // Development runtimes without AppGallery can still display the local policy.
  }
})

async function openHosted() {
  try {
    failed.value = !await openDeviceLink(hosted.value)
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <MobileBottomSheet v-model="visible" title="隐私政策" close-label="关闭隐私政策" tall :z-index="65" material="glass">
    <view class="driver-privacy">
      <text class="driver-privacy__brand">TMS 司机端</text>
      <text class="driver-privacy__intro">本应用供企业司机执行运输任务。你可以在登录前阅读以下个人信息处理说明。</text>
      <view v-for="section in driverPrivacySections" :key="section.heading" class="driver-privacy__section">
        <text class="driver-privacy__heading" role="heading" aria-level="2">{{ section.heading }}</text>
        <text class="driver-privacy__body">{{ section.body }}</text>
      </view>
      <MobileAction v-if="!!hosted" variant="link" @click="openHosted">查看应用市场隐私政策</MobileAction>
      <text v-if="failed" class="driver-privacy__body">暂时无法打开应用市场链接，请稍后重试。</text>
    </view>
    <template #footer>
      <MobileAction class="tms-primary-action driver-privacy__done" block @click="visible = false">
        <text class="mobile-action__label">完成</text>
      </MobileAction>
    </template>
  </MobileBottomSheet>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;
.driver-privacy { @include native-layout.sheet-content-insets(18px, 24px); }
.driver-privacy__brand { font-size: 20px; font-weight: 700; color: var(--mobile-workspace-ink); }
.driver-privacy__intro { margin-top: 8px; line-height: 1.6; font-size: var(--mobile-type-name); color: var(--mobile-workspace-muted); }
.driver-privacy__section { margin-top: 20px; }
.driver-privacy__heading { font-size: 16px; font-weight: 600; color: var(--mobile-workspace-ink); }
.driver-privacy__body { margin-top: 6px; line-height: 1.65; font-size: var(--mobile-type-name); color: var(--mobile-workspace-ink); }
.driver-privacy__done.mobile-action { width: 100%; align-items: center; justify-content: center; }
</style>
