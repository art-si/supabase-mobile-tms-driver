import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import { createLatestRequest } from '../src/_mobile-core/latest-request.ts'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
const page = readFileSync(new URL('../src/pages/waybill/Detail.vue', import.meta.url), 'utf8')
const script = page.split('<script setup lang="ts">')[1].split('</script>')[0]

function bind(target, deferred) {
  const H5 = target === 'H5'
  const body = { scrollTop: 725, clientHeight: 740, scrollHeight: 1559 }
  const current = { value: { id: 'test / 1', status: 'completed' } }
  const frames = [], restored = [], hooks = {}
  let reads = 0, destination
  const requests = createLatestRequest()
  const state = {
    current, requests, auth: { sessionRevision: 7 },
    canReportExpense: { value: true }, isCompleted: { value: true },
    detailLoading: { value: false }, detailError: { value: '' }, trackingWarning: { value: '' },
    load() { reads++; requests.start(); return deferred?.promise ?? Promise.resolve() },
    nextTick: () => Promise.resolve(),
    onShow(fn) { hooks.show = fn },
    onHide(fn) { hooks.hide = fn },
    onUnload(fn) { hooks.unload = fn },
    onPageScroll(fn) { hooks.scroll = fn },
    watch(source, fn, options) {
      assert.equal(source, current)
      assert.equal(options.flush, 'post')
      hooks.render = fn
      return () => { delete hooks.render }
    },
    uni: {
      navigateTo(opts) { destination = opts },
      pageScrollTo(opts) { restored.push(opts) }
    }
  }
  if (H5) Object.assign(state, {
    document: Object.assign(new EventTarget(), { body }),
    requestAnimationFrame(fn) { frames.push(fn) }
  })
  const code = preprocess(script, H5 ? { H5: true } : { APP: true, APP_HARMONY: target === 'Harmony', APP_ANDROID: target === 'Android', VUE3_VAPOR: true }, { type: 'js' })
  const from = code.indexOf('onPageScroll(')
  const end = code.indexOf('async function load()', from)
  const startOpen = code.indexOf('function openExpense()')
  const endOpen = code.indexOf('function actionErrorMessage(', startOpen)
  assert.ok(from >= 0 && end > from && startOpen >= 0 && endOpen > startOpen)
  const js = ts.transpileModule(code.slice(from, end) + '\n' + code.slice(startOpen, endOpen),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const open = Function(...Object.keys(state),
    'let visible=true,detailReturn,scrollTop=0;\n' + js + '\nreturn {openExpense,openWeighbridge,interruptRestore}')(...Object.values(state))
  return {
    hooks, body, state, open, restored, reads: () => reads, dest: () => destination,
    drain() { while (frames.length) frames.shift()() }
  }
}

test('H5 restores the expense position when detail renders without waiting for the remaining context', async () => {
  const pending = Promise.withResolvers()
  const visit = bind('H5', pending)
  visit.open.openExpense()
  visit.hooks.hide()
  visit.body.scrollTop = 0
  const shown = visit.hooks.show()
  visit.hooks.render()
  assert.equal(visit.body.scrollTop, 725)
  visit.state.document.dispatchEvent(new Event('touchstart'))
  visit.body.scrollTop = 182
  pending.resolve()
  await shown
  visit.drain()
  assert.equal(visit.body.scrollTop, 182)
  assert.equal(visit.hooks.render, undefined)
})

test('Android stops restoring the detail as soon as the user touches the page during refresh', async () => {
  assert.match(page, /class="driver-content"[^>]+@touchstart="interruptRestore"/)
  for (const early of [true, false]) {
    const pending = Promise.withResolvers()
    const visit = bind('Android', pending)
    visit.state.isCompleted.value = false
    visit.hooks.scroll({ scrollTop: 725 })
    visit.open.openWeighbridge()
    visit.hooks.hide()
    const shown = visit.hooks.show()
    if (!early) visit.hooks.render()
    visit.open.interruptRestore()
    visit.hooks.scroll({ scrollTop: 135 })
    visit.hooks.render()
    pending.resolve()
    await shown
    assert.deepEqual(visit.restored, early ? [] : [{ scrollTop: 725, duration: 0 }])
    assert.equal(visit.hooks.render, undefined)
    visit.open.openExpense()
    visit.hooks.hide()
    await visit.hooks.show()
    assert.deepEqual(visit.restored.at(-1), { scrollTop: 135, duration: 0 })
  }
})

for (const platform of ['H5', 'Harmony', 'Android']) {
  test(platform + ' restores the same waybill after weights or expenses, refreshing editable data', async () => {
    for (const expense of [false, true]) {
      const visit = bind(platform)
      visit.hooks.scroll({ scrollTop: platform !== 'H5' ? 725 : 221 })
      if (expense) visit.open.openExpense()
      else visit.open.openWeighbridge()
      assert.equal(visit.dest().url, expense
        ? '/pages/waybill/Expense?id=test%20%2F%201&create=1'
        : '/pages/waybill/Weighbridge?id=test%20%2F%201')
      visit.hooks.hide()
      visit.body.scrollTop = 0
      await visit.hooks.show()
      visit.drain()
      assert.equal(visit.reads(), expense ? 1 : 0)
      if (platform === 'H5') assert.equal(visit.body.scrollTop, 725)
      // The native read-only detail retains its existing position; the editable expense reload must restore it.
      assert.deepEqual(visit.restored, platform !== 'H5' && expense ? [{ scrollTop: 725, duration: 0 }] : [])
      await visit.hooks.show()
      visit.drain()
      assert.equal(visit.reads(), expense ? 2 : 1)
      assert.equal(visit.restored.length, platform !== 'H5' && expense ? 1 : 0)
    }
  })

  test(platform + ' never restores an expense scroll across task, account or permission changes', async () => {
    for (const interrupt of [
      s => { s.current.value.id = 'changed' },
      s => { s.auth.sessionRevision++ },
      s => { s.detailError.value = 'denied' },
      s => { s.current.value.status = 'changed' }
    ]) {
      const visit = bind(platform)
      visit.hooks.scroll({ scrollTop: 725 })
      visit.open.openExpense()
      visit.hooks.hide()
      visit.body.scrollTop = 0
      interrupt(visit.state)
      await visit.hooks.show()
      visit.drain()
      assert.equal(visit.reads(), 1)
      assert.equal(visit.body.scrollTop, 0)
      assert.deepEqual(visit.restored, [])
    }
  })
}
