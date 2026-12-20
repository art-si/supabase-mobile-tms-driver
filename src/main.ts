import { createSSRApp } from 'vue'
import { installMobilePlugins } from '@mobile-core/app'
import App from './App.vue'
// #ifdef APP-HARMONY && VUE3-VAPOR
import { installHarmonyTextScale } from '@mobile-core/harmony-services'
// #endif

export function createApp() {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  installHarmonyTextScale()
  // #endif
  const app = createSSRApp(App)
  app.provide('mobile-display-storage', 'tms.driver.display.v1')
  // #ifdef H5 || APP-ANDROID && VUE3-VAPOR
  app.provide('mobile-fluid-motion', true)
  // #endif
  installMobilePlugins(app)
  return { app }
}
