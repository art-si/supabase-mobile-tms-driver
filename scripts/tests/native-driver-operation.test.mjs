import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { computed, effectScope, nextTick, ref, watch } from 'vue'
import ts from 'typescript'
import { resolveMobileProRoot } from 'supabase-mobile-pro/scripts/consumer.mjs'

const require = createRequire(import.meta.url)
const { preprocess } = require('@dcloudio/uni-cli-shared/lib/preprocess')
const { initScopedPreContext } = require('@dcloudio/uni-cli-shared/dist/preprocess/context')
const driver = new URL('../../src/', import.meta.url)
const page = path => readFileSync(new URL(path + '.vue', driver), 'utf8')
const pro = resolveMobileProRoot(resolve(import.meta.dirname, '../..'))
const core = resolve(pro, 'packages/mobile-core/src')
const catalog = resolve(pro, 'scripts/mobile-core-source.mjs')
const readCore = existsSync(catalog)
  ? (await import(pathToFileURL(catalog).href)).coreSource
  : id => readFileSync(resolve(core, id), 'utf8')
const shared = name => readCore('components/' + name + '.vue')
const app = page('App')
const card = page('components/business/route/TmsRouteCard/index')
const summary = page('components/business/route/TmsRouteCard/modules/TmsRouteSummary')
const home = page('pages/home/index')
const cargo = page('pages/waybill/CargoOperation')
const execution = page('pages/waybill/ExecutionOperation')
const detail = page('pages/waybill/Detail')
const appointment = page('pages/appointment/Apply')
const exception = page('pages/mine/Exception')
const expense = page('pages/waybill/Expense')
const harmony = { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }
const android = { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }
const web = { H5: true }

function section(source, platform, type = 'css') {
  const flags = { APP: false, APP_ANDROID: false, APP_HARMONY: false, H5: false, VUE3_VAPOR: false, MP_WEIXIN: false, ...platform }
  const text = type === 'css' ? source.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)[1]
    : source.slice(source.indexOf('<template>'), source.lastIndexOf('</template>'))
  return preprocess(text, flags, { type })
}

// Read the final declarations of flat class rules after platform selection.
// This models spacing arithmetic. Font shaping and real layout still need device captures.
function styles(...sources) {
  const rules = new Map()
  for (const source of sources) {
    const css = section(source, harmony).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    for (const [,selectors,body] of css.matchAll(/^\s*(\.[\w-]+(?:\s*,\s*\.[\w-]+)*)\s*\{([^{}]*)\}/gm)) {
      for (const selector of selectors.split(',')) {
        const key = selector.trim().slice(1)
        for (const [,property,value] of body.matchAll(/(?:^|;)\s*([-\w]+)\s*:\s*([^;]+)/g)) {
          rules.set(key + '.' + property, value.trim())
        }
      }
    }
  }
  return (name, property) => {
    const key = name + '.' + property
    const value = rules.get(key)
    assert.ok(value, 'missing ' + key)
    return /^[\d.]+(?:px)?$/.test(value) ? Number.parseFloat(value) : value
  }
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .2, actual + ' vs ' + expected)
}

test('driver account login opts into the detached glass clear button on both native targets', () => {
  const login = page('pages/login/index')
  for (const target of [harmony, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }]) {
    const form = section(login, target, 'html').match(/<MobileLogin\b[^>]*>/)?.[0]
    assert.ok(form)
    assert.match(form, /presentation="workbench"/)
    assert.match(form, /\sseparate-clear\s/)
  }
})

