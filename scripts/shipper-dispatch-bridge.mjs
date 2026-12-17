// Loaded only by the isolated Pro check-shipper-dispatch-flow.mjs harness.
// Use the running TMS Vite client (no staff login, live writes or production messages).
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'

const driverId = '14141414-eeee-44aa-8c00-000000000006'
const vehicleId = '14141414-eeee-44aa-8c00-000000000007'
const waybillId = '14141414-eeee-44aa-8c00-000000000008'
const output = process.env.SHIPPER_FLOW_OUTPUT

function localOrigin(url) {
  const { origin, hostname, protocol } = new URL(url)
  assert(protocol === 'http:' && ['localhost', '127.0.0.1'].includes(hostname))
  return origin
}

async function dispatch(browser, state) {
  const origin = localOrigin(process.env.TMS_WEB_URL || 'http://localhost:3016')
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const { order, trace } = state
  assert.equal(order.status, 'pending_load')
  assert.equal(state.createCalls, 1)
  try {
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>TMS dispatch API fixture</title>' })
      // Keep the app's real case conversion, pending query and dispatch payload creation.
      if (url.pathname.endsWith('/hooks/core/useSupabase.ts')) return route.fulfill({
        contentType: 'text/javascript',
        body: `import { keysToCamelDeep, keysToSnakeDeep } from '../../utils/supabase/key-transform.ts'
          export const useSupabase = () => ({
            keysToSnakeDeep,
            supabase: { rpc: window.fixtureRpc },
            responseHandle: async read => ({ data: keysToCamelDeep(await read()), error: null }),
          })`
      })
      if (url.pathname.endsWith('/utils/supabase/index.ts')) return route.fulfill({
        contentType: 'text/javascript',
        body: 'export const buildSupabaseRpcRange = null, normalizeSupabaseFunctionError = null'
      })
      return route.continue()
    })
    const page = await context.newPage()
    await page.exposeFunction('fixtureRpc', (name, args) => {
      if (name === 'tms_list_dispatch_workbench_secure') {
        assert.equal(args.p_filters.record_id, order.id)
        if (args.p_mode === 'loaded') {
          assert(state.waybill)
          trace.push('web-loaded-' + state.waybill.status)
          return { total: 1, records: [{ id: state.waybill.id, order_no: order.orderNo,
            waybill_no: state.waybill.waybillNo, waybill_status: state.waybill.status }] }
        }
        assert.equal(args.p_mode, 'pending')
        assert.equal(order.status, 'pending_load')
        trace.push('web-pending')
        return { total: 1, records: [{ id: order.id, order_no: order.orderNo, order_status: order.status,
          remaining_cargo_items: order.cargo.map(item => ({ quantity: Number(item.quantity) })) }] }
      }
      assert.equal(name, 'tms_create_dispatch_plan_secure')
      assert.equal(args.p_plan.kind, 'single')
      assert.equal(args.p_plan.executions.length, 1)
      const [execution] = args.p_plan.executions
      assert.equal(execution.dispatch_mode, 'self_operated')
      assert.equal(execution.dispatch_driver_id, driverId)
      assert.equal(execution.dispatch_vehicle_id, vehicleId)
      assert.deepEqual(execution.allocations, [{ order_id: order.id, lines: order.cargo.map((line, line_index) => ({
        line_index, quantity: Number(line.quantity), weight_kg: 0, volume_m3: 0
      })) }])
      assert.equal(order.status, 'pending_load')
      assert(!state.waybill)
      state.waybill = {
        id: waybillId, waybillNo: 'QA-WB-1414', status: 'pending', quantity: Number(order.cargoQuantity),
        dispatchedAt: new Date().toISOString(), departedAt: null, arrivedAt: null, receiptAt: null,
        signedQuantity: null, exceptionQuantity: null, sharedWaybill: false, receiptPaths: []
      }
      order.status = 'pending_order'
      trace.push('web-dispatch')
      return { waybill_ids: [waybillId], waybill_nos: [state.waybill.waybillNo] }
    })
    await page.goto(origin)
    const result = await page.evaluate(async ({ orderId, driverId, vehicleId }) => {
      const api = await import('/src/api/modules/waybill.ts')
      const pending = await api.fetchWaybillList({ recordId: orderId }, 'pending_waybill_list')
      const response = await api.dispatchWaybill(pending.data[0], {
        dispatchMode: 'self_operated', dispatchDriverId: driverId, dispatchVehicleId: vehicleId,
        plannedDepartureTime: '2026-12-15T02:00:00Z', plannedArrivalTime: '2026-12-15T09:00:00Z'
      })
      return { orderNo: pending.data[0].orderNo, ...response.data }
    }, { orderId: order.id, driverId, vehicleId })
    assert.deepEqual(result, { orderNo: order.orderNo, waybillIds: [waybillId], waybillNos: [state.waybill.waybillNo] })
    return { context, page }
  } catch (error) {
    await context.close()
    throw error
  }
}

async function checkLoaded(page, state) {
  const item = await page.evaluate(async recordId => {
    const api = await import('/src/api/modules/waybill.ts')
    const response = await api.fetchWaybillList({ recordId }, 'loaded_waybill_list')
    return response.data[0]
  }, state.order.id)
  assert.equal(item.id, state.waybill.id)
  assert.equal(item.waybillNo, state.waybill.waybillNo)
  assert.equal(item.waybillStatus, state.waybill.status)
}

