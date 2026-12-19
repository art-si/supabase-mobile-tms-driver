// Run against the driver's local Workspace H5 build. The browser does not need a running server.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { fixtureAccount, fixtureMode, fixturePassword, useAuditFixture } from './audit-fixture.mjs'

if (!fixtureMode || !process.env.TMS_AUDIT_BUILD) throw new Error('Set TMS_AUDIT_FIXTURE=1 and TMS_AUDIT_BUILD.')
const workspace = 'http://workspace.localhost:5173/'
const origin = 'http://tms-driver.workspace.localhost:5173'
const mount = '/__workspace-local/tms-driver/'
const driver = origin + mount
const output = resolve(process.env.TMS_AUDIT_OUTPUT || 'artifacts/workspace-return')
await mkdir(output, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
const page = await context.newPage()
const errors = []
const checks = []
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(16000)
await useAuditFixture(context, origin)
await context.route(url => url.origin === origin && url.pathname.startsWith(mount), route =>
  route.fallback({ url: route.request().url().replace(driver, origin + '/') }))
await context.route(workspace, route => route.fulfill({ contentType: 'text/html', body: `
  <meta charset="utf-8">
  <a href="${driver}">司机端</a>
  <script>
    addEventListener('message', ({origin,data,ports}) => {
      if (origin !== '${origin}' || data.protocol !== 'art-mobile-workspace.v1') return
      if (data.type === 'return') document.querySelector('iframe')?.remove()
      else if (data.app === 'tms-driver') ports[0].postMessage({ ...data, access: 'fixture-token' })
    })
  </script>` }))
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const back = scope => button(scope, '返回工作台')
const enter = () => page.getByText('司机端', { exact: true }).click()
async function capture(name) {
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(output, name + '.png') })
  checks.push(name)
}
async function checkMenu(scope, expected) {
  await scope.locator('.route-card--task').waitFor()
  await button(scope, '工作台操作').tap()
  const menu = scope.getByRole('dialog', { name: '工作台操作' })
  await button(menu, '外观设置').waitFor()
  assert.equal(await menu.getByText('AI 使用指南').count(), 0)
  assert.equal(await back(menu).count(), expected ? 1 : 0)
  return menu
}
try {
  await page.goto(workspace)
  await enter()
  await back(page).waitFor()
  await capture('launch-login')
  await back(page).tap()
  await page.waitForURL(workspace)
  await enter()
  await page.locator('input').nth(0).fill(fixtureAccount)
  await page.locator('input').nth(1).fill(fixturePassword)
  await page.locator('.login-form__button').tap()
  await page.locator('.route-card--task').waitFor()
  await back(page.locator('.top-bar')).waitFor()
  await capture('launch-home')
  const menu = await checkMenu(page, true)
  await capture('launch-menu')
  await back(menu).tap()
  await page.waitForURL(workspace)
  await enter()
  await page.locator('.route-card--task').waitFor()
  await back(page.locator('.top-bar')).tap()
  await page.waitForURL(workspace)
  await page.evaluate(url => {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0'
    frame.src = url
    document.body.appendChild(frame)
  }, driver + '?workspaceLaunch=1')
  const embedded = await checkMenu(page.frameLocator('iframe'), true)
  await capture('embedded-menu')
  await back(embedded).tap()
  await page.locator('iframe').waitFor({ state: 'detached' })

  await page.goto(driver)
  await checkMenu(page, false)
  assert.equal(await back(page).count(), 0)
  await capture('direct-menu')
  await page.goto(driver + '?workspaceLaunch=1', { referer: 'https://unrelated.invalid/' })
  await checkMenu(page, false)
  assert.equal(await back(page).count(), 0)
  await capture('unrelated-menu')
  assert.deepEqual(errors, [])
  await writeFile(join(output, 'checks.json'), JSON.stringify({ checks, errors }, null, 2))
  console.log('PASS', checks.join(' '))
} catch (error) {
  await page.screenshot({ path: join(output, 'failure.png') }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await browser.close()
}
