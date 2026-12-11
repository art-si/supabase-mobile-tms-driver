
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

process.env.TMS_AUDIT_FIXTURE = '1'
const { fixtureAccount, fixturePassword, useAuditFixture } = await import('./audit-fixture.mjs')
const base = process.env.TMS_AUDIT_BASE || 'http://localhost:5176/'
const origin = new URL(base).origin
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) throw Error('Local H5 only.')
const output = process.env.TMS_AUDIT_OUTPUT || 'artifacts/dialog-audit'
const reason = '园区入口临时封闭，按调度要求转移至作业区'
const id = '9ca1a6d0-a3f9-45fb-adea-53ffbddf3715'
const browser = await chromium.launch({ channel: 'chrome' })
await mkdir(output, { recursive: true })
try {
  for (const width of [320, 348]) {
    const context = await browser.newContext({
      viewport: { width, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      permissions: ['geolocation'], geolocation: { latitude: 30.56, longitude: 114.16, accuracy: 8 }
    })
    const checkIns = []
    await useAuditFixture(context, base)
    const cargo = { waybillId: id, waybillStatus: 'accepted', operationType: 'loading',
      centerLongitude: 114.18, centerLatitude: 30.61, radiusM: 1200,
      geofenceEnabled: true, canManage: true, allowOutsideCheckIn: true, autoCheckIn: false }
    await context.route(/\/rest\/v1\/rpc\/tms_(get_waybill_cargo_operation_context|check_in_waybill_cargo_operation)$/, async route => {
      const request = route.request()
      const headers = { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': request.headers()['access-control-request-headers'] || 'authorization, apikey, content-type' }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (request.url().endsWith('_context')) return route.fulfill({ headers, json: cargo })
      checkIns.push(request.postDataJSON())
      return route.fulfill({ headers, json: { ...cargo, operation: { id: 'operation-dialog-audit', operationStatus: 'checked_in',
        checkinTime: '2026-11-16T09:30:00+08:00', insideGeofence: false } } })
    })

    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const button = name => page.getByRole('button', { name, exact: true })
    const dialog = title => page.getByRole('dialog', { name: title, exact: true })
    const checkWidth = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    await page.goto(base)
    await page.locator('input').nth(0).fill(fixtureAccount)
    await page.locator('input').nth(1).fill(fixturePassword)
    await page.locator('.login-form__button').click()
    await page.waitForURL(/pages\/home\/index/)
    await page.locator('.bottom-nav__item').filter({ hasText: '我的' }).click()
    await button('联系车队').click()
    const contact = dialog('联系车队')
    await contact.waitFor()
    assert.equal(await contact.getByRole('button').count(), 1)
    assert(await checkWidth())
    await page.screenshot({ path: join(output, `${width}-carrier-notice.png`) })
    await contact.getByRole('button', { name: '我知道了' }).click()
    await contact.waitFor({ state: 'hidden' })

    await page.goto(base + `#/pages/waybill/cargo-operation?id=${id}&type=loading`)
    await page.reload()
    const prompt = dialog('围栏外打卡确认')
    const checkIn = button('获取定位并打卡')
    await checkIn.click()
    await prompt.waitFor()
    await prompt.getByRole('button', { name: '确认打卡' }).click()
    await prompt.getByText('围栏外打卡原因至少填写 4 个字').waitFor()
    assert.equal(checkIns.length, 0)
    await page.screenshot({ path: join(output, `${width}-check-in-validation.png`) })
    await prompt.getByRole('button', { name: '取消' }).click()
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(checkIns.length, 0)
    await checkIn.click()
    await prompt.locator('textarea').fill(reason)
    assert(await checkWidth())
    await page.screenshot({ path: join(output, `${width}-outside-reason.png`) })
    await prompt.getByRole('button', { name: '确认打卡' }).click()
    await page.getByText('已完成定位打卡', { exact: true }).waitFor()
    assert.equal(checkIns.length, 1)
    assert.equal(checkIns[0].p_outside_reason, reason)
    assert.deepEqual(errors, [])
    console.log(`PASS ${width}px: carrier single-button, fence field validation, cancel and one confirmed request.`)
    await context.close()
  }
} finally {
  await browser.close()
}
