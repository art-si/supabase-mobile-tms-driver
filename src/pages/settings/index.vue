<script setup lang="ts">
import MobileAppearanceSettings from '@mobile-core/components/MobileAppearanceSettings.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import { usePageTheme } from '@/composables/usePageTheme'

const { theme, themeName, screenClass } = usePageTheme()
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page mobile-business-account mobile-business-account--detail', screenClass]"
      scroll-body-id="driver-appearance-body" protect-weixin-capsule>
      <template #header><MobileTopBar title="外观设置" capsule="always" show-back back-fallback="/pages/home/index" /></template>
      <view class="driver-content settings-page__content" role="main">
        <MobileAppearanceSettings show-preview show-mode :show-hint="false" :model-value="theme.preset" :persist-preset="theme.selectPreset" />
      </view>
    </MobileWorkspace>
  </wd-config-provider>
</template>
