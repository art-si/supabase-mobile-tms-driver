import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import { createLatestRequest } from '../src/_mobile-core/latest-request.ts'

const { preprocess } = createRequire(import.meta.url)('@dcloudio/uni-cli-shared/lib/preprocess')
const page = readFileSync(new URL('../src/pages/waybill/Detail.vue', import.meta.url), 'utf8')
const script = page.split('<script setup lang="ts">')[1].split('</script>')[0]
const web = preprocess(script, { H5: true }, { type: 'js' })

function completedReturn(top = 925, max = 1100) {
  const body = { scrollTop: top, clientHeight: 740, scrollHeight: 740 + max }
  const frames = []
  const hooks = {}
  const state = {
    document: Object.assign(new EventTarget(), { body }),
    current: { value: { id: 'done', status: 'completed' } },
    auth: { sessionRevision: 7 },
    isCompleted: { value: true },
    detailLoading: { value: false },
    detailError: { value: '' },
    trackingWarning: { value: '' },
    requests: createLatestRequest(),
    requestAnimationFrame: fn => frames.push(fn),
    nextTick: () => Promise.resolve(),
    load: () => assert.fail('do not fetch a completed task twice'),
    onShow: fn => { hooks.show = fn },
    onHide: fn => { hooks.hide = fn },
    onUnload: fn => { hooks.unload = fn },
    uni: { navigateTo: opts => assert.equal(opts.url, '/pages/waybill/Weighbridge?id=done') }
  }
  const lifecycle = ts.transpileModule(
    web.slice(web.indexOf('let pendingRestore'), web.indexOf('async function load()')),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const open = ts.transpileModule(
    web.slice(web.indexOf('function openWeighbridge()'), web.indexOf('function actionErrorMessage(')),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const visit = Function(...Object.keys(state), `
    let visible = true, detailReturn, scrollTop = 0
    ${lifecycle}
    ${open}
    return openWeighbridge
  `)(...Object.values(state))
  visit()
  hooks.hide()
  body.scrollTop = 0
  return { body, frames, state, hooks }
}

test('H5 restores the retained completed detail only after both frames', async () => {
  const { hooks, body, frames } = completedReturn()
  await hooks.show()
  assert.equal(body.scrollTop, 0)
  frames.shift()()
  assert.equal(body.scrollTop, 0)
  frames.shift()()
  assert.equal(body.scrollTop, 925)
  assert.equal(frames.length, 0)
})

test('H5 preserves the bottom after a temporary clamp during the weighbridge return', async () => {
  const { hooks, body, frames } = completedReturn(819, 819)
  await hooks.show()
  body.scrollHeight = 1557
  body.scrollTop = 817
  frames.shift()()
  frames.shift()()
  assert.equal(body.scrollTop, 817)
  body.scrollHeight = 1559
  frames.shift()()
  assert.equal(body.scrollTop, 819)
  assert.equal(frames.length, 0)
})

test('H5 yields to input during a pending bottom correction', async () => {
  for (const event of ['touchstart', 'pointerdown', 'wheel', 'keydown']) {
    const { hooks, body, frames, state } = completedReturn(819, 819)
    await hooks.show()
    body.scrollHeight = 1557
    frames.shift()()
    frames.shift()()
    state.document.dispatchEvent(new Event(event))
    body.scrollTop = 128
    body.scrollHeight = 1559
    while (frames.length) frames.shift()()
    assert.equal(body.scrollTop, 128)
  }
})

test('H5 bounds corrections when the document stays shorter', async () => {
  const { hooks, body, frames } = completedReturn(819, 819)
  await hooks.show()
  body.scrollHeight = 1450
  for (let n = 0; n < 10 && frames.length; n++) frames.shift()()
  assert.equal(frames.length, 0)
  assert.equal(body.scrollTop, 710)
})

for (const [reason, interrupt] of Object.entries({
  hide: ({ hooks }) => hooks.hide(),
  unload: ({ hooks }) => hooks.unload(),
  reload: ({ state }) => state.requests.start(),
  session: ({ state }) => state.auth.sessionRevision++,
  waybill: ({ state }) => { state.current.value.id = 'new' },
  status: ({ state }) => { state.current.value.status = 'signed' },
  'browser or user scroll': ({ body }) => { body.scrollTop = 315 }
})) {
  test('H5 skips a pending detail restore after ' + reason, async () => {
    const visit = completedReturn()
    await visit.hooks.show()
    visit.frames.shift()()
    interrupt(visit)
    const expected = visit.body.scrollTop
    while (visit.frames.length) visit.frames.shift()()
    assert.equal(visit.body.scrollTop, expected)
  })
}