async function verifyScreen(page, label, shot) {
  const action = page.getByRole('button', { name: label, exact: true }).first()
  await action.waitFor()
  await action.scrollIntoViewIfNeeded()
  const box = await action.boundingBox()
  assert(box && box.height >= 44 && box.width >= 44, label + ' touch area')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow')
  if (output) await page.screenshot({ path: join(output, shot + '.png'), animations: 'disabled' })
  return action
}

async function accept(browser, state) {
  const base = localOrigin(process.env.TMS_DRIVER_URL || 'http://localhost:5184')
  const { order, waybill, trace } = state
  const driver = { id: driverId, driverName: '联调司机' }
  const vehicle = { id: vehicleId, plateNo: '鄂A·12345', operationStatus: 'active' }
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 375, height: 812 },
    colorScheme: 'light', isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  try {
    process.env.TMS_AUDIT_FIXTURE = '1'
    const { useAuditFixture, fixtureMode, fixtureAccount, fixturePassword } = await import('./audit-fixture.mjs')
    assert(fixtureMode)
    await useAuditFixture(context, base)
    let accepts = 0
    let freightAmount
    const row = () => ({
      id: waybill.id, waybillNo: waybill.waybillNo, status: waybill.status, tenantId: order.tenantId,
      driverId, driver, vehicleId, orderId: order.id, originCity: order.origin, destinationCity: order.destination,
      shipperAddress: order.sender.address, receiverAddress: order.receiver.address,
      shipperName: order.sender.name, shipperPhone: order.sender.phone,
      receiverName: order.receiver.name, receiverPhone: order.receiver.phone,
      cargoName: order.cargoName, cargoQuantity: String(waybill.quantity), freightAmount
    })
    await context.route('**/rpc/tms_*', async route => {
      const req = route.request()
      if (req.method() !== 'POST') return route.fallback()
      const name = new URL(req.url()).pathname.split('/').at(-1)
      const body = req.postDataJSON()
      const reply = json => route.fulfill({ headers: { 'access-control-allow-origin': base }, json })
      assert.equal(req.headers().authorization, 'Bearer fixture-token')
      if (name === 'tms_get_driver_mobile_profile') return reply({ driver, vehicle, completedCount: 0 })
      if (name === 'tms_list_driver_mobile_waybills') {
        if (body.p_group === 'pending') trace.push('driver-pending')
        return reply(['pending', 'all'].includes(body.p_group) && waybill.status === 'pending' ? [row()] : [])
      }
      if (name === 'tms_get_driver_mobile_waybill') {
        assert.equal(body.p_waybill_id, waybill.id)
        trace.push('driver-detail-' + waybill.status)
        return reply(row())
      }
      if (name === 'tms_list_driver_mobile_waybill_events' || name === 'tms_list_driver_mobile_waybill_proofs') {
        assert.equal(body.p_waybill_id, waybill.id)
        return reply([])
      }
      if (name !== 'tms_accept_assigned_waybill') return route.fallback()
      assert.deepEqual(body, { p_waybill_id: waybill.id })
      assert.equal(waybill.status, 'pending')
      assert.equal(order.status, 'pending_order')
      accepts++
      trace.push('driver-accept')
      waybill.status = 'accepted'
      order.status = 'pending_pickup'
      return reply({ waybillId: waybill.id, waybillStatus: waybill.status })
    })
    const page = await context.newPage()
    page.setDefaultTimeout(18000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(base + '/#/pages/login/index')
    await page.locator('.login-form input').nth(0).fill(fixtureAccount)
    await page.locator('.login-form input').nth(1).fill(fixturePassword)
    await page.locator('.login-form__button').click()
    await page.waitForURL(/#\/pages\/home\/index/)
    const card = page.locator('.route-card--task')
    await card.getByText('待接单', { exact: true }).waitFor()
    await card.getByText('数量 ' + waybill.quantity, { exact: true }).waitFor()
    await (await verifyScreen(page, '核对并接受', 'driver-pending')).click()
    await page.locator('.route-card--detail').getByText(waybill.waybillNo, { exact: true }).waitFor()
    const footerAmount = page.locator('.pending-footer__money')
    await footerAmount.waitFor()
    assert.equal(await footerAmount.innerText(), '—')
    await verifyScreen(page, '确认接受任务', 'driver-review')
    // Distinguish a missing freight quote from an actual zero in the same pending shipment.
    freightAmount = 0
    await page.setViewportSize({ width: 320, height: 720 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.reload()
    await footerAmount.waitFor()
    assert.equal(await footerAmount.innerText(), '¥0.00')
    await (await verifyScreen(page, '确认接受任务', 'driver-review-zero')).click()
    await page.setViewportSize({ width: 440, height: 900 })
    await verifyScreen(page, '装货打卡', 'driver-accepted')
    assert.equal(accepts, 1)
    assert(trace.includes('driver-detail-accepted'))
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

export async function dispatchAndAccept({ browser, state, refreshShipper }) {
  if (output) await mkdir(output, { recursive: true })
  const web = await dispatch(browser, state)
  try {
    await checkLoaded(web.page, state)
    await refreshShipper()
    await accept(browser, state)
    await checkLoaded(web.page, state)
  } finally {
    await web.context.close()
  }
}
