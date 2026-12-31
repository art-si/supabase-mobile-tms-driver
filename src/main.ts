import { createSSRApp } from 'vue'
import { installMobilePlugins } from '@mobile-core/app'
import App from './App.vue'
// #ifdef H5
import { prepareMobileOAuthCallback } from '@mobile-core/mobile-oauth'
prepareMobileOAuthCallback()
// #endif

export function createApp() {
  const app = createSSRApp(App)
  installMobilePlugins(app, { glassStorage: 'tms.driver.display.v1' })
  return { app }
}
