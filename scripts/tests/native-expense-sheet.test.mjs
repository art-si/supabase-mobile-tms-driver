import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { computed, ref } from 'vue'
import { createRequire } from 'node:module'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')

const driver = new URL('../../', import.meta.url)
const source = readFileSync(new URL('src/components/business/waybill/WaybillExpenseSheet/index.vue', driver), 'utf8')
const layout = source.slice(source.indexOf('const expenseLayout ='), source.indexOf('let initialForm ='))

function mount(platform = 'APP_HARMONY') {
  const insets = ref({ '--mobile-window-width': '359px', '--mobile-type-input': '16px' })
  const glass = ref(true)
  const flags = { APP: platform.startsWith('APP_'), [platform]: true, VUE3_VAPOR: platform !== 'H5' }
  const setup = Function('computed', 'insets', 'glass', preprocess(layout, flags, { type: 'js' }) + '\nreturn expenseLayout')
  return { insets: insets.value, glass, styles: setup(computed, insets, glass) }
}

for (const platform of ['APP_HARMONY', 'APP_ANDROID']) test(platform + ' both expense pairs follow the space available inside the web card', () => {
  const { insets, styles } = mount(platform)
  assert.equal(source.match(/:style="expenseLayout\?\.first"/g)?.length, 2)
  assert.equal(source.match(/:style="expenseLayout\?\.second"/g)?.length, 2)
  for (const width of [320, 339, 340, 359, 361, 362, 390, 768]) {
    insets['--mobile-window-width'] = width + 'px'
    const { sections, first, second } = styles.value
    const gutter = width <= 339 ? '20px' : '24px'
    assert.equal(sections.paddingLeft, gutter)
    assert.equal(sections.paddingRight, gutter)
    assert.equal(first.flexBasis, width < 362 ? '100%' : '136px')
    assert.equal(second.flexBasis, first.flexBasis)
    assert.equal(first.marginRight, width < 362 ? '0px' : '12px')
    assert.equal(second.marginRight, '0px')
    assert.equal(second.marginBottom, '12px')
  }
  insets['--mobile-window-width'] = '390px'
  insets['--mobile-safe-right'] = '64px'
  assert.equal(styles.value.sections.paddingRight, '64px')
  assert.equal(styles.value.second.flexBasis, '100%')
  insets['--mobile-safe-right'] = '0px'
  insets['--mobile-type-input'] = '20px'
  assert.equal(styles.value.second.flexBasis, '100%')
  assert.equal(styles.value.remarkHeight, 132)
})

for (const platform of ['APP_HARMONY', 'APP_ANDROID']) test(platform + ' uses the grouped web label, picker, note and submit dimensions without adding a keyboard inset', () => {
  const { sections, remarkHeight, footer, submitLabel } = mount(platform).styles.value
  assert.equal(sections.paddingTop, '16px')
  assert.equal(sections['--mobile-field-label-size'], '14px')
  assert.equal(sections['--mobile-field-label-line-height'], '20px')
  assert.equal(sections['--mobile-field-label-weight'], '500')
  assert.equal(sections['--mobile-auth-field-inner-gap'], '8px')
  assert.equal(sections['--mobile-picker-inner-height'], '46px')
  assert.equal(sections['--mobile-picker-value-size'], '15px')
  assert.equal(remarkHeight, 109.6)
  assert.equal(footer['--mobile-dock-action-basis'], '48px')
  assert.equal(footer['--tms-control-height'], '48px')
  assert.equal(submitLabel.fontSize, '15px')
  assert.equal(footer.paddingBottom, undefined)
  assert.match(source, /<MobileBottomSheet\b[^>]*:keyboard-height="keyboardHeight"[^>]*:body-scroll-target="bodyScrollTarget"[^>]*\bcontent-insets\b/)
  assert.match(source, /:disabled="!canSubmit"\s+@click="submit"/)
})

test('other renderers and glass-off retain the original expense form layout', () => {
  assert.equal(mount('H5').styles.value, undefined)
  for (const platform of ['APP_HARMONY', 'APP_ANDROID']) {
    const { glass, styles } = mount(platform)
    glass.value = false
    assert.equal(styles.value, undefined)
  }
})
