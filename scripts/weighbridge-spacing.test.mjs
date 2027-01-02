import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const page = read('pages/waybill/Weighbridge.vue')
const harmony = { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }
const android = { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }
const last = 'weighbridge-section--last'

function styles(source, flags) {
  const css = source.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)[1]
  return preprocess(css, flags, { type: 'css' })
}

for (const [os, target] of [['Android', android], ['Harmony', harmony]])
test(os + ' keeps the card gap between stops and only reserves the shadow after the last one', () => {
  const binding = page.match(/v-for="\(stop, index\) in sections"[^>]*:class="([^"]+)"/)[1]
  const classes = Function('index', 'sections', 'return (' + binding + ')')
  assert.deepEqual(['loading', 'unloading'].map((_, i, rows) => classes(i, rows)[last]), [false, true])
  assert.match(styles(read('App.vue'), target), /\.driver-card\s*\{\s*margin-bottom:\s*12px;/)
  const css = styles(page, target)
  assert.match(css, /\.weighbridge-section--last\s*\{\s*margin-bottom:\s*3px;\s*\}/)
  assert.doesNotMatch(css, /\.driver-content\b|--mobile-safe-bottom/)
})

test('H5 and mini programs keep their existing weighbridge spacing', () => {
  assert.ok(!styles(page, { H5: true }).includes(last))
  assert.ok(!styles(page, { MP_WEIXIN: true }).includes(last))
})
