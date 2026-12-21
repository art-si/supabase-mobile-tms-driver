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
  installMobilePlugins(app, { glassStorage: 'tms.driver.display.v1' })
  return { app }
}