test('the operation dock follows the web top corners and keeps the native safe inset', () => {
  const source = readCore('styles/business-appearance.scss')
  const mixin = source.slice(source.indexOf('@mixin operation-pages'), source.indexOf('@mixin shades'))
  const dock = flags => section('<style>' + mixin + '</style>', flags).match(/\.mobile-dock--sticky\s*\{([^}]+)\}/)?.[1]
  assert.match(dock(web), /border-radius:\s*24px 24px 0 0/)
  for (const [flags, platform] of [[harmony, 'APP_HARMONY'], [android, 'APP_ANDROID']]) {
    const css = dock(flags)
    assert.match(css, /border-top-left-radius:\s*24px/)
    assert.match(css, /border-top-right-radius:\s*24px/)
    assert.match(css, /background-color:\s*var\(--mobile-operation-dock-fill/)
    assert.doesNotMatch(css, /padding|height|position|overflow/)
    const context = initScopedPreContext(platform === 'APP_HARMONY' ? 'app-harmony' : 'app', undefined,
      platform === 'APP_ANDROID' ? 'app-android' : undefined, true)
    const script = preprocess(shared('MobileWorkspace').split('</script>')[0],
      { ...context.preUVueContext, VUE3_VAPOR: true }, { type: 'js' })
    const fill = script.match(/styles\['--mobile-operation-dock-fill'\] = [^\n]+\n[^\n]+/)[0]
    const resolve = Function('styles','controlGlass','surface',fill + "\nreturn styles['--mobile-operation-dock-fill']")
    for (const [canvas, surface] of [['#f1f6f8','#ffffff'], ['#171719','#2c2c2e']]) {
      const styles = { '--mobile-workspace-canvas': canvas }
      assert.equal(resolve(styles, {value:true}, surface), canvas)
      assert.equal(resolve(styles, {value:false}, surface), surface)
      assert.equal(resolve({}, {value:true}, surface), surface)
    }
  }
})

test('the driver H5 drawer can lock the body without replacing its scroll port', () => {
  const scroller = /html body:has\(\.glass-sheet\)\s*\{\s*overflow:\s*hidden auto;\s*\}/
  assert.match(section(app, web), scroller)
  assert.doesNotMatch(section(app, harmony), scroller)
  assert.doesNotMatch(section(app, { MP_WEIXIN: true }), scroller)
})

test('Vapor lets the waybill search shadow extend into the gap above the results', () => {
  const list = page('pages/waybill/index')
  const filters = flags => section(list, flags, 'html').split('role="main">')[1].split('<MobileLoadError')[0]
  const native = filters(harmony)
  assert.equal(filters(android), native)
  assert.doesNotMatch(native, /<\/?view\b/)
  assert.match(native, /<MobileSegmented\b[\s\S]*?\/>\s*<MobileSearch\b[\s\S]*?fit-keyboard/)
  assert.equal(styles(list)('waybill-status-options', 'margin-bottom'), 12)
  for (const flags of [web, { MP_WEIXIN: true }]) {
    assert.match(filters(flags), /<view class="waybill-filters driver-stack"[\s\S]*<MobileSegmented\b[\s\S]*<MobileSearch\b[\s\S]*<\/view>/)
  }
})

test('list cards retain the two schedule lines and do not accumulate a shorter stride per waybill', () => {
  const css = styles(page('pages/waybill/index'), card, summary, shared('MobileRouteMeta'))
  const inset = css('route-card--list', 'border-width') + css('route-card__summary', 'padding')
  assert.equal(16 + inset, 29)
  const gap = css('route-summary__list-row', 'margin-bottom')
  const stop = css('route-summary__stop--list', 'min-height') + css('route-summary__stop--list', 'margin-bottom')
  const scheduleGap = css('route-summary__schedule--list', '--mobile-route-meta-row-gap')
  assert.match(css('mobile-route-meta__item', 'margin-bottom'), /--mobile-route-meta-row-gap/)
  assert.equal(css('route-summary', '--mobile-route-meta-row-gap'), 0)
  assert.equal(scheduleGap, 3)
  const schedule = 2 * (12 * css('mobile-route-meta__item', 'line-height') + scheduleGap)
    + css('route-summary__schedule--list', 'margin-bottom')
  const beforeNumber = 24 + gap + 2 * stop + css('route-summary__stops--list', 'margin-bottom')
    + schedule + css('route-summary__cargo--summary', 'min-height') + gap
  const body = 2 * inset + beforeNumber + 12 * css('route-summary__number', 'line-height')
  // 359px H5 fixture: only the first of the first two rows has a 51px action strip.
  const next = 216.5 + body + 51 + css('waybill-list-card', 'margin-top')
  close(216.5 + inset + beforeNumber, 380.0625)
  close(next + inset + beforeNumber, 635.8125)
  close(next + body + css('waybill-list-card', 'margin-top'), 677)
  assert.equal(summary.match(/'route-summary__stop--list': variant === 'list'/g)?.length, 2)
  assert.match(summary, /'route-summary__schedule--list': variant === 'list'/)
})

