import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import * as pinia from 'pinia'
import * as vue from 'vue'
import ts from 'typescript'
import * as coordinates from '../src/_mobile-core/coordinates.ts'
import * as latest from '../src/_mobile-core/latest-request.ts'

function load(file, modules = {}, globals = {}) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  return execute(source, modules, globals)
}

function execute(source, modules, globals) {
  const code = ts.transpileModule(source.replaceAll('import.meta.env', 'env'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const exports = {}
  const dependencies = {
    pinia, vue, '@mobile-core/coordinates': coordinates, '@mobile-core/latest-request': latest,
    '@mobile-core/user-facing-error': { UserFacingError: Error }, ...modules
  }
  runInNewContext(code, { exports, ...globals, require(name) {
    assert.ok(Object.hasOwn(dependencies, name), name)
    return dependencies[name]
  } })
  return exports
}

test('only a pull gesture opens the native refresh header, including empty and failed requests', async () => {
  const timers = []
  const { runNativePull } = load('_mobile-core/pull-down-refresh', { '@dcloudio/uni-app': {} }, {
    setTimeout(finish, delay) { assert.equal(delay, 350); timers.push(finish) }
  })
  const indicator = vue.ref(false)
  const fast = runNativePull(indicator, () => {})
  await runNativePull(indicator, () => assert.fail('a second pull must not issue a request'))
  assert.equal(indicator.value, true)
  assert.equal(timers.length, 1)
  timers.shift()()
  await fast
  assert.equal(indicator.value, false)
  let rejectRequest
  const slow = runNativePull(indicator, () => new Promise((_, reject) => { rejectRequest = reject }))
  timers.shift()()
  await Promise.resolve()
  assert.equal(indicator.value, true)
  rejectRequest(new Error('offline'))
  await assert.rejects(slow, /offline/)
  assert.equal(indicator.value, false)
  for (const tab of ['waybill', 'mine']) {
    const page = readFileSync(new URL('../src/pages/' + tab + '/index.vue', import.meta.url), 'utf8')
    assert.match(page, /:refreshing="pulling"[^>]*@refresh="pull(List|Profile)"/)
    assert.doesNotMatch(page, /onPageShow\(pull(List|Profile)\)/)
  }
})

test('embedded waybills use the native list for filter resets and one-time detail returns', async () => {
  const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
  const page = readFileSync(new URL('../src/pages/waybill/index.vue', import.meta.url), 'utf8')
  const search = page.match(/<MobileSearch\b[^>]*name="waybill-search"[^>]*\/>/)?.[0]
  assert.ok(search)
  assert.match(search, /\bseparate-clear\b/)
  assert.match(search, /@clear="applySearch\(''\)"/)
  const source = preprocess(page.split('<script setup lang="ts">')[1].split('</script>')[0],
    { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }, { type: 'js' })
  const list = { scrollTop: 780, scrollTo(x, y) { assert.equal(x, 0); this.scrollTop = y } }
  let show, navigation
  const uni = {
    getElementById(id) { assert.equal(id, 'driver-waybills'); return list },
    navigateTo(options) { navigation = options },
    pageScrollTo() { assert.fail('the host page must not move') }
  }
  const scope = vue.effectScope()
  try {
    const api = scope.run(() => execute(source + '\nexport { switchGroup, applySearch, openWaybill }', {
      vue: { ...vue, onMounted: fn => fn() },
      '@dcloudio/uni-app': { onPageShow: fn => { show = fn } },
      '@mobile-core/list-rows': load('_mobile-core/list-rows'),
      '@mobile-core/native-scroll-position': load('_mobile-core/native-scroll-position', {}, { uni }),
      '@mobile-core/native-motion': { useSceneMotion: () => vue.ref({}) },
      '@mobile-core/pull-down-refresh': {}, '@mobile-core/watchMobilePageQuery': {},
      '@/composables/usePageTheme': { usePageTheme: () => ({}) },
      '@/stores/auth': { useAuthStore: () => ({ sessionRevision: 1 }) },
      '@/stores/waybill': { useWaybillStore: () => ({ loadPage: async () => ({ records: [], total: 0, nextCursor: null }) }) },
      '@/api/supabase': {}, '@/utils/expense/expense-status': {}, '@/utils/format': { STATUS_LABEL: {} }
    }, { uni, defineOptions() {}, defineProps: () => ({ embedded: true }), defineEmits() {} }))
    api.openWaybill({ id: 'waybill' })
    assert.equal(navigation.url, '/pages/waybill/Detail?id=waybill')
    list.scrollTop = 0
    show()
    await vue.nextTick()
    assert.equal(list.scrollTop, 780)
    api.switchGroup('pending')
    assert.equal(list.scrollTop, 0)
    list.scrollTop = 45
    api.applySearch('武汉')
    assert.equal(list.scrollTop, 0)
    api.openWaybill({ id: 'other' })
    navigation.fail()
    list.scrollTop = 123
    show()
    await vue.nextTick()
    assert.equal(list.scrollTop, 123)
  } finally { scope.stop() }
})

test('H5 account restores the body once after returning from settings or a service', () => {
  const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
  const page = readFileSync(new URL('../src/pages/mine/index.vue', import.meta.url), 'utf8')
  const script = page.split('<script setup lang="ts">')[1].split('</script>')[0]
  const source = preprocess(script, { H5: true }, { type: 'js' })
  const body = { scrollTop: 846 }
  const frames = new Map()
  let id = 0, show, hide, navigation
  function frame() {
    const callbacks = [...frames.values()]
    frames.clear()
    callbacks.forEach(fn => fn())
  }
  const account = execute(source + '\nexport { openSettings, openService }', {
    '@dcloudio/uni-app': { onShow: fn => { show = fn }, onHide: fn => { hide = fn } },
    '@mobile-core/native-motion': { useSceneMotion: () => vue.ref({}) },
    '@mobile-core/pull-down-refresh': { usePullDownRefresh() {} },
    '@mobile-core/theme': {},
    '@/composables/usePageTheme': { usePageTheme: () => ({}) },
    '@/composables/useDriverProfile': { useDriverProfile: () => ({ profile: {} }) },
    '@/stores/auth': { useAuthStore: () => ({}) }
  }, {
    defineOptions() {}, defineProps: () => ({}), defineEmits() {},
    document: { body }, uni: { navigateTo(options) { navigation = options } },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id },
    cancelAnimationFrame(key) { frames.delete(key) }
  })
  show()
  assert.equal(frames.size, 0)
  account.openSettings()
  assert.equal(navigation.url, '/pages/settings/index')
  hide()
  show()
  frame()
  body.scrollTop = 0 // The H5 router resets the previous page.
  frame()
  assert.equal(body.scrollTop, 846)
  body.scrollTop = 125
  show()
  assert.equal(frames.size, 0)
  account.openService('expense')
  navigation.fail()
  show()
  assert.equal(frames.size, 0)
  account.openService('weighbridge')
  hide()
  show()
  frame()
  hide()
  body.scrollTop = 42
  frame()
  assert.equal(body.scrollTop, 42)
  const native = preprocess(script, { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }, { type: 'js' })
  assert.doesNotMatch(native, /document\.body|requestAnimationFrame|returnScroll/)
})

test('expense rejection uses the same warning color on the web and both native renderers', () => {
  const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
  const source = readFileSync(new URL('../src/components/business/waybill/WaybillExpenseSheet/index.vue', import.meta.url), 'utf8')
  const warning = source.match(/<view class="mobile-inline-pair__icon expense-sheet__reject-icon"[^>]*>([\s\S]*?)<\/view>/)[1]
  assert.match(source, /\.expense-sheet__reject-note\s*\{[^}]*color:\s*var\(--tms-red-strong\)/)
  assert.match(source, /#ifdef APP && VUE3-VAPOR \*\/\s*\.expense-sheet__reject-icon[^#]*\.expense-sheet__reject-label\s*\{[^}]*color:\s*var\(--tms-red-strong, #c52228\); font-size:\s*var\(--mobile-type-label, 13px\)/)
  for (const target of ['H5', 'APP_ANDROID', 'APP_HARMONY']) {
    const flags = { H5: target === 'H5', APP_ANDROID: target === 'APP_ANDROID', APP_HARMONY: target === 'APP_HARMONY' }
    const icons = preprocess(warning, flags, { type: 'html' }).match(/<MobileIcon\b[^>]*>/g)
    assert.equal(icons?.length, 1, target)
    assert.match(icons[0], /name="warning"/)
    if (flags.H5) assert.doesNotMatch(icons[0], /\b(?:color|tone)=/)
    else assert.match(icons[0], /color="var\(--tms-red-strong[,)]/)
  }
})

test('dictionary values never become object prototype properties', () => {
  const { useDictionaryStore } = load('stores/dictionary', { '@/api/dictionary': {} })
  const store = useDictionaryStore(pinia.createPinia())
  store.$patch({
    types: [{ id: 'type', code: '__proto__' }],
    entries: [{ typeId: 'type', value: 'other', label: '测试' }]
  })
  assert.equal(Object.getPrototypeOf(store.entriesByTypeCode), null)
  assert.equal(store.findLabel('__proto__', 'other'), '测试')
  assert.equal(store.findLabel('unrelated', 'other'), undefined)
})
