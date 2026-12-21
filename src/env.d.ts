/// <reference types="@dcloudio/types" />
/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

declare module '*.scss'

interface Window {
  AMap?: import('./utils/amap').DriverAmap
  _AMapSecurityConfig?: {
    securityJsCode?: string
    serviceHost?: string
  }
}

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_MP_URL?: string
  readonly VITE_SUPABASE_KEY: string
  readonly VITE_AMAP_KEY?: string
  readonly VITE_AMAP_SECURITY_JS_CODE?: string
  readonly VITE_AMAP_SERVICE_HOST?: string
  readonly VITE_AMAP_WEB_SERVICE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