test('the compact home card keeps the station gap without charging list schedule space', () => {
  const css = styles(card, summary, home)
  const inset = css('route-card--compact', 'border-width') + css('route-card__summary', 'padding')
  const gap = css('route-summary--compact', '--route-summary-row-gap')
  for (const row of ['route-summary__head', 'route-summary__cargo']) assert.match(css(row, 'margin-bottom'), /--route-summary-row-gap/)
  const station = 12 * 1.35 + css('route-summary__station', 'margin-bottom')
  const y = inset + 24 + gap + css('route-summary__cargo--summary', 'min-height') + gap + station
  close(437.2 + y, 527.9)
  close(y + 12 * css('route-summary__number', 'line-height') + inset, 120)
  assert.equal(css('home-task-empty', 'margin-bottom') + css('home-page__content', '--mobile-group-section-gap'), 12)
  assert.equal(css('home-tasks', '--mobile-section-heading-gap'), 0)
})

test('an exception form has four 48px selectors, 88px row spacing and no last-row gutter', () => {
  const css = styles(app, exception, shared('MobileField'))
  const edge = css('driver-card', 'padding') + css('driver-card', 'border-width')
  const label = 14 * css('driver-operation-form', '--mobile-field-label-line-height')
  const space = label + css('driver-operation-form', '--mobile-auth-field-inner-gap')
  const height = css('driver-operation-form', '--mobile-picker-inner-height') + 2
  assert.equal(height, 48)
  assert.equal(css('exception-select', 'min-height'), height)
  assert.equal(css('driver-operation-form', '--mobile-field-label-weight'), 500)
  for (const form of [exception, appointment, cargo, execution]) {
    assert.match(form, /:container-class="[^"]*\bmobile-operation-form\b/)
  }
  assert.match(exception, /formOpen \? 'mobile-operation-form /)
  assert.doesNotMatch(section(app, harmony), /--mobile-(?:type-heading|field-label-size|picker-value-size):\s*var\(/)
  assert.match(exception, /'driver-operation-form': formOpen/)
  const first = 68 + edge + 30 + css('driver-operation-heading', 'margin-bottom') + space
  const step = space + height + css('mobile-field', 'margin-bottom')
  for (const [index, expected] of [155,243,331,419].entries()) close(first + step * index, expected)
  close(first + step * 3 + height + css('exception-time-field', 'margin-bottom') + edge - 68, 416)
})

test('Vapor reserves the heading gap only when the refresh ring precedes the add action', () => {
  const gap = /\.exception-refresh--with-action\s*\{\s*margin-right:\s*var\(--mobile-space-3,\s*12px\)/
  for (const target of [harmony, { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }]) {
    const row = section(exception, target, 'html').split('driver-heading exception-list-head')[1].split('</view>')[0]
    assert.match(row, /<MobileLoadingStatus\s+v-if="loading"[\s\S]*?'exception-refresh--with-action': choices\.length > 0[\s\S]*?indicator-only[\s\S]*?<MobileAction v-if="choices\.length"/)
    assert.match(section(exception, target), gap)
  }
  for (const target of [web, { MP_WEIXIN: true }]) assert.doesNotMatch(section(exception, target), gap)
})

function weightGrid(platform = 'APP_HARMONY') {
  const source = cargo.slice(cargo.indexOf('const weightCells ='), cargo.indexOf('const waybillStore ='))
  const flags = { APP: platform.startsWith('APP_'), [platform]: true, VUE3_VAPOR: platform !== 'H5' }
  const setup = Function('computed', 'insets', preprocess(source, flags, { type: 'js' }) + '\nreturn weightCells')
  const insets = ref({ '--mobile-type-input': '16px' })
  const cells = setup(computed, insets)
  return (width, extra = {}) => {
    insets.value = { '--mobile-window-width': width + 'px', ...extra }
    return cells.value
  }
}

for (const platform of ['APP_HARMONY', 'APP_ANDROID']) test(platform + ' gross and tare weights need two minimum widths and exactly one gutter inside the card', () => {
  const at = weightGrid(platform)
  for (const [width, overrides, basis] of [
    [320, {}, '100%'], [349, {}, '100%'], [350, {}, '136px'], [359, {}, '136px'],
    [359, { '--mobile-safe-left': '26px' }, '100%'],
    [359, { '--mobile-safe-right': '25px' }, '136px'],
    [397, { '--mobile-type-input': '20px' }, '100%'],
    [398, { '--mobile-type-input': '20px' }, '160px'],
  ]) {
    const { first, second } = at(width, overrides)
    assert.equal(first.flexBasis, basis)
    assert.equal(second.flexBasis, basis)
    assert.equal(first.marginRight, basis === '100%' ? '0px' : '12px')
    assert.equal(second.marginRight, '0px')
    assert.equal(first.marginBottom, basis === '100%' ? '12px' : '0px')
    assert.equal(second.marginBottom, '0px')
  }
  const { first } = at(359)
  const column = (359 - 2 * 33 - Number.parseFloat(first.marginRight)) / 2
  assert.equal(column, 140.5)
  assert.equal(33 + column + 12, 185.5)
  assert.match(cargo, /:style="weightCells\?\.first"[^>]*field="cargo-gross-weight"/)
  assert.match(cargo, /:style="weightCells\?\.second"[^>]*field="cargo-tare-weight"/)
  assert.match(cargo, /class="[^"]*\bdriver-operation-form\b/)
})

test('evidence, appointment rows and expense records each reserve their own gap once', () => {
  const css = styles(app, cargo, execution, appointment, expense)
  assert.equal(css('cargo-weight-result', 'margin-top'), 12)
  assert.equal(css('cargo-weight-warning', 'margin-top'), 12)
  const grouped = styles('<style>' + readCore('styles/grouped-list.scss') + '</style>')
  // A global title margin also pushes the status down inside a centred row.
  assert.doesNotMatch(section(app, android), /\.section-title\s*\{[^}]*margin-bottom:/)
  assert.doesNotMatch(section(app, harmony), /\.section-title\s*\{[^}]*margin-bottom:/)
  const titleEnd = grouped('mobile-section-heading-row', 'margin-bottom')
  assert.equal(titleEnd, 12)
  assert.equal(titleEnd + css('execution-photo-copy', 'margin-top'), 12)
  assert.equal(css('execution-photo-copy', 'margin-bottom'), 12)
  assert.equal(css('driver-evidence-copy', 'margin-bottom'), 12)
  assert.equal(css('execution-hint', 'margin-top'), 8)
  for (const [source, count] of [[cargo, 2], [execution, 1], [exception, 1], [page('pages/mine/Certification'), 1], [page('pages/waybill/Weighbridge'), 1]]) {
    assert.equal(source.match(/class="driver-heading[^"]* mobile-section-heading-row">\s*<MobileSectionHeading inline\b/g)?.length, count)
  }
  assert.match(detail, /mobile-section-heading-row mobile-section-heading-row--compact">\s*<MobileSectionHeading inline\b/)
  assert.equal(grouped('mobile-section-heading-row--compact', 'margin-bottom'), 8)
  for (const form of [execution, appointment]) assert.match(form, /class="[^"]*\bdriver-operation-form\b/)
  assert.equal(css('appointment-waybill--last', 'margin-bottom'), 0)
  assert.equal(css('appointment-facts__row--last', 'margin-bottom'), 0)
  assert.equal(css('appointment-content', '--mobile-field-grouped-textarea-height'), 110)
  assert.equal(css('expense-totals__cell--approved', 'margin-left'), 12)
  assert.equal(css('expense-identity', 'flex-wrap'), 'wrap')
  assert.equal(css('expense-record__name', 'min-width'), 0)
  assert.equal(css('expense-record__name', 'flex-shrink'), 1)
  assert.doesNotMatch(section(expense, harmony), /\.expense-record__name\s*\{[^}]*max-width:\s*\d+%/)
  for (const name of ['expense-records', 'expense-records-empty']) assert.equal(css(name, 'margin-top'), 12)
})

test('detail actions reserve 8px only when a trip summary follows', () => {
  const code = detail.slice(detail.indexOf('const hasTripSummary ='), detail.indexOf('const isAccepted ='))
  const current = ref(null)
  const completed = computed(() => current.value?.status === 'completed')
  const read = Function('computed', 'current', 'isCompleted', 'getEstimatedDurationMin',
    preprocess(code, harmony, { type: 'js' }) + '\nreturn hasTripSummary')
  const show = read(computed, current, completed, item => item.estimatedDurationMin)
  assert.equal(show.value, false)
  for (const [status, minutes, expected] of [
    ['transporting', 20, true], ['loading', 0, true], ['loading', undefined, false],
    ['completed', 20, false], ['cancelled', 20, false],
  ]) {
    current.value = { status, estimatedDurationMin: minutes }
    assert.equal(show.value, expected)
  }
  const css = styles(detail)
  assert.equal(css('detail-actions--before-trip', 'padding-bottom'), 8)
  assert.equal(css('detail-station__contact', 'margin-top'), 6)
  assert.match(detail, /'detail-actions--before-trip': hasTripSummary/)
})

test('H5 keeps its original grid, slot link, text flow and compact card edges', () => {
  assert.equal(weightGrid('H5')(359), undefined)
  for (const source of [app, card, summary, cargo, execution, detail, appointment, exception, home, expense]) {
    assert.doesNotMatch(section(source, web),
      /--mobile-field-label-weight|--mobile-picker-inner-height|--mobile-route-meta-row-gap|--route-summary-row-gap|\.driver-evidence-title\b|\.home-task-empty\b|\.detail-actions--before-trip\b/)
  }
  assert.match(section(cargo, web), /\.cargo-weight-grid\s*\{\s*@include form\.field-grid;/)
  assert.match(section(home, web, 'html'), /class="driver-inline" @click="openWaybillList">查看运单/)
  assert.match(section(summary, web), /text-wrap:\s*balance/)
  assert.match(section(appointment, web), /\.appointment-facts__row\s*\{\s*display:\s*contents/)
  assert.match(section(card, web), /\.route-card--compact\s*\{\s*border:\s*0;/)
})

test('driver service lists separate adjacent Vapor rows without a first-row or compact divider', () => {
  const picker = page('components/business/layout/DriverServicePicker/index')
  const documents = page('components/business/vehicle/TmsVehicleDocuments/index')
  const native = section(picker, harmony, 'html')
  for (const source of [picker, home, documents]) {
    const dividers = flags => section(source, flags, 'html').match(/<view [^>]*?index > 0[^>]*?mobile-row__divider[^>]*>/g)
    assert.deepEqual(dividers(android), dividers(harmony))
  }
  assert.match(native, /v-for="\(row, index\) in items"[^>]*class="mobile-row driver-service-option"/)
  assert.match(native, /<view v-if="index > 0" class="mobile-row__divider" aria-hidden="true"/)
  assert.match(section(home, harmony, 'html'), /class="mobile-row driver-service-option"[\s\S]*?<view v-if="index > 0" class="mobile-row__divider"/)
  assert.match(section(documents, harmony, 'html'), /<view v-if="!compact && index > 0" class="mobile-row__divider"/)
  assert.equal(styles(app)('driver-service-option', '--mobile-row-inset'), 13)
  for (const flags of [web, { MP_WEIXIN: true }]) {
    assert.doesNotMatch(section(picker, flags, 'html'), /mobile-row__divider/)
    assert.doesNotMatch(section(documents, flags, 'html'), /mobile-row__divider/)
    assert.doesNotMatch(section(app, flags), /\.driver-service-option/)
  }
})

test('Vapor waybill options inset the text instead of enlarging the action minimum', () => {
  const picker = page('components/business/layout/DriverServicePicker/index')
  const css = styles(shared('MobileAction'), picker)
  const row = /\.driver-service-option\.mobile-action\s*\{([^}]+)\}/
  const rule = section(picker, harmony).match(row)?.[1] || ''
  assert.equal(section(picker, android).match(row)?.[1], rule)
  assert.match(rule, /padding-top:\s*0;/)
  assert.match(rule, /padding-bottom:\s*0;/)
  // This picker renders a plain mobile-group, without the inset minimum
  // supplied by MobileActionGroup or the appearance settings list.
  const rowHeight = css('mobile-action--row', 'min-height')
  const minimum = Number(/^var\(--mobile-list-row-height,\s*(\d+)px\)$/.exec(rowHeight)?.[1] ?? rowHeight)
  assert.doesNotMatch(section(picker, harmony), /--mobile-list-row-height\s*:/)
  assert.doesNotMatch(section(picker, harmony, 'html'), /<MobileActionGroup\b/)
  const inset = css('mobile-row__body', 'padding-top') + css('mobile-row__body', 'padding-bottom')
  const line = name => css(name, 'font-size') * css(name, 'line-height')
  const label = inset + line('mobile-row__label')
  const detail = line('mobile-row__detail')
  const gap = css('mobile-row__detail', 'margin-top')
  assert.equal(Math.max(minimum, label), 48)
  close(Math.max(minimum, label + gap + detail), 63.1)
  close(label + gap + detail * 2, 81.95)
  assert.doesNotMatch(section(picker, harmony), /(?:^|[;{])\s*(?:max-)?height\s*:/m)
  for (const flags of [web, { MP_WEIXIN: true }]) {
    assert.doesNotMatch(section(picker, flags), /driver-service-option|mobile-row__/)
  }
})

test('appointment records use the label, time and status height before the two six-pixel gaps', () => {
  const records = page('pages/appointment/index')
  const css = styles(records)
  const when = 'appointment-record__when'
  const label = 12 * css('appointment-record__no', 'line-height')
  const time = 14 * css('appointment-record__time', 'line-height')
  close(label, 17.16)
  close(time, 20)
  const row = Math.max(label, 24) + css(when, 'margin-top') + Math.max(18, time) + css(when, 'margin-bottom') + 13 * 1.55
  close(2 * (16 + 1) + row, 110.2)
  for (const flags of [android, harmony]) {
    const native = section(records, flags)
    assert.match(native, /\.appointment-record__no,\s*\.appointment-record__time\s*\{\s*line-height: 1\.43;/)
    assert.doesNotMatch(native, /\.appointment-record__(?:no|time)\s*\{[^}]*?\sheight:/)
  }
})

test('driver appointment descriptions carry web text metrics through Vapor views', () => {
  const heading = shared('MobileSectionHeading')
  const empty = shared('MobileEmptyState')
  const css = styles(app, heading, empty)
  assert.match(page('pages/appointment/index'), /<MobileSectionHeading class="section-title driver-operation-heading" icon="vehicle"/)
  // The 12px H5 grid gap precedes either the application button or the empty notice.
  assert.equal(css('driver-operation-heading', 'margin-bottom'), 12)
  assert.equal(css('section-title', '--mobile-section-description-weight'), 700)
  assert.equal(css('section-title', '--mobile-section-description-spacing'), '-0.16px')
  assert.equal(css('mobile-section-heading__description', 'font-weight'), 'var(--mobile-section-description-weight, 400)')
  assert.equal(css('mobile-section-heading__description', 'letter-spacing'), 'var(--mobile-section-description-spacing, 0px)')
  assert.equal(css('driver-page', '--mobile-empty-description-spacing'), .15)
  assert.equal(css('mobile-empty__description', 'letter-spacing'), 'var(--mobile-empty-description-spacing, 0px)')
  assert.equal(css('mobile-empty__description', 'max-width'), 'var(--mobile-empty-description-width, 240px)')
  for (const source of [app, heading, empty]) {
    const metrics = flags => section(source, flags).match(/--mobile-(empty|section)-description-(weight|spacing)[^;]+;/g)
    assert.deepEqual(metrics(android), metrics(harmony))
    for (const flags of [web, { MP_WEIXIN: true }]) {
      assert.doesNotMatch(section(source, flags), /--mobile-(empty|section)-description-(weight|spacing)/)
    }
  }
})

test('the service picker only shows an empty list for a settled search', async t => {
  const picker = page('components/business/layout/DriverServicePicker/index')
  const script = picker.slice(picker.indexOf('const opened ='), picker.indexOf('function location('))
  const code = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const init = Function('ref', 'computed', 'watch', 'props', 'useDriverServiceList', 'serviceChoices',
    code + '\nreturn { opened, search, find, settled }')
  const scope = effectScope()
  t.after(() => scope.stop())
  const queries = []
  const state = scope.run(() => init(ref, computed, watch, { kind:'pickup' },
    (read, allowed) => ({
      clear() {},
      load() {
        assert.equal(allowed(), true)
        read(undefined, null)
      }
    }), (_token, _kind, query) => queries.push(query)))
  state.opened.value = true
  await nextTick()
  assert.deepEqual(queries, [''])
  state.search.value = '0'
  assert.equal(state.settled.value, false)
  state.search.value = '007'
  state.find('007')
  assert.equal(state.settled.value, true)
  state.search.value = '00'
  state.search.value = '007'
  assert.equal(state.settled.value, false)
  state.find('007')
  state.search.value = ''
  assert.equal(state.settled.value, false)
  state.find('')
  assert.equal(state.settled.value, true)
  assert.deepEqual(queries, ['', '007', '007', ''])
  for (const flags of [web, harmony, { APP:true, APP_ANDROID:true, VUE3_VAPOR:true }]) {
    const template = section(picker, flags, 'html')
    assert.match(template, /v-else-if="!settled \|\| \(loading && !loadingMore\)"/)
    assert.match(template, /v-else class="driver-copy">没有符合条件的运单/)
  }
})
