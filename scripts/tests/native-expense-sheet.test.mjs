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

for (const platform of ['APP_HARMONY', 'APP_ANDROID']) test(platform + ' both expense pairs use the rendered card width and keep full-width fields flush after wrapping', () => {
  const { insets, styles } = mount(platform)
  assert.equal(source.match(/:style="expenseLayout\?\.row"/g)?.length, 2)
  assert.equal(source.match(/:style="expenseLayout\?\.cell"/g)?.length, 4)
  assert.match(source, /field="expense-invoice"[^>]*:style="expenseLayout\?\.invoice"/)
  const px = Number.parseFloat
  function checkRow(innerWidth, columns) {
    const { row, cell, invoice } = styles.value
    const available = innerWidth - px(row.marginLeft) - px(row.marginRight)
    assert.equal(available >= px(cell.flexBasis) * 2 ? 2 : 1, columns)
    assert.equal(cell.marginRight, '0px')
    assert.equal(cell.marginBottom, '12px')
    assert.equal(px(cell.paddingLeft) + px(row.marginLeft), 0)
    assert.equal(px(cell.paddingRight) + px(row.marginRight), 0)
    assert.equal(px(cell.paddingLeft) + px(cell.paddingRight), 12)
    assert.equal(available - px(invoice.paddingLeft) - px(invoice.paddingRight), innerWidth)
  }
  for (const width of [320, 339, 340, 359, 361, 362, 375, 390, 440, 768]) {
    insets['--mobile-window-width'] = width + 'px'
    const { sections } = styles.value
    const gutter = width <= 339 ? '20px' : '24px'
    assert.equal(sections.paddingLeft, gutter)
    assert.equal(sections.paddingRight, gutter)
    checkRow(width - 2 * px(gutter) - 30, width < 362 ? 1 : 2)
  }
  // The reported viewport can accommodate a pair even when the actual card cannot.
  insets['--mobile-window-width'] = '390px'
  checkRow(283, 1)
  checkRow(284, 2)
  insets['--mobile-safe-right'] = '64px'
  assert.equal(styles.value.sections.paddingRight, '64px')
  checkRow(390 - 24 - 64 - 30, 1)
  insets['--mobile-safe-right'] = '0px'
  insets['--mobile-type-input'] = '20px'
  checkRow(331, 1)
  checkRow(332, 2)
  assert.equal(styles.value.remarkHeight, 132)
})

for (const platform of ['APP_HARMONY', 'APP_ANDROID']) test(platform + ' uses the grouped web label, picker, note and submit dimensions without adding a keyboard inset', () => {
  const { sections, remarkHeight, footer, submitLabel } = mount(platform).styles.value
  // The shared sheet mixin owns both vertical insets at every safe width.
  assert.equal(sections.paddingTop, undefined)
  assert.match(source, /\.expense-sheet__sections\s*\{[^}]*native-layout\.sheet-content-insets\(12px, 16px\)/)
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

test('the three expense cards keep the web gap only between sections on Vapor', () => {
  const cards = [...source.matchAll(/<view class="expense-field mobile-card-surface([^"]*)"/g)]
  assert.deepEqual(cards.map(match => match[1].trim()), ['', '', 'expense-field--last'])
  const scss = source.slice(source.indexOf('<style'))
  const css = native => preprocess(scss, { APP: native, VUE3_VAPOR: native }, { type: 'css' })
  assert.match(css(true), /\.expense-field\s*\{\s*--mobile-transport-card-gap: 12px;/)
  assert.match(css(true), /\.expense-field--last\s*\{\s*--mobile-transport-card-gap: 0px;/)
  assert.doesNotMatch(css(false), /--mobile-transport-card-gap/)
  assert.match(css(false), /\.expense-sheet__sections\s*\{[^}]*native-layout\.gap\(12px\)/)
})

test('other renderers and glass-off retain the original expense form layout', () => {
  assert.equal(mount('H5').styles.value, undefined)
  for (const platform of ['APP_HARMONY', 'APP_ANDROID']) {
    const { glass, styles } = mount(platform)
    glass.value = false
    assert.equal(styles.value, undefined)
  }
})
