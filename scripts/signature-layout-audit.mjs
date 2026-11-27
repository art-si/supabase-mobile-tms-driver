import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { fixtureAccount, fixturePassword, useAuditFixture } from './audit-fixture.mjs'

const account = fixtureAccount || process.env.TMS_AUDIT_ACCOUNT || process.argv[2]
const password = fixturePassword || process.env.TMS_AUDIT_PASSWORD || process.argv[3]
const width = Number(process.env.TMS_AUDIT_WIDTH || process.argv[4] || 393)
const height = Number(process.env.TMS_AUDIT_HEIGHT || 852)
if (!account || !password) throw new Error('Provide account and password as arguments or environment variables.')

const base = process.env.TMS_AUDIT_BASE || 'http://127.0.0.1:5173/'
const output = resolve(process.env.TMS_AUDIT_OUTPUT || 'artifacts/visual-audit')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
await useAuditFixture(context, base)
const page = await context.newPage()
try {
  await page.goto(new URL('#/pages/login/index', base).href)
  await page.locator('input').nth(0).fill(account)
  await page.locator('input').nth(1).fill(password)
  await page.locator('.login-form__button').click()
  await page.waitForURL(/#\/pages\/home\/index/, { timeout: 20000, waitUntil: 'domcontentloaded' })
  console.log('signed in')
  const waybillId = process.env.TMS_AUDIT_WAYBILL_ID || '9ca1a6d0-a3f9-45fb-adea-53ffbddf3715'
  await page.goto(new URL(`#/pages/waybill/detail?id=${encodeURIComponent(waybillId)}`, base).href, { waitUntil: 'domcontentloaded' })
  await page.locator('.route-card--detail').waitFor({ timeout: 20000 })
  console.log('detail ready')
  const sign = page.getByRole('button', { name: '办理签收', exact: true })
  if (await sign.isVisible()) await sign.click()
  else {
    const opened = await page.evaluate(() => {
      const current = getCurrentPages().at(-1)
      const vm = current?.$vm
      const state = vm?.$?.setupState
      if (vm && 'signatureVisible' in vm) vm.signatureVisible = true
      else if (state && 'signatureVisible' in state) state.signatureVisible = true
      else return false
      return true
    })
    if (!opened) throw new Error('Use a waybill that is ready for signature to audit this sheet.')
  }
  console.log('sheet opened')
  const dateControl = page.getByRole('button', { name: '选择签收时间', exact: true }).first()
  await dateControl.waitFor({ timeout: 20000 })
  await dateControl.scrollIntoViewIfNeeded()
  await page.waitForTimeout(350)
  const screenshot = resolve(output, `${width}-signature-fields.png`)
  await page.screenshot({ path: screenshot })
  const measurements = await dateControl.evaluate(element => {
    const label = element.closest('.mobile-field')?.querySelector('.mobile-field__label')?.getBoundingClientRect()
    const control = element.getBoundingClientRect()
    const signer = document.getElementById('signature-signer')
    const nextLabel = signer?.closest('.mobile-field')?.querySelector('.mobile-field__label')?.getBoundingClientRect()
    const nextControl = signer?.getBoundingClientRect()
    const arrow = element.querySelector('.mobile-icon')?.getBoundingClientRect()
    const notice = document.querySelector('.record-time-notice__copy')
    const noticeText = notice?.getBoundingClientRect()
    const noticeIcon = notice?.parentElement?.querySelector('.mobile-icon')?.getBoundingClientRect()
    const noticeLineHeight = notice ? parseFloat(getComputedStyle(notice).lineHeight) : 0
    const close = element.closest('[role="dialog"]')?.querySelector('[aria-label="关闭签收确认"]')?.getBoundingClientRect()
    return {
      dateGap: label && control ? control.top - label.bottom : null,
      signerGap: nextLabel && nextControl ? nextControl.top - nextLabel.bottom : null,
      dateHeight: control?.height,
      signerHeight: nextControl?.height,
      dateArrowRightInset: arrow ? control.right - arrow.right : null,
      noticeIconOffset: noticeIcon && noticeText
        ? Math.abs(noticeIcon.top + noticeIcon.height / 2 - (noticeText.top + noticeLineHeight / 2))
        : null,
      closeTargetSize: close ? Math.min(close.width, close.height) : 0,
    }
  })
  const displayedDate = dateControl.locator('.mobile-picker-trigger__value')
  const dateBefore = await displayedDate.innerText()
  await dateControl.click()
  console.log('date picker opened')
  const timePicker = page.getByRole('dialog', { name: '选择签收时间', exact: true })
  const confirmTime = timePicker.getByRole('button', { name: '确定', exact: true })
  const hour = timePicker.getByRole('spinbutton', { name: '小时', exact: true })
  const minute = timePicker.getByRole('spinbutton', { name: '分钟', exact: true })
  await hour.waitFor({ timeout: 10000 })
  await timePicker.locator('.mobile-calendar__day').first().waitFor()
  if (await timePicker.locator('input').count()) throw new Error('Time must be selected instead of typed')
  await page.waitForTimeout(200)
  const pickerScreenshot = resolve(output, `${width}-signature-date-picker.png`)
  await page.screenshot({ path: pickerScreenshot })
  await confirmTime.click()
  await timePicker.waitFor({ state: 'hidden' })
  const dateAfter = await displayedDate.innerText()
  await dateControl.click()
  await page.waitForFunction(() => document.activeElement?.closest('[role="dialog"][aria-label="选择签收时间"]'))
  await hour.scrollIntoViewIfNeeded()
  const client = await context.newCDPSession(page)
  try {
    for (const [column, name, maximum] of [[hour, '小时', 23], [minute, '分钟', 59]]) {
      const previous = Number(await column.getAttribute('aria-valuenow'))
      const box = await column.boundingBox()
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      const direction = previous >= maximum - 3 ? -1 : 1
      const touch = (type, nextY) => client.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: nextY, id: 1 }]
      })
      await touch('touchStart', y + 35 * direction)
      for (const delta of [20, 5, -10, -25, -40, -55]) await touch('touchMove', y + delta * direction)
      await touch('touchEnd')
      await page.waitForFunction(({ name, previous }) => Number(document.querySelector(`[role="dialog"][aria-label="选择签收时间"] [role="spinbutton"][aria-label="${name}"]`).getAttribute('aria-valuenow')) !== previous, { name, previous })
    }
  } finally { await client.detach() }
  await page.keyboard.press('Escape')
  await timePicker.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.activeElement?.id === 'signature-time')
  await dateControl.press('Enter')
  await timePicker.locator('.mobile-calendar__day[aria-pressed="false"]:not([disabled])').first().click()
  await hour.press('End')
  await minute.press('End')
  await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="选择签收时间"] .mobile-time__wheel uni-picker-view-column')].every(column => {
    const selected = column.querySelector('.mobile-time__option--selected')?.getBoundingClientRect()
    const indicator = column.querySelector('.uni-picker-view-indicator')?.getBoundingClientRect()
    return selected && indicator && Math.abs(selected.y - indicator.y) <= 1
  }))
  await confirmTime.click()
  await timePicker.waitFor({ state: 'hidden' })
  const editedDate = await displayedDate.innerText()
  await dateControl.click()
  await hour.press('Home')
  await timePicker.getByRole('button', { name: '取消', exact: true }).click()
  await timePicker.waitFor({ state: 'hidden' })
  const afterCancel = await displayedDate.innerText()
  const report = { screenshot, pickerScreenshot, dateBefore, dateAfter, editedDate, afterCancel, measurements, url: page.url() }
  await writeFile(resolve(output, `${width}-signature-fields.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  if (measurements.dateGap === null || measurements.signerGap === null ||
      Math.abs(measurements.dateGap - measurements.signerGap) > 1 ||
      Math.abs(measurements.dateHeight - measurements.signerHeight) > 1 ||
      measurements.noticeIconOffset === null || measurements.noticeIconOffset > 1 || measurements.closeTargetSize < 44 ||
      dateBefore !== dateAfter || !editedDate.endsWith('23:59') || editedDate !== afterCancel) {
    process.exitCode = 1
  }
} finally {
  await browser.close()
}
