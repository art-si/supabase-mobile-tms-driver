import { relative, resolve } from 'node:path'
import { defineConfig } from 'vite'
import { loadMobilePro } from 'supabase-mobile-pro/scripts/consumer.mjs'

const applicationRoot = import.meta.dirname

export default defineConfig(async ({ command }) => {
  const output = process.env.UNI_OUTPUT_DIR
  const publishingH5 = process.env.UNI_PLATFORM === 'h5' && output &&
    relative(resolve(applicationRoot, 'docs'), resolve(applicationRoot, output)) === ''
  if (command === 'build' && (publishingH5 || process.env.UNI_PLATFORM === 'app-harmony')) {
    // Vite gives existing process variables precedence over dotenv files.
    process.env.VITE_AMAP_SECURITY_JS_CODE = ''
    process.env.VITE_AMAP_WEB_SERVICE_KEY = ''
  }
  const { createMobileViteConfig } = await loadMobilePro(import.meta.dirname)
  return createMobileViteConfig(import.meta.dirname)
})
