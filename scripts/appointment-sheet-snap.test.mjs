import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { computed, effectScope, nextTick, ref, watch } from 'vue'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
const picker = readFileSync(new URL('../src/components/business/layout/DriverServicePicker/index.vue', import.meta.url), 'utf8')
const harmony = { APP: true, APP_HARMONY: true, VUE3_VAPOR: true }
const android = { APP: true, APP_ANDROID: true, VUE3_VAPOR: true }

async function openPicker(t, flags = harmony, field = 'appointment-waybill') {
  const source = picker.slice(picker.indexOf('const opened ='), picker.indexOf('function pick('))
  const platform = { H5: false, APP_HARMONY: false, VUE3_VAPOR: false, ...flags }
  const script = stripTypeScriptTypes(preprocess(source, platform, { type: 'js' }))
  const setup = Function('ref', 'computed', 'watch', 'props', 'useDriverServiceList',
    script + '\nreturn { opened, search, keyboard, appointmentSnap, setAppointmentSnap, find, refresh }')
  let loads = 0
  const loading = ref(false)
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = { field, kind: field === 'appointment-waybill' ? 'pickup' : 'exception' }
  const state = scope.run(() => setup(ref, computed, watch, props, (_, allowed) => ({
    loading,
    clear() { loading.value = false },
    load() { assert.ok(allowed()); loads++; loading.value = true }
  })))
  state.opened.value = true
  await nextTick()
  assert.equal(loads, 1)
  assert.equal(state.appointmentSnap.value, undefined)
  loading.value = false
  return { ...state, loading, loadCount: () => loads }
}

test('waybill picker uses a separate clear action only restoring focus in an active sheet', async t => {
  const control = picker.match(/<MobileSearch\b[^>]*\/>/)?.[0]
  assert.ok(control)
  assert.match(control, /fit-keyboard separate-clear/)
  assert.match(control, /:clear-focus-active="opened && !disabled"/)
  for (const field of ['appointment-waybill', 'driver-exception-waybill']) {
    const state = await openPicker(t, harmony, field)
    state.search.value = '007'
    state.find('007')
    const snap = state.appointmentSnap.value
    state.search.value = ''
    state.find('')
    assert.equal(state.appointmentSnap.value, snap)
    assert.equal(state.loadCount(), 3)
    state.opened.value = false
    await nextTick()
    state.find('')
    assert.equal(state.loadCount(), 3)
  }
})

for (const [os, target] of [['Android', android], ['Harmony', harmony]])
test(os + ' expands an appointment search once and keeps the chosen stop as the query settles', async t => {
  const state = await openPicker(t, target)
  assert.match(picker, /:snap="appointmentSnap" @update:snap="setAppointmentSnap"/)
  state.refresh()
  state.loading.value = false
  assert.equal(state.appointmentSnap.value, undefined)
  state.keyboard.value = 313
  state.search.value = ' '
  assert.equal(state.appointmentSnap.value, undefined)
  state.search.value = '0'
  assert.equal(state.appointmentSnap.value, .9)
  state.find('0')
  state.loading.value = false
  state.keyboard.value = 0
  state.search.value = ''
  state.find('')
  state.loading.value = false
  state.refresh()
  assert.equal(state.loadCount(), 5)
  assert.equal(state.appointmentSnap.value, .9)
  state.setAppointmentSnap(.6)
  state.search.value = '007'
  state.find('007')
  assert.equal(state.appointmentSnap.value, .6)
  state.opened.value = false
  await nextTick()
  state.opened.value = true
  await nextTick()
  assert.equal(state.appointmentSnap.value, undefined)
  assert.equal(state.search.value, '')
  assert.equal(state.loadCount(), 7)
  state.setAppointmentSnap(.6)
  state.search.value = '88'
  assert.equal(state.appointmentSnap.value, .6)
})

test('only a Vapor appointment drawer takes control of its search stop', async t => {
  for (const [flags, field] of [
    [harmony, 'driver-exception-waybill'],
    [android, 'driver-exception-waybill'],
    [{ H5: true }], [{ MP_WEIXIN: true }]
  ]) {
    const state = await openPicker(t, flags, field)
    state.search.value = '0'
    state.find('0')
    assert.equal(state.appointmentSnap.value, undefined)
    state.setAppointmentSnap(.6)
    assert.equal(state.appointmentSnap.value, undefined)
  }
})
