import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import * as pinia from 'pinia'
import * as vue from 'vue'
import ts from 'typescript'
import * as coordinates from '../src/_mobile-core/coordinates.ts'
import * as latest from '../src/_mobile-core/latest-request.ts'

function load(file, modules = {}, globals = {}) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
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

function attachmentClient(overrides) {
  const { ApiRequestError } = load('_mobile-core/supabase-errors', {
    './user-facing-error.ts': { UserFacingError: Error }
  })
  return load('api/supabase', {
    '@mobile-core/supabase-rest': { ApiRequestError, createSupabaseRest: () => overrides }
  }, { env: {} })
}

test('proof cleanup requires a confirmed RPC rejection and never deletes after a lost commit response', async () => {
  const removed = [], committed = []
  let failure, path
  const client = attachmentClient({
    overwriteStorageFile: async (bucket, objectPath) => {
      path = objectPath
      return { path, publicUrl: 'https://example.test/' + path }
    },
    rpc: async (token, name, params) => {
      assert.equal(name, 'tms_create_driver_mobile_waybill_proof')
      if (!failure.status) committed.push(params.p_file_url)
      throw failure
    },
    removeStorageObjects: async (bucket, paths) => { removed.push(...paths) }
  })
  const { uploadWaybillProofFiles } = load('api/waybill', {
    '@mobile-core/record-pages': {}, './supabase': client
  })
  const upload = () => uploadWaybillProofFiles('token', { id: 'waybill' }, 'receipt', ['receipt.jpg'])
  for (const [status, code] of [[undefined, undefined], [504, '42501'], [408], [403], [409, '23505']]) {
    failure = new client.ApiRequestError({ code }, 'timeout', status)
    await assert.rejects(upload(), error => error === failure)
    assert.deepEqual(removed, [])
  }
  assert.equal(committed.length, 1)
  failure = new client.ApiRequestError({ code: '42501' }, undefined, 403)
  await assert.rejects(upload(), error => error === failure)
  assert.deepEqual(removed, [path])
  assert.notEqual(committed[0], 'https://example.test/' + path)
})

test('a second denial cannot undo an ambiguous expense commit or expose its receipts to draft cleanup', async () => {
  const receipts = [{ disposable: true }, { disposable: true }, { disposable: false }]
  const payload = { attachments: ['manual.jpg', 'ocr.jpg'], idempotencyKey: 'submit-once' }
  let writes = 0
  const client = attachmentClient({
    rpc: async (token, name, params) => {
      assert.equal(name, 'tms_submit_driver_waybill_expense')
      assert.equal(params.p_idempotency_key, payload.idempotencyKey)
      assert.equal(params.p_attachments, payload.attachments)
      assert.equal(receipts.some(item => item.disposable), false)
      if (++writes === 1) throw new client.ApiRequestError({}, 'timeout')
      throw new client.ApiRequestError({ code: '42501' }, undefined, 403)
    }
  })
  const { submitDriverExpense } = load('api/expense', { './supabase': client })
  await assert.rejects(submitDriverExpense('token', payload, receipts), { status: 403 })
  assert.equal(writes, 2)
  assert.equal(receipts.some(item => item.disposable), false)
  receipts.push({ disposable: true })
  await assert.rejects(submitDriverExpense('token', payload, receipts), { status: 403 })
  assert.equal(writes, 3)
  assert.deepEqual(receipts.map(item => item.disposable), [false, false, false, true])
})

test('expense success retains its receipts even with malformed historical URLs', async () => {
  const receipts = [{ disposable: true }]
  const client = attachmentClient({ rpc: async () => 'saved' })
  const { submitDriverExpense, getDriverExpenseObjectPath } = load('api/expense', { './supabase': client })
  assert.equal(await submitDriverExpense('token', { idempotencyKey: 'expense' }, receipts), 'saved')
  assert.equal(receipts[0].disposable, false)
  const prefix = '/storage/v1/object/public/attachments/waybill-expenses/'
  assert.equal(getDriverExpenseObjectPath(prefix + 'broken%ZZ'), null)
  assert.equal(getDriverExpenseObjectPath(prefix + '%2E%2E/f.jpg'), null)
  assert.equal(getDriverExpenseObjectPath(prefix + 'a/f.jpg'), 'waybill-expenses/a/f.jpg')
})

test('sign-out clears waybill details and a late authorization cannot submit the previous task', async () => {
  const checking = Promise.withResolvers()
  let writes = 0
  const { useAuthStore } = load('stores/auth', {
    '@/api/supabase': {}, '@/api/profile': {},
    './dictionary': { useDictionaryStore: () => ({ clear() {} }) },
    './profile': { useProfileStore: () => ({ clear() {} }) },
    '@mobile-core/business-auth': { useBusinessAuth: options => ({
      clearSession: options.clear,
      ensureValidSession: () => checking.promise,
      withFreshAccess: (write, retry) => { assert.equal(retry, false); return write('current') }
    }) }
  })
  const { useWaybillStore } = load('stores/waybill', {
    './auth': { useAuthStore }, './dictionary': {},
    '@/api/waybill': { acceptAssignedWaybill: async () => { writes++ } }
  })
  const store = useWaybillStore(pinia.createPinia())
  store.$patch({ current: { id: 'old' }, events: [{}], proofs: [{}] })
  const first = store.acceptCurrent()
  await assert.rejects(store.cancelCurrent('cancel'), /正在处理/)
  useAuthStore().clearSession()
  assert.equal(store.current, null)
  assert.equal(store.events.length + store.proofs.length, 0)
  store.current = { id: 'next' }
  checking.resolve(true)
  await assert.rejects(first, /登录状态已变更/)
  assert.equal(writes, 0)
  await store.acceptCurrent()
  assert.equal(writes, 1)
  assert.equal(store.actionLoading, false)
})

test('a mismatched waybill is rejected before its route or actions can be loaded', async () => {
  const { getWaybill } = load('api/waybill', {
    '@mobile-core/record-pages': {}, './supabase': { rpc: async () => ({ id: 'other' }) }
  })
  await assert.rejects(getWaybill('token', 'expected'), /运单信息不匹配/)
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

test('driving service accepts validated route coordinates and never sends a provider key', async () => {
  const env = { VITE_AMAP_WEB_SERVICE_HOST: 'https://maps.example.test/driver/' }
  const start = { longitude: 114, latitude: 30 }, end = { longitude: 115, latitude: 31 }
  let polyline = '114,30;115,31'
  const uni = { async request({ url, data, timeout }) {
    assert.equal(url, 'https://maps.example.test/driver/v3/direction/driving')
    assert.equal('key' in data, false)
    assert.ok(timeout > 0)
    return { statusCode: 200, data: { status: '1', route: { paths: [{ steps: [{ polyline }] }] } } }
  } }
  const map = load('api/map', {}, { env, uni })
  assert.deepEqual(structuredClone(await map.requestDrivingPath(start, end)), [[114, 30], [115, 31]])
  for (polyline of ['114,30;181,31', '114,30;,31', '114,30', null]) {
    await assert.rejects(map.requestDrivingPath(start, end))
  }
  for (const url of ['http://maps.example.test', 'https://maps.example.test?key=x', '']) {
    assert.equal(load('api/map', {}, { env: { VITE_AMAP_WEB_SERVICE_HOST: url } }).hasMapService, false)
  }
})
