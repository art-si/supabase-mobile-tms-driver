import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { auditWaybills, fixtureAccount, fixtureMode, fixturePassword, useAuditFixture } from './audit-fixture.mjs'

const account = fixtureAccount || process.env.TMS_AUDIT_ACCOUNT || process.argv[2]
const password = fixturePassword || process.env.TMS_AUDIT_PASSWORD || process.argv[3]
const waybillId = process.env.TMS_AUDIT_WAYBILL_ID || '9ca1a6d0-a3f9-45fb-adea-53ffbddf3715'
const output = resolve(process.env.TMS_AUDIT_OUTPUT || 'artifacts/interaction-audit')
const base = process.env.TMS_AUDIT_BASE || 'http://127.0.0.1:5173/'
const phase = process.env.TMS_AUDIT_PHASE || process.argv[4] || 'all'
if (phase === 'drafts') {
  if (!fixtureMode) throw new Error('Draft checks require isolated fixtures.')
  process.env.TMS_AUDIT_STATE = 'drafts'
}
const width = Number(process.env.TMS_AUDIT_WIDTH || 393)
const results = []
const dialogs = []
const pageErrors = []
const listReady = '.route-card--list .route-card__open, .mobile-empty'
const detailReady = '.route-card--detail'
const detailProof = '[aria-label^="预览"][aria-label$="张运输单据"]'

if (!account || !password) throw new Error('Provide the driver account and password for this local audit.')
if (['mutations', 'filters', 'dense', 'services', 'road', 'documents'].includes(phase) && !fixtureMode) throw new Error('Use TMS_AUDIT_FIXTURE=1 for simulated workflows.')
await mkdir(output, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const context = await browser.newContext({
  viewport: { width, height: 852 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
})
await context.route('https://apis.map.qq.com/**', route => route.abort())
await useAuditFixture(context, base)
const page = await context.newPage()
page.setDefaultTimeout(Number(process.env.TMS_AUDIT_TIMEOUT || 12000))
await page.addInitScript(() => {
  window.__auditGlobalEvents = []
  document.addEventListener('click', event => {
    const target = event.target
    window.__auditGlobalEvents.push({ type: 'click', tag: target?.tagName, className: String(target?.className || '').slice(0, 120), text: target?.textContent?.trim().slice(0, 40), hash: location.hash })
  }, true)
  window.addEventListener('hashchange', () => window.__auditGlobalEvents.push({ type: 'hashchange', hash: location.hash }))
  const open = window.open.bind(window)
  window.open = (url, target, features) => {
    if (typeof url === 'string' && url.startsWith('https://apis.map.qq.com/')) {
      window.__auditNavigationCount = (window.__auditNavigationCount || 0) + 1
      window.__auditNavigationUrl = url
      return window
    }
    return open(url, target, features)
  }
})
page.on('dialog', async dialog => {
  dialogs.push({ type: dialog.type(), message: dialog.message() })
  await dialog.dismiss()
})
page.on('pageerror', error => pageErrors.push(error.message))

let visitId = 0
async function visit(path, ready) {
  const closePreview = page.getByRole('button', { name: '关闭预览', exact: true })
  if (await closePreview.isVisible()) {
    await closePreview.click()
    await closePreview.waitFor({ state: 'hidden' })
  }
  // Navigate once. Reloading during a hash change can race Uni's route transition.
  const destination = new URL(`#${path}`, base)
  destination.searchParams.set('auditVisit', String(++visitId))
  await page.goto(destination.href, { waitUntil: 'domcontentloaded' })
  if (ready) await page.waitForSelector(ready, { timeout: 25000 })
  await page.waitForTimeout(180)
  if (path.startsWith('/pages/waybill/detail')) {
    await page.evaluate(() => {
      window.__auditDomEvents = []
      for (const selector of ['[aria-label$="张运输单据"]', '.detail-actions .detail-operation', '.route-card--detail .driver-inline', '.route-card__nav', '[aria-label^="拨打"]']) {
        const element = document.querySelector(selector)
        for (const type of ['click', 'tap']) {
          element?.addEventListener(type, () => window.__auditDomEvents.push(`${selector}:${type}`))
        }
      }
    })
  }
}

async function pullDown() {
  await page.evaluate(() => { window.scrollTo(0, 0); document.body.scrollTop = 0; document.documentElement.scrollTop = 0 })
  const client = await context.newCDPSession(page)
  const touch = (type, y) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: 150, y, id: 1 }]
  })
  try {
    await touch('touchStart', 170)
    for (const y of [185, 210, 245, 285, 330, 375, 420]) await touch('touchMove', y)
    await touch('touchEnd')
  } finally { await client.detach() }
}

async function step(name, action, options = {}) {
  const before = page.url()
  let error = ''
  try {
    await action()
    await page.waitForTimeout(options.delay ?? 450)
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause)
  }
  const screenshot = join(output, `${name}.png`)
  await page.screenshot({ path: screenshot }).catch(() => {})
  const after = page.url()
  const toast = await page.locator('.uni-toast, .wd-toast, uni-modal, .uni-modal').allTextContents().catch(() => [])
  const layout = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth })).catch(() => null)
  const openPages = context.pages().map(tab => tab.url())
  const previewCount = await page.locator('dialog.mobile-image-viewer[open]').count().catch(() => 0)
  const domEvents = await page.evaluate(() => window.__auditDomEvents || null).catch(() => null)
  const globalEvents = await page.evaluate(() => window.__auditGlobalEvents || null).catch(() => null)
  const previewDom = await page.evaluate(() => {
    const root = document.getElementById('u-a-p')
    const child = root?.firstElementChild
    const style = child && getComputedStyle(child)
    return child ? { html: child.outerHTML.slice(0, 350), display: style.display, position: style.position, zIndex: style.zIndex, opacity: style.opacity } : null
  }).catch(() => null)
  results.push({ name, before, after, error, toast: toast.map(text => text.trim()).filter(Boolean), layout, screenshot, openPages, previewCount, domEvents, globalEvents, previewDom })
  console.log(`${error ? 'FAIL' : 'PASS'} ${name} ${new URL(after).hash}`)
  if (error) console.error(error)
  if (error && phase === 'mutations') throw new Error(`Could not complete ${name}`)
}

try {
  await visit('/pages/login/index', '.login-form')
  async function closeLoginHelp(title) {
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await dialog.getByRole('button', { name: '知道了', exact: true }).click()
    await dialog.waitFor({ state: 'hidden' })
  }

  await step('login-account-help', async () => {
    await page.getByRole('button', { name: '如何开通账号？', exact: true }).click()
    await page.getByRole('dialog', { name: '开通司机账号' }).getByText(/车队管理员/).waitFor()
  })
  await closeLoginHelp('开通司机账号')
  await step('login-forgot-password', () => page.getByRole('button', { name: '忘记密码？' }).click())
  await page.getByRole('button', { name: '知道了', exact: true }).click()
  await page.getByRole('button', { name: '知道了', exact: true }).waitFor({ state: 'hidden' })
  await step('login-remember-toggle', () => page.locator('.login-form__remember').click())
  await page.locator('input').nth(0).fill(account)
  await page.locator('input').nth(1).fill(password)
  await step('login-submit', async () => {
    await page.locator('.login-form__button').click()
    await page.waitForURL(/#\/pages\/home\/index/, { timeout: 25000 })
  })

  if (phase === 'drafts') {
    const button = name => page.getByRole('button', { name, exact: true }).last()
    const id = encodeURIComponent(waybillId)
    for (const [kind, route, field, value] of [
      ['departure', 'execution-operation?action=departure', 'execution-odometer', '72403'],
      ['return', 'execution-operation?action=completion', 'execution-odometer', '73201'],
      ['loading', 'cargo-operation?type=loading', 'cargo-net-weight', '18.2'],
      ['unloading', 'cargo-operation?type=unloading', 'cargo-net-weight', '18.1'],
    ]) {
      const selector = '#' + field + ' input'
      await visit('/pages/waybill/' + route + '&id=' + id, selector)
      const input = page.locator(selector)
      const initial = await input.inputValue()
      await step(kind + '-changed', async () => {
        await input.fill(value)
        await button('返回上一页').click()
        await button('继续编辑').waitFor()
      })
      await step(kind + '-retained', async () => {
        await button('继续编辑').click()
        assert.equal(await input.inputValue(), value)
      })
      await step(kind + '-reverted', async () => {
        await input.fill(initial)
        await button('返回上一页').click()
        await page.waitForURL(/#\/pages\/waybill\/detail/)
      })
    }
    await visit('/pages/waybill/detail?id=' + id, detailReady)
    const signer = page.locator('#signature-signer input')
    await button('办理签收').click()
    const original = await signer.inputValue()
    await step('signature-close-dirty', async () => {
      await signer.fill('测试签收人')
      await button('取消').click()
      await button('继续编辑').waitFor()
    })
    await step('signature-keep-dirty', async () => {
      await button('继续编辑').click()
      assert.equal(await signer.inputValue(), '测试签收人')
    })
    await step('signature-discard', async () => {
      await button('关闭签收确认').click()
      await button('放弃修改').click()
      await signer.waitFor({ state: 'hidden' })
      await button('办理签收').click()
      assert.equal(await signer.inputValue(), original)
    })
  }

  if (phase === 'documents') {
    const state = process.env.TMS_AUDIT_STATE
    const button = name => page.getByRole('button', { name, exact: true })
    const preview = page.locator('dialog.mobile-image-viewer[open]')
    const expectImage = async key => {
      const target = preview.locator('img.mobile-image-viewer__loaded')
      await target.waitFor()
      if (!(await target.evaluate(image => image.complete && image.naturalWidth > 0))) throw new Error('Image failed to decode')
      if (key && !(await target.getAttribute('src')).includes(key)) throw new Error('Wrong document')
    }
    const close = async () => {
      await button('关闭预览').tap()
      await preview.waitFor({ state: 'hidden' })
    }
    await visit('/pages/mine/index', '.vehicle-documents')
    await step('vehicle-in-account', async () => {
      const tabs = await page.locator('.bottom-nav__item').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))
      if (tabs.join() !== '任务,运单,我的' || await button('AI 助手').count()) throw new Error('Unexpected account navigation')
    })
    if (state === 'slow') {
      // Hold the signing responses while a second tap, a switch or a back action occurs.
      const first = button('预览行驶证')
      const second = button('预览运输证')
      const progress = page.locator('.mobile-loading-status__indicator:visible')
      const geometry = () => page.locator('.vehicle-documents, .mine-service-group, .mobile-row[aria-label^="预览"]').evaluateAll(rows =>
        rows.filter(node => node.clientHeight).map(node => {
          const { x, y, width, height } = node.getBoundingClientRect()
          return [x, y, width, height]
        }))
      let requests = 0
      let release
      let pause
      const hold = () => { pause = new Promise(done => { release = done }) }
      hold()
      await page.route('**/storage/v1/object/sign/**', async route => {
        if (route.request().method() === 'POST') { requests++; await pause }
        await route.fallback()
      })
      const waitForRing = async (action, start) => {
        await action.tap()
        await action.locator('.mobile-loading-status__indicator').waitFor()
        if (await progress.count() !== 1 || await action.getAttribute('aria-busy') !== 'true') throw new Error('Incorrect progress control')
        if (JSON.stringify(start) !== JSON.stringify(await geometry())) throw new Error('Content moved while opening')
        const visibleStatus = await page.locator('.mobile-image-preview__status').evaluateAll(nodes => nodes.some(el =>
          el.parentElement.offsetHeight > 1 && getComputedStyle(el.parentElement).opacity !== '0'))
        if (visibleStatus) throw new Error('Loading caption visible below the buttons')
      }
      const card = await geometry()
      await step('vehicle-slow', async () => {
        await waitForRing(first, card)
        await first.tap()
        if (requests !== 2) throw new Error('Duplicated front/back requests')
      })
      await step('vehicle-switch', async () => {
        await waitForRing(second, card)
        if (requests !== 3) throw new Error('Switch did not sign just the selected file')
      })
      release()
      await step('vehicle-latest', async () => {
        await expectImage('permit.png')
        if (await progress.count()) throw new Error('Spinner remained after preview')
        await close()
        if (JSON.stringify(card) !== JSON.stringify(await geometry())) throw new Error('Preview changed layout')
      })
      await page.getByRole('button', { name: /^查看车辆详情/ }).tap()
      await page.locator('.vehicle-card').waitFor()
      hold()
      await step('vehicle-detail-slow', async () => {
        await waitForRing(first, await geometry())
      })
      await step('vehicle-cancel', async () => {
        await page.locator('.top-bar__icon--leading:visible').tap()
        await page.waitForURL(/pages\/mine\/index/)
        release()
        await page.waitForTimeout(450)
        if (await preview.count() || await progress.count()) throw new Error('Hidden page reopened the preview')
      })
    } else if (state === 'documents-retry') {
      await step('vehicle-denied', async () => {
        await button('预览运输证').tap()
        await button('重试预览运输证').waitFor()
      })
      await step('vehicle-expired', async () => {
        await button('重试预览运输证').tap()
        await button('重试加载').waitFor()
      })
      await step('vehicle-renew', async () => {
        await button('重试加载').tap()
        await expectImage('permit.png')
      })
      await close()
    } else {
      await step('vehicle-register', async () => {
        await button('预览行驶证').tap()
        await expectImage(state === 'minimal' ? 'back.jpg' : state === 'legacy' ? 'image.svg' : 'front.webp')
      })
      if (!state) {
        await step('vehicle-register-back', async () => {
          await button('下一张').tap()
          await expectImage('back.jpg')
          await button('上一张').tap()
          await expectImage('front.webp')
          await button('下一张').tap()
          await expectImage('back.jpg')
        })
      }
      await close()
      await step('vehicle-permit', async () => {
        if (state === 'minimal') {
          const disabled = button('运输证待上传')
          if (await disabled.getAttribute('aria-disabled') !== 'true') throw new Error('Unavailable document is actionable')
          return
        }
        await button('预览运输证').tap()
        await expectImage(state === 'legacy' ? 'image.svg' : 'permit.png')
      })
      if (state !== 'minimal') await close()
    }
    for (const origin of ['mine', 'home']) {
      if (origin === 'home') await visit('/pages/home/index', '.home-page__content')
      await step(origin + '-vehicle', async () => {
        await page.getByRole('button', { name: /^查看车辆详情/ }).tap()
        await page.locator('.vehicle-card').waitFor()
        if (await page.locator('.bottom-nav:visible').count()) throw new Error('Vehicle detail has a bottom tab')
      })
      await step(origin + '-vehicle-return', async () => {
        await page.locator('.top-bar__icon--leading:visible').tap()
        await page.waitForURL(url => url.hash.startsWith('#/pages/' + origin + '/index'))
        await page.locator('.bottom-nav__item[aria-current="page"]:visible').waitFor()
      })
    }
  }

  if (phase === 'road') {
    await visit('/pages/waybill/index', listReady)
    const search = page.locator('.mobile-search input')
    const cards = page.locator('.route-card--list')
    const waitForCards = count => page.waitForFunction(n => document.querySelectorAll('.route-card--list').length === n, count)
    await step('road-search-number', async () => {
      await waitForCards(20)
      await search.fill('  yd202612-001-24  ')
      await waitForCards(1)
      await cards.getByText('YD202612-001-24', { exact: true }).waitFor()
    })
    await step('road-search-address', async () => {
      await search.fill('高塘镇')
      await cards.getByText('YD2026110600000185', { exact: true }).waitFor()
      await waitForCards(1)
    })
    await step('road-search-cargo', async () => {
      await search.fill('微孔板')
      await page.getByText('找到 25 项任务').waitFor()
      await waitForCards(20)
      await page.getByRole('button', { name: '清除搜索', exact: true }).tap()
      await page.getByText('共 27 项任务').waitFor()
    })
    await step('road-empty', async () => {
      await search.fill('查无这个货物')
      await page.getByText('没有匹配的运单').waitFor()
    })
    await step('road-reset', async () => {
      await page.getByRole('button', { name: '清空搜索', exact: true }).tap()
      await waitForCards(20)
      await page.waitForFunction(() => document.querySelector('.mobile-search input')?.value === '')
    })
    await step('road-report-link', async () => {
      await cards.first().locator('.route-card__open').tap()
      await page.getByRole('button', { name: '异常报备', exact: true }).tap()
      await page.waitForURL(/mine\/exception\?id=/)
      await page.getByText('YD2026110600000185', { exact: true }).first().waitFor()
    })
    await visit('/pages/waybill/index', listReady)
    const swipeUp = async () => {
      const session = await context.newCDPSession(page)
      const touch = (type, y) => session.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x: 150, y, id: 1 }]
      })
      try {
        await touch('touchStart', 660)
        for (let y = 620; y >= 140; y -= 60) await touch('touchMove', y)
        await touch('touchEnd')
      } finally { await session.detach() }
    }
    await step('road-scroll', async () => {
      await swipeUp()
      await page.waitForFunction(() => document.body.scrollTop > 100)
    })
    await step('road-scroll-end', async () => {
      await page.evaluate(() => { document.body.scrollTop = document.body.scrollHeight })
      await waitForCards(27)
      await page.evaluate(() => { document.body.scrollTop = document.body.scrollHeight })
      await page.waitForFunction(() => {
        const last = Array.from(document.querySelectorAll('.route-card--list')).pop()?.getBoundingClientRect()
        const nav = document.querySelector('.bottom-nav__item')?.getBoundingClientRect()
        return last && nav && last.top > 0 && last.bottom < nav.top && nav.bottom <= innerHeight
      })
    })
    await step('road-scroll-back', async () => {
      const position = await page.evaluate(() => document.body.scrollTop)
      await cards.last().locator('.route-card__open').tap()
      await page.locator(detailReady).waitFor()
      await page.goBack()
      await waitForCards(27)
      await page.waitForFunction(previous => Math.abs(document.body.scrollTop - previous) < 4, position)
    })
  }

  if (phase === 'filters') {
    await visit('/pages/waybill/index', listReady)
    const filters = page.getByRole('group', { name: '运单状态筛选' })
    const option = (name, pressed) => filters.getByRole('button', { name, exact: true, pressed })
    const cards = page.locator('.route-card--list')
    const pendingRequest = (request) => request.url().endsWith('/rpc/tms_list_driver_mobile_waybills') &&
      request.postDataJSON()?.p_group === 'pending'
    await step('filters-ignore-old-response', async () => {
      const [slowRequest] = await Promise.all([
        page.waitForRequest(pendingRequest),
        option('待接单').click(),
      ])
      await option('待接单', true).waitFor()
      const slowResponse = slowRequest.response()
      await option('进行中').click()
      await option('进行中', true).waitFor()
      await cards.getByText('YD20261116001', { exact: true }).waitFor()
      await (await slowResponse)?.finished()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      if (await cards.getByText('YD20261116002', { exact: true }).count()) throw new Error('Out-of-order pending response replaced the active filter')
    })
    await step('filters-fail-then-retry', async () => {
      await option('已完成').click()
      await page.getByText('已完成任务同步失败，请重试', { exact: true }).waitFor()
      if (await cards.count()) throw new Error('An errored filter reused records from another group')
      await page.getByRole('button', { name: '重新加载', exact: true }).click()
      await cards.getByText('YD20261116003', { exact: true }).waitFor()
      await option('已完成', true).waitFor()
    })
    await visit('/pages/home/index', '.route-card--task')
    await step('pickup-nav-and-progress', async () => {
      const action = page.getByRole('button', { name: '导航到装货地', exact: true })
      const size = await action.boundingBox()
      if (!size || size.width < 44 || size.height < 44) throw new Error('Pickup navigation touch target is smaller than 44px')
      await action.click()
      const output = await page.evaluate(() => window.__auditNavigationUrl)
      if (!output || new URL(output).searchParams.get('tocoord') !== '30.61,114.18') throw new Error('Pickup navigation selected the wrong endpoint')
      const stepAlignments = await page.locator('.progress__step').evaluateAll(elements => elements.map(element => {
        const label = element.querySelector('.progress__label').getBoundingClientRect()
        const marker = element.querySelector('.progress__dot').getBoundingClientRect()
        const mark = element.querySelector('.mobile-check-mark')?.getBoundingClientRect()
        const rail = element.querySelector('.progress__rail')?.getBoundingClientRect()
        const dx = box => Math.abs(box.left + box.width / 2 - marker.left - marker.width / 2)
        const dy = box => Math.abs(box.top + box.height / 2 - marker.top - marker.height / 2)
        if (element.querySelector('.progress__dot--completed') && !mark) throw new Error('Missing completion mark')
        return Math.max(dx(label), rail ? dy(rail) : 0, mark ? Math.max(dx(mark), dy(mark)) : 0)
      }))
      if (stepAlignments.length !== 6 || stepAlignments.some(offset => offset > 1)) throw new Error('Progress markers, rails or labels are misaligned')
      await page.getByRole('progressbar', { name: '运输进度' }).waitFor()
    })
    await visit('/pages/waybill/detail?id=' + auditWaybills.completed, detailReady)
    await step('delivery-nav', async () => {
      await page.getByRole('button', { name: '导航到卸货地', exact: true }).click()
      const output = await page.evaluate(() => window.__auditNavigationUrl)
      if (!output || new URL(output).searchParams.get('tocoord') !== '30.31,120.47') throw new Error('Delivery navigation selected the wrong endpoint')
    })
  }

  if (phase === 'focus') {
    await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
    await step('expense-nested-keyboard-dismiss', async () => {
      const open = page.getByRole('button', { name: '新增费用', exact: true })
      await open.press('Enter')
      const sheet = page.getByRole('dialog', { name: '新增费用上报' })
      const category = sheet.getByRole('button', { name: '选择费用项目' })
      await category.press('Enter')
      const picker = page.getByRole('dialog', { name: '选择费用项目' })
      await picker.waitFor()
      await page.keyboard.press('Escape')
      await picker.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '选择费用项目')
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.textContent.trim().includes('新增费用'))
    })
    await visit(`/pages/waybill/detail?id=${encodeURIComponent(waybillId)}`, detailReady)
    await step('signature-nested-keyboard-dismiss', async () => {
      await page.getByRole('button', { name: '办理签收' }).press('Enter')
      const sheet = page.getByRole('dialog', { name: '签收确认' })
      await sheet.getByRole('button', { name: '选择签收时间' }).press('Enter')
      const picker = page.getByRole('dialog', { name: '选择签收时间' })
      await picker.waitFor()
      await page.keyboard.press('Escape')
      await picker.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '选择签收时间')
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.textContent.trim().includes('办理签收'))
    })
  }

  if (phase === 'dense') {
    const action = name => page.getByRole('button', { name, exact: true })
    const enlargeText = selector => page.locator(selector).first().evaluate(element => {
      const targets = [...element.querySelectorAll('uni-text')]
      const sizes = targets.map(target => parseFloat(getComputedStyle(target).fontSize))
      targets.forEach((target, index) => { target.style.fontSize = `${Math.round(sizes[index] * 1.35)}px` })
    })
    await visit('/pages/waybill/index', listReady)
    await step('list-return-preserves-context', async () => {
      await action('进行中').click()
      const card = page.getByRole('button', { name: /运单号 YD20261116912/ })
      await card.scrollIntoViewIfNeeded()
      const before = await card.boundingBox()
      const scrollPath = () => card.evaluate(element => {
        const ancestors = []
        for (let current = element.parentElement; current; current = current.parentElement) {
          if (current.scrollTop) ancestors.push(`${current.tagName}#${current.id}.${current.className}: ${current.scrollTop}`)
        }
        return ancestors.join(', ')
      })
      const beforeScroll = await scrollPath()
      await card.click()
      await page.waitForURL(/waybill\/detail/)
      await page.locator(detailReady).waitFor()
      await action('返回上一页').click()
      await page.waitForURL(/waybill\/index/)
      await page.getByRole('group', { name: '运单状态筛选' }).getByRole('button', { name: '进行中', pressed: true }).waitFor()
      await card.waitFor()
      try {
        await card.evaluate((element, expected) => new Promise((resolve, reject) => {
          let frames = 0
          const deadline = performance.now() + 2800
          const check = () => {
            frames = Math.abs(element.getBoundingClientRect().top - expected) <= 10 ? frames + 1 : 0
            if (frames >= 3) return resolve()
            if (performance.now() > deadline) return reject(new Error('Selected card did not return to the viewport'))
            requestAnimationFrame(check)
          }
          requestAnimationFrame(check)
        }), before?.y)
      } catch {
        throw new Error(`Returning from a record restored scroll [${await scrollPath()}] instead of [${beforeScroll}]`)
      }
      const after = await card.boundingBox()
      if (!before || !after || Math.abs(before.y - after.y) > 10) throw new Error(`Returning from a record moved the selected card from ${before?.y} to ${after?.y}`)
    })
    await visit(`/pages/waybill/detail?id=${encodeURIComponent(waybillId)}`, detailReady)
    await step('dense-timeline', async () => {
      const timeline = page.locator('.tracking-card')
      await enlargeText('.tracking-card')
      await action('费用记录').click()
      if (await timeline.getByRole('heading', { name: '装货信息已提交' }).count()) throw new Error('Expense filter still shows transport events')
      await action('查看 5 张凭证').click()
      const preview = page.getByRole('dialog', { name: '预览凭证', exact: true })
      await preview.getByRole('status').getByText('1 / 5', { exact: true }).waitFor()
      await preview.getByRole('button', { name: '关闭预览', exact: true }).click()
      await action('运输节点').click()
      await timeline.getByText('时间未记录', { exact: true }).waitFor()
      await action('展开装货信息已提交明细').click()
      await timeline.getByText('系统记录于 2026-11-15 09:40').waitFor()
      await timeline.locator('.tracking-item__details').scrollIntoViewIfNeeded()
    })
    await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
    await step('dense-expense-history', async () => {
      await enlargeText('.expense-record')
      const retry = action('修改并重新提交')
      await retry.scrollIntoViewIfNeeded()
      const [button, proof] = await Promise.all([retry.boundingBox(), page.locator('.expense-record__proofs').boundingBox()])
      if (!button || !proof || button.y + button.height > proof.y) throw new Error('Expense correction is still below the receipt grid')
    })
    await visit('/pages/vehicle/index', '.vehicle-card')
    await step('dense-vehicle-profile', async () => {
      await enlargeText('.vehicle-card')
      await page.locator('.vehicle-card').scrollIntoViewIfNeeded()
    })
  }

  if (phase === 'services') {
    await visit('/pages/mine/index', '.mine-page__content')
    await step('mine-weighbridge-by-waybill', async () => {
      await page.getByRole('button', { name: '过磅记录', exact: true }).click()
      await page.waitForURL(/index\?service=weighbridge/)
      await page.getByRole('button', { name: /运单号 YD20261116001/ }).click()
      await page.waitForURL(/waybill\/weighbridge\?id=/)
      await page.getByRole('heading', { name: '装货过磅' }).waitFor()
      await page.getByRole('heading', { name: '卸货过磅' }).waitFor()
      await page.getByRole('button', { name: '预览第 1 张装货磅单', exact: true }).click()
      const preview = page.getByRole('dialog', { name: '预览装货磅单', exact: true })
      await preview.getByRole('button', { name: '关闭预览', exact: true }).click()
      if (process.env.TMS_AUDIT_STATE === 'weighbridge-partial') {
        await page.getByText('卸货过磅资料暂时不可用', { exact: true }).waitFor()
        const retry = page.getByRole('button', { name: '重试卸货过磅资料', exact: true })
        const box = await retry.boundingBox()
        if (!box || box.width < 44 || box.height < 44) throw new Error('The weighbridge retry target is smaller than 44px')
        await retry.click()
        await page.getByRole('button', { name: '预览第 1 张装货磅单', exact: true }).waitFor()
      }
      await page.getByRole('button', { name: '预览第 1 张卸货磅单', exact: true }).waitFor()
      await page.getByRole('button', { name: '返回上一页' }).click()
      await page.waitForURL(/index\?service=weighbridge/)
    })
    await visit('/pages/mine/index', '.mine-page__content')
    await step('mine-certification-retry', async () => {
      await page.getByRole('button', { name: '司机认证', exact: true }).click()
      await page.waitForURL(/mine\/certification/)
      await page.getByText('页面加载失败', { exact: true }).waitFor()
      await page.getByRole('button', { name: '重新加载', exact: true }).click()
      await page.getByRole('heading', { name: '认证状态', exact: true }).waitFor()
      const documents = page.getByRole('heading', { name: '证件审核', exact: true })
      if (process.env.TMS_AUDIT_STATE === 'certification-exempt') {
        await page.getByText('无需认证', { exact: true }).waitFor()
        if (await documents.count()) throw new Error('An exempt driver would see irrelevant checklist items')
      } else {
        await documents.waitFor()
        await page.locator('.mobile-row').filter({ hasText: '从业资格证' }).getByText('尚未通过', { exact: true }).waitFor()
        await page.getByText('身份证、驾驶证和从业资格证尚未全部审核通过', { exact: true }).waitFor()
        const refresh = page.getByRole('button', { name: '刷新认证状态' })
        const pending = page.locator('.certification-head').getByText('审核中', { exact: true })
        await refresh.click()
        await pending.waitFor()
        await refresh.click()
        await page.getByText('同步失败，当前显示上次的认证状态。').waitFor()
        assert(await pending.isVisible())
        await page.getByRole('button', { name: '重试认证状态' }).click()
        await page.getByText('已撤销', { exact: true }).waitFor()
        const reason = page.locator('.certification-reason')
        await reason.filter({ hasText: '照片后重新审核。' }).waitFor()
        assert(await reason.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1))
        await refresh.click()
        await page.getByText('认证通过', { exact: true }).waitFor()
        assert.equal(await page.getByText('已审核通过', { exact: true }).count(), 3)
      }
    })
  }

  if (phase === 'mutations') {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ longitude: 114.18, latitude: 30.61, accuracy: 12 })
    const action = name => page.getByRole('button', { name, exact: true })
    const uploadFixtureImage = async (name, visibleProofName, scope = page) => {
      const selected = page.waitForEvent('filechooser')
      await scope.getByRole('button', { name, exact: true }).click()
      await (await selected).setFiles({
        name: 'fixture-proof.png', mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvZcAAAAASUVORK5CYII=', 'base64'),
      })
      await scope.getByRole('button', { name: visibleProofName, exact: true }).waitFor()
    }
    const checkOverlayRemove = async (name, scope = page) => {
      const remove = scope.getByRole('button', { name, exact: true })
      const geometry = await remove.evaluate(element => {
        const target = element.getBoundingClientRect()
        const tile = element.closest('.mobile-evidence__item').getBoundingClientRect()
        const mark = element.querySelector('.mobile-evidence__remove-mark')?.getBoundingClientRect()
        return { width: target.width, height: target.height, top: target.top - tile.top, right: tile.right - target.right, mark: mark?.width }
      })
      if (geometry.width < 44 || geometry.height < 44 || geometry.top > 1 || geometry.right > 1 || !geometry.mark) {
        throw new Error(`Upload delete control is not a top-right touch target: ${name} ${JSON.stringify(geometry)}`)
      }
    }
    const detailPath = `/pages/waybill/detail?id=${encodeURIComponent(waybillId)}`
    await visit(detailPath, detailReady)
    await step('lifecycle-accept', async () => {
      await action('确认接受任务').click()
      await action('装货打卡').waitFor()
      if (await page.getByText('已接受任务', { exact: true }).isVisible()) throw new Error('The accepted task has a next action; no toast should obscure it')
    })
    await step('lifecycle-load-cargo', async () => {
      await action('装货打卡').click()
      await action('获取定位并打卡').click()
      await page.getByText('已完成定位打卡', { exact: true }).waitFor()
      if (await page.getByText('装货打卡成功', { exact: true }).isVisible()) throw new Error('The cargo form must show check-in status without obscuring uploads')
      await page.locator('#cargo-net-weight input').fill('18.4')
      const pendingChooser = page.waitForEvent('filechooser')
      await action('上传照片').click()
      const chooser = await pendingChooser
      if (!await action('上传磅单').isDisabled()) throw new Error('A second evidence chooser can open while picking an image')
      await chooser.element().dispatchEvent('cancel')
      await uploadFixtureImage('上传照片', '预览第 1 张装货照片')
      await uploadFixtureImage('上传磅单', '预览第 1 张装货磅单')
      await checkOverlayRemove('删除第 1 张装货照片')
      await checkOverlayRemove('删除第 1 张装货磅单')
      const submit = action('提交装货信息')
      await page.locator('#cargo-net-weight input').fill('0')
      await page.getByText('请输入大于 0 的净重。', { exact: true }).waitFor()
      if (!await submit.isDisabled()) throw new Error('Zero net weight enabled cargo submission')
      await page.locator('#cargo-net-weight input').fill('18.4')
      const gross = page.locator('#cargo-gross-weight input')
      const tare = page.locator('#cargo-tare-weight input')
      await gross.fill('12')
      await tare.fill('13')
      await page.getByText('毛重不得小于皮重。', { exact: true }).waitFor()
      if (!await submit.isDisabled()) throw new Error('Inconsistent gross and tare weights enabled cargo submission')
      const [grossBox, tareBox] = await Promise.all([gross.boundingBox(), tare.boundingBox()])
      const columns = await page.locator('.cargo-weight-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length)
      if (!grossBox || !tareBox || (columns > 1
        ? Math.abs(grossBox.y - tareBox.y) > 1
        : Math.abs(grossBox.x - tareBox.x) > 1 || tareBox.y < grossBox.y + grossBox.height)) {
        throw new Error('A weight error misaligned the weight inputs')
      }
      await gross.fill('')
      await tare.fill('')
      await submit.click()
      await action('录入发车信息').waitFor()
    })
    await step('lifecycle-departure', async () => {
      await action('录入发车信息').click()
      await checkOverlayRemove('删除第 1 张发车照片')
      const field = page.locator('#execution-odometer input')
      const odometer = await field.inputValue()
      const departureRpc = request => request.url().endsWith('/rest/v1/rpc/tms_record_waybill_departure')
      const submissions = []
      const recordSubmission = request => { if (departureRpc(request)) submissions.push(request) }
      await page.route('**/rest/v1/rpc/tms_record_waybill_departure', route =>
        route.fulfill({ status: 503, json: { message: 'Fixture: temporary execution failure' } }), { times: 1 })
      page.on('request', recordSubmission)
      try {
        await action('确认发车').click()
        await page.locator('.execution-footer').getByRole('alert').waitFor()
        if (await field.inputValue() !== odometer) throw new Error('Failed departure cleared the draft')
        await action('确认发车').click()
        const saved = action('已提交')
        await saved.waitFor()
        if (!await saved.isDisabled()) throw new Error('A completed departure can submit again before leaving the form')
        await saved.dispatchEvent('click')
        await action('到达打卡').waitFor()
        if (submissions.length !== 2) throw new Error(`Expected one failed departure and one successful retry, got ${submissions.length} requests`)
      } finally {
        page.off('request', recordSubmission)
      }
    })
    await step('lifecycle-unload-cargo', async () => {
      await action('到达打卡').click()
      await action('获取定位并打卡').click()
      await page.getByText('卸货打卡成功', { exact: true }).waitFor()
      await action('填写卸货信息').click()
      await action('提交卸货信息').click()
      await action('办理签收').waitFor()
    })
    await step('lifecycle-sign', async () => {
      await action('办理签收').click()
      await checkOverlayRemove('删除第 1 张签收回单')
      await checkOverlayRemove('删除第 1 张签字照片')
      await page.locator('#signature-signer input').fill('测试签收人')
      const track = action('确认签收')
      await track.click()
      await action('返回检查').click()
      await action('返回检查').waitFor({ state: 'hidden' })
      assert.equal(await page.locator('#signature-signer input').inputValue(), '测试签收人')
      await track.scrollIntoViewIfNeeded()
      const box = await track.boundingBox()
      const touch = await context.newCDPSession(page)
      async function slide(fraction) {
        for (let step = 0; step <= 10; step++) {
          const x = box.x + 26 + (box.width - 52) * fraction * step / 10
          await touch.send('Input.dispatchTouchEvent', {
            type: step ? 'touchMove' : 'touchStart',
            touchPoints: [{ x, y: box.y + box.height / 2 }],
          })
          await page.waitForTimeout(16)
        }
        if (fraction === 1) await page.screenshot({ path: resolve(output, 'signature-ready.png') })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      await page.screenshot({ path: resolve(output, 'signature-slide.png') })
      await slide(.55)
      await page.waitForTimeout(550)
      if (!await track.isEnabled() || await action('确定提交').isVisible()) throw new Error('A partial swipe must not submit or open confirmation')
      await slide(1)
      await touch.detach()
      await page.getByRole('dialog', { name: '签收已完成' }).waitFor()
      if (await page.getByText('签收成功', { exact: true }).isVisible()) throw new Error('A success toast must not obscure the next action dialog')
    })
    await step('lifecycle-return', async () => {
      await action('去录入').click()
      await action('确认回场').waitFor()
      await page.screenshot({ path: resolve(output, 'return-slide.png') })
      await action('确认回场').click()
      await action('返回检查').click()
      await action('确认回场').click()
      await action('确定提交').click()
      await page.locator('.route-card--detail').getByText('已完成', { exact: true }).waitFor()
    })
    await step('expense-resubmit', async () => {
      await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
      await action('修改并重新提交').click()
      await page.locator('#expense-amount input').fill('268.50')
      await action('重新提交').click()
      const record = page.locator('.expense-record').first()
      await record.getByText('审批中', { exact: true }).waitFor()
      await record.getByText('¥268.50', { exact: true }).waitFor()
    })
    await step('expense-create-submit', async () => {
      await action('新增费用').click()
      await action('选择费用项目').click()
      await page.getByRole('dialog', { name: '选择费用项目' }).locator('.mobile-select__option').first().click()
      await page.locator('#expense-amount input').fill('96.30')
      await uploadFixtureImage('添加费用凭证', '预览第 1 张费用凭证', page.getByRole('dialog', { name: '新增费用上报' }))
      await checkOverlayRemove('删除第 1 张费用凭证', page.getByRole('dialog', { name: '新增费用上报' }))
      await action('提交审批').click()
      const record = page.locator('.expense-record').filter({ hasText: 'BX20261116002' })
      await record.getByText('审批中', { exact: true }).waitFor()
      await record.getByText('¥96.30', { exact: true }).waitFor()
    })
  }

  if (phase === 'states' && process.env.TMS_AUDIT_STATE === 'no-proofs') {
    const completed = fixtureMode ? auditWaybills.completed : waybillId
    await visit('/pages/waybill/detail?id=' + encodeURIComponent(completed), detailReady)
    await step('detail-empty-proofs', async () => {
      await page.getByText('暂无运输单据', { exact: true }).waitFor()
      if (await page.getByRole('button', { name: '查看运输单据', exact: true }).count()) throw new Error('No proofs to view')
      if (await page.locator('.detail-info-row__value').getByText('--', { exact: true }).count()) throw new Error('Empty cargo field')
    })
  }

  if (phase === 'states' && process.env.TMS_AUDIT_STATE === 'retry') {
    await step('home-sync-error', () => page.getByRole('alert').filter({ hasText: '首页同步失败，请重试' }).waitFor())
    await step('home-sync-retry', async () => {
      await page.getByRole('button', { name: '重试', exact: true }).click()
      await page.getByRole('alert').filter({ hasText: '首页同步失败，请重试' }).waitFor({ state: 'hidden' })
      await page.locator('.task-card__button:not([disabled])').waitFor()
    })
  }

  if (phase === 'states' && process.env.TMS_AUDIT_STATE === 'empty') {
    await step('home-no-task', () => page.getByText('当前没有运输任务', { exact: true }).waitFor())
    await step('waybill-no-task', async () => {
      await page.getByRole('button', { name: '查看运单', exact: true }).click()
      await page.getByText('当前筛选下暂无任务', { exact: true }).waitFor()
    })
    await step('vehicle-not-bound', async () => {
      await page.locator('.bottom-nav__item[aria-label="我的"]').click()
      await page.getByText('暂无绑定车辆', { exact: true }).waitFor()
    })
    await step('expense-empty-history', async () => {
      await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
      await page.getByText('暂无费用上报', { exact: true }).waitFor()
    })
  }

  if (phase === 'all' || phase === 'navigation') {
  await visit('/pages/home/index', '.home-page__content')
  await step('home-current-task', () => page.locator('.route-card--task .route-card__open').click())
  await visit('/pages/home/index', '.home-page__content')
  await page.locator('.task-card__button:not([disabled])').waitFor({ state: 'visible', timeout: 15000 })
  await step('home-primary-action', async () => {
    await page.locator('.task-card__button').click()
    await page.waitForURL(/#\/pages\/waybill\/(detail|cargo-operation|execution-operation)/, { timeout: 10000 })
  })
  await visit('/pages/home/index', '.home-page__content')
  if (fixtureMode || await page.locator('.home-task-row').count()) {
    await step('home-pending-task', async () => {
      await page.locator('.home-task-row .route-card__open').first().click()
      await page.locator(detailReady).waitFor()
    })
    await visit('/pages/home/index', '.home-task-row')
    await step('home-all-tasks', async () => {
      await page.getByRole('button', { name: '全部运单', exact: true }).click()
      await page.waitForSelector(listReady)
    })
    await visit('/pages/home/index', '.home-page__content')
  }
  await step('home-settings', async () => {
    await page.getByRole('button', { name: '外观设置', exact: true }).click()
    await page.waitForURL(/#\/pages\/settings\/index/)
  })
  await step('settings-theme-persistence', async () => {
    const group = page.getByRole('group', { name: '主题色' })
    const original = await group.getByRole('button', { pressed: true }).getAttribute('aria-label')
    const colors = new Set()
    for (const [preset, name] of [['indigo', '经典靛蓝'], ['ocean', '海洋蓝'], ['forest', '青松绿']]) {
      const choice = group.getByRole('button', { name: new RegExp(name) })
      await choice.click()
      await group.getByRole('button', { name: new RegExp(name), pressed: true }).waitFor()
      await page.getByRole('button', { name: '返回上一页' }).click()
      const action = page.locator('.mobile-workspace.tms-theme-' + preset + ' .task-card__button')
      await action.waitFor()
      const color = await action.evaluate(el => {
        const style = getComputedStyle(el)
        return style.backgroundColor + ' ' + style.backgroundImage
      })
      if (colors.has(color)) throw new Error(name + ' did not change the visible home action')
      colors.add(color)
      await page.screenshot({ path: join(output, 'home-theme-' + preset + '.png') })
      await page.reload({ waitUntil: 'domcontentloaded' })
      await action.waitFor()
      await page.getByRole('button', { name: '外观设置', exact: true }).click()
      await group.getByRole('button', { name: new RegExp(name), pressed: true }).waitFor()
    }
    await group.getByRole('button', { name: original, exact: true }).click()
  })
  await visit('/pages/home/index', '.home-page__content')
  await step('home-navigation', () => page.locator('.route-card__nav').first().click())
  for (const [label, destination] of [
    ['我的', 'mine'],
    ['运单', 'waybill'],
    ['任务', 'home'],
  ]) {
    await step(`bottom-nav-${destination}`, async () => {
      await page.locator(`.bottom-nav__item[aria-label="${label}"]`).click()
      await page.waitForURL(new RegExp(`#\\/pages\\/${destination}\\/index`), { timeout: 10000 })
    })
  }

  await visit('/pages/waybill/index', listReady)
  for (const group of ['待接单', '进行中', '已完成', '全部']) {
    await step(`waybill-filter-${group}`, async () => {
      await page.getByRole('group', { name: '运单状态筛选' }).getByRole('button', { name: group, exact: true }).click()
      await page.getByRole('group', { name: '运单状态筛选' }).getByRole('button', { name: group, exact: true, pressed: true }).waitFor()
      await page.waitForSelector(listReady, { timeout: 20000 })
    })
  }
  await step('waybill-refresh', async () => {
    await page.waitForFunction(() => !document.querySelector('.driver-stack[aria-busy="true"]'))
    const request = page.waitForRequest(item => item.url().includes('tms_list_driver_mobile_waybills'))
    await pullDown()
    await request
    await page.waitForSelector(listReady, { timeout: 20000 })
  })
  await step('waybill-card-open', () => page.locator('.route-card--list .route-card__open').first().click())
  await visit('/pages/waybill/index', listReady)
  await step('waybill-expense-open', () => page.getByRole('button', { name: /^上报运单 .+ 的费用$/ }).first().click())
  }

  if (phase === 'all' || phase === 'detail') {
  const detailUrl = `/pages/waybill/detail?id=${encodeURIComponent(waybillId)}`
  await visit(detailUrl, detailReady)
  const openProof = async (control) => {
    await control.click()
    await page.getByRole('dialog', { name: '预览运输单据', exact: true }).waitFor({ state: 'visible' })
  }
  const detailControls = await page.evaluate(() =>
    ['.detail-actions .detail-operation', '.route-card--detail .driver-inline', '[aria-label$="张运输单据"]', '.route-card__nav']
      .map(selector => {
        const element = document.querySelector(selector)
        if (!element) return { selector, found: false }
        const rect = element.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        return {
          selector,
          found: true,
          tag: element.tagName,
          html: element.outerHTML.slice(0, 750),
          disabled: element.hasAttribute('disabled'),
          pointerEvents: getComputedStyle(element).pointerEvents,
          hitTag: hit?.tagName,
          hitClass: hit?.className,
        }
      }),
  )
  await writeFile(join(output, 'detail-controls.json'), JSON.stringify(detailControls, null, 2))
  await step('detail-trajectory-tab', () => page.getByRole('button', { name: '轨迹定位', exact: true }).click(), { delay: 900 })
  await step('detail-tracking-tab', () => page.getByRole('button', { name: '运单跟踪', exact: true }).click())
  await step('detail-first-proof', () => openProof(page.locator(detailProof).first()))
  await visit(detailUrl, detailProof)
  await step('detail-last-proof', () => openProof(page.locator(detailProof).last()))
  await visit(detailUrl, detailReady)
  await step('detail-receipt-action', async () => {
    const receipt = page.getByRole('button', { name: '查看运输单据', exact: true })
    await openProof(await receipt.isVisible() ? receipt : page.locator(detailProof).first())
  })
  await visit(detailUrl, detailReady)
  await step('detail-expense-action', async () => {
    await page.getByRole('button', { name: '费用上报', exact: true }).click()
    await page.waitForURL(/#\/pages\/waybill\/expense/, { timeout: 10000 })
  })
  await visit('/pages/home/index', '.route-card--task .route-card__open')
  await page.locator('.route-card--task .route-card__open').click()
  await page.locator(detailReady).waitFor()
  await step('detail-back', async () => {
    await page.locator('.top-bar__icon[aria-label="返回上一页"]').click()
    await page.waitForURL(/#\/pages\/home\/index/, { timeout: 10000 })
  })
  await visit(detailUrl, detailReady)
  await step('detail-navigation', async () => {
    await page.locator('.route-card__nav button, .route-card__nav uni-button').click()
    await page.waitForFunction(() => window.__auditNavigationCount === 1)
  })
  const phonePage = await context.newPage()
  try {
    await phonePage.goto(new URL(`#${detailUrl}`, base).href, { waitUntil: 'domcontentloaded' })
    await phonePage.locator(detailReady).waitFor()
    const interceptsPhone = await phonePage.evaluate(() => {
      if (typeof window.uni?.addInterceptor !== 'function') return false
      window.__auditPhoneCalls = 0
      window.uni.addInterceptor('makePhoneCall', { invoke() { window.__auditPhoneCalls += 1; return false } })
      return true
    })
    for (const [station, count, label] of [['origin', 1, '拨打发货站电话'], ['destination', 2, '拨打到货站电话']]) {
      await step(`detail-phone-${station}${interceptsPhone ? '' : '-control'}`, async () => {
        const control = phonePage.getByRole('button', { name: label, exact: true })
        await control.waitFor({ state: 'visible' })
        const rect = await control.boundingBox()
        if (!rect || rect.width < 44 || rect.height < 44 || !(await control.isEnabled())) {
          throw new Error(`Phone control ${station} must be enabled with a 44px hit area`)
        }
        // A standalone H5 bundle may not expose the interceptor. Do not hand a tel: URL to the OS.
        if (!interceptsPhone) return
        await control.click()
        await phonePage.waitForFunction(expected => window.__auditPhoneCalls === expected, count, { timeout: 6000 })
      })
    }
  } finally {
    await phonePage.close()
  }
  }

  if (phase === 'all' || phase === 'forms') {
  for (const mode of ['loading', 'unloading']) {
    for (const kind of ['照片', '磅单']) {
      await visit(`/pages/waybill/cargo-operation?id=${encodeURIComponent(waybillId)}&type=${mode}`, '.operation-page__content')
      await step(`cargo-${mode}-preview-${kind}`, () => page.locator(`uni-button[aria-label*="${kind}"]`).first().click())
    }
  }

  for (const action of ['departure', 'completion']) {
    await visit(`/pages/waybill/execution-operation?id=${encodeURIComponent(waybillId)}&action=${action}`, '.execution-page__content')
    const dateTrigger = page.locator('#execution-time')
    const dateValue = dateTrigger.locator('.mobile-picker-trigger__value')
    const timePicker = page.getByRole('dialog', { name: (await dateTrigger.getAttribute('aria-label')) ?? '', exact: true })
    const dateBefore = await dateValue.innerText()
    await step(`execution-${action}-date-picker`, async () => {
      const dock = await page.locator('.execution-footer').evaluate(element => {
        const footer = element.getBoundingClientRect()
        const workspace = element.closest('.mobile-workspace--sticky-dock').getBoundingClientRect()
        return { footer: footer.width, workspace: workspace.width, offset: Math.abs(footer.left - workspace.left) }
      })
      if (Math.abs(dock.footer - dock.workspace) > 1 || dock.offset > 1) throw new Error(`The submission dock must span the workspace: ${JSON.stringify(dock)}`)
      const dateRect = await dateTrigger.boundingBox()
      const odometerRect = await page.locator('#execution-odometer').boundingBox()
      if (!dateRect || !odometerRect || dateRect.height < 44 ||
          Math.abs(dateRect.height - odometerRect.height) > 1 || Math.abs(dateRect.x - odometerRect.x) > 1) {
        throw new Error(`Date and odometer controls do not align: ${JSON.stringify({ dateRect, odometerRect })}`)
      }
      await dateTrigger.press('Enter')
      await timePicker.waitFor()
    })
    await step(`execution-${action}-date-confirm`, async () => {
      await timePicker.getByRole('button', { name: '确定', exact: true }).click()
      await timePicker.waitFor({ state: 'hidden' })
      const dateAfter = await dateValue.innerText()
      if (dateBefore !== dateAfter) throw new Error(`Date changed without editing: ${dateBefore} -> ${dateAfter}`)
      await page.waitForFunction(() => document.activeElement?.id === 'execution-time')
    })
    await visit(`/pages/waybill/execution-operation?id=${encodeURIComponent(waybillId)}&action=${action}`, '.execution-page__content')
    await step(`execution-${action}-preview`, () => page.locator('.tms-evidence-preview').first().click())
    await visit(`/pages/waybill/execution-operation?id=${encodeURIComponent(waybillId)}&action=${action}`, '.execution-page__content')
    await step(`execution-${action}-remove`, async () => {
      const remove = page.locator('.tms-evidence-remove').first()
      await remove.click()
      await remove.waitFor({ state: 'hidden' })
    })
    await step(`execution-${action}-required-validation`, async () => {
      const footer = page.locator('.execution-footer')
      const name = action === 'departure' ? '确认发车' : '确认回场'
      const submit = footer.getByRole('button', { name, exact: true })
        .or(footer.getByRole('slider', { name, exact: true }))
      await submit.waitFor({ state: 'visible' })
      if (!(await submit.isDisabled())) throw new Error('Execution submit must stay disabled without photos')
    })
  }

  await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
  await step('expense-history-proof', () => page.locator('.expense-record__proofs uni-button').first().click())
  await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
  await step('expense-open-sheet', async () => {
    await page.locator('.expense-footer uni-button').click()
    await page.getByRole('dialog', { name: '新增费用上报', exact: true }).waitFor({ timeout: 10000 })
  })
  await step('expense-category-picker', () => page.getByRole('button', { name: '选择费用项目', exact: true }).click())
  await step('expense-category-confirm', async () => {
    await page.getByRole('dialog', { name: '选择费用项目', exact: true }).locator('.mobile-select__option').first().click()
    const value = await page.locator('.expense-field__picker .mobile-select__control').innerText()
    if (!value || value.includes('请选择')) throw new Error(`Expense category was not selected: ${value}`)
  })
  await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
  await page.locator('.expense-footer uni-button').click()
  const expenseDate = page.locator('#expense-date')
  const expenseDateValue = expenseDate.locator('.mobile-picker-trigger__value')
  const expenseCalendar = page.getByRole('dialog', { name: '选择费用发生日期', exact: true })
  await step('expense-date-picker', () => expenseDate.press('Space'))
  await step('expense-date-confirm', async () => {
    const before = await expenseDateValue.innerText()
    await expenseCalendar.getByRole('button', { name: '确定', exact: true }).click()
    await expenseCalendar.waitFor({ state: 'hidden' })
    const after = await expenseDateValue.innerText()
    if (before !== after) throw new Error(`Unchanged calendar selection modified the date: ${before} -> ${after}`)
    await page.waitForFunction(() => document.activeElement?.id === 'expense-date')
  })
  await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
  await page.locator('.expense-footer uni-button').click()
  await step('expense-payment-picker', async () => {
    await page.getByRole('button', { name: '选择支付方式', exact: true }).click()
  }, { delay: 1200 })
  await step('expense-payment-confirm', async () => {
    await page.getByRole('dialog', { name: '选择支付方式', exact: true }).locator('.mobile-select__option').first().click()
    const value = await page.locator('.expense-field__compact-picker .mobile-select__control').innerText()
    if (!value.trim() || value.includes('选填')) throw new Error(`Payment method was not selected: ${value}`)
  })
  await step('expense-keep-changes', async () => {
    const amount = page.locator('#expense-amount input')
    await amount.fill('87.65')
    await page.getByRole('button', { name: '关闭费用上报', exact: true }).click()
    await page.getByRole('button', { name: '继续编辑', exact: true }).click()
    if (await amount.inputValue() !== '87.65') throw new Error('Expense amount lost after cancel')
  })
  await step('expense-discard-changes', async () => {
    await page.getByRole('button', { name: '关闭费用上报', exact: true }).click()
    await page.getByRole('button', { name: '放弃修改', exact: true }).click()
    await page.getByRole('dialog', { name: '新增费用上报', exact: true }).waitFor({ state: 'hidden' })
  })
  await visit(`/pages/waybill/expense?id=${encodeURIComponent(waybillId)}`, '.expense-page__content')
  await page.locator('.expense-footer uni-button').click()
  await step('expense-sheet-close', async () => {
    if (await page.locator('#expense-amount input').inputValue()) throw new Error('Discarded amount retained')
    await page.getByRole('button', { name: '关闭费用上报', exact: true }).click()
    await page.getByRole('dialog', { name: '新增费用上报', exact: true }).waitFor({ state: 'hidden' })
  })

  for (const document of ['行驶证', '运输证']) {
    await visit('/pages/vehicle/index', '.vehicle-card')
    await step(`vehicle-preview-${document}`, async () => {
      await page.getByRole('button', { name: '预览' + document, exact: true }).click()
      await page.locator('dialog[open] .mobile-image-viewer__loaded').waitFor()
    })
  }
  }

  if (phase === 'all' || phase === 'forms' || phase === 'mine') {
  if (fixtureMode) await step('tab-header-consistency', async () => {
    const headers = []
    for (const [tab, title] of [['home', '任务'], ['waybill', '运单'], ['mine', '我的']]) {
      await visit(`/pages/${tab}/index`, '.top-bar__title')
      assert.equal(await page.locator('.top-bar__title:visible').last().innerText(), title)
      headers.push(await page.locator('.top-bar__title:visible').last().evaluate(el => {
        const { fontSize, fontWeight, lineHeight } = getComputedStyle(el)
        const { left, top } = el.getBoundingClientRect()
        return { fontSize, fontWeight, lineHeight, left, top }
      }))
    }
    const [home, tasks, mine] = headers
    assert.deepEqual(mine, tasks)
    // The home header also carries the driver's identity under the title.
    assert.deepEqual({ ...home, top: tasks.top }, tasks)
    assert.ok(Math.abs(home.top - tasks.top) <= 2)
  })
  await visit('/pages/mine/index', '.mine-page__content')
  await step('mine-service-groups', async () => {
    const groups = await page.locator('.mine-service-group').evaluateAll(sections => sections.map(section => ({
      title: section.querySelector('[role="heading"]')?.textContent,
      rows: Array.from(section.querySelectorAll('.mobile-row'), row => row.getAttribute('aria-label')),
    })))
    assert.deepEqual(groups, [
      { title: '提送货预约', rows: ['提货预约', '送货预约'] },
      { title: '运输服务', rows: ['异常报备', '在途费用', '过磅记录', '电子回单'] },
      { title: '司机服务', rows: ['司机认证', '联系车队', '使用说明'] },
    ])
  })
  await step('mine-refresh', async () => {
    assert.equal(await page.locator('.top-bar__icon--trailing:visible').count(), 0)
    const request = page.waitForRequest(item => item.url().includes('tms_get_driver_mobile_profile'))
    await pullDown()
    await request
  }, { delay: 1200 })
  await step('mine-help-open', async () => {
    await page.getByRole('button', { name: '使用说明', exact: true }).click()
    await page.locator('.mine-help__panel').waitFor({ state: 'visible' })
  })
  await step('mine-help-close', () => page.locator('.mine-help__done').click())
  const regularViewport = page.viewportSize()
  await page.setViewportSize({ width: 320, height: 320 })
  await step('mine-help-short-screen', async () => {
    await page.getByRole('button', { name: '使用说明', exact: true }).click()
    const help = page.getByRole('dialog', { name: '使用说明', exact: true })
    await help.waitFor()
    await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => undefined))))
    const done = await help.locator('.mine-help__done').boundingBox()
    if (!done || done.y < 0 || done.y + done.height > 320) throw new Error('Help action must remain visible on a short screen')
    const body = help.locator('.mobile-sheet__body')
    await body.hover()
    await page.mouse.wheel(0, 1000)
    await page.waitForFunction(() => {
      const body = document.querySelector('[role="dialog"][aria-label="使用说明"] .mobile-sheet__body')?.getBoundingClientRect()
      const last = document.querySelector('.mine-help__steps > :last-child')?.getBoundingClientRect()
      return body && last && last.bottom <= body.bottom + 1 && last.bottom > body.top
    })
    await help.locator('.mine-help__done').click()
    await help.waitFor({ state: 'hidden' })
  })
  await page.setViewportSize(regularViewport)
  await step('mine-expenses', async () => {
      await page.getByRole('button', { name: '在途费用', exact: true }).click()
    await page.waitForURL(/index\?service=expense/)
    await page.getByRole('button', { name: /运单号 YD20261116001/ }).click()
    await page.waitForURL(/#\/pages\/waybill\/expense/, { timeout: 15000 })
  })
  await visit('/pages/mine/index', '.mine-page__content')
  await step('mine-receipts', async () => {
    await page.getByRole('button', { name: '电子回单', exact: true }).click()
    await page.waitForURL(/#\/pages\/waybill\/index\?group=completed/, { timeout: 10000 })
    await page.locator(listReady).first().waitFor({ state: 'visible', timeout: 15000 })
  })
  await visit('/pages/mine/index', '.mine-page__content')
  const contactPage = await context.newPage()
  try {
    await contactPage.goto(new URL('#/pages/mine/index', base).href, { waitUntil: 'domcontentloaded' })
    await contactPage.getByRole('button', { name: '联系车队', exact: true }).waitFor({ timeout: 15000 })
    await step('mine-contact-carrier', () => contactPage.getByRole('button', { name: '联系车队', exact: true }).click())
    await contactPage.screenshot({ path: join(output, 'mine-contact-carrier.png') })
  } finally {
    await contactPage.close()
  }
  const logoutButton = page.getByRole('button', { name: '退出登录', exact: true }).first()
  const logoutDialog = page.getByRole('alertdialog', { name: '退出登录' })
  const cancelLogout = logoutDialog.getByRole('button', { name: '取消', exact: true })
  await step('mine-logout-dialog', async () => {
    await logoutButton.focus()
    await logoutButton.press('Enter')
    await logoutDialog.waitFor({ state: 'visible' })
    const alignment = await logoutButton.evaluate(element => {
      const action = element.getBoundingClientRect()
      const label = element.firstElementChild.getBoundingClientRect()
      return Math.abs(action.x + action.width / 2 - label.x - label.width / 2)
    })
    if (alignment > 1) throw new Error('Logout row text must be centered')
  })
  await step('mine-logout-cancel', async () => {
    if (!(await cancelLogout.evaluate(element => document.activeElement === element))) throw new Error('Cancel should receive initial focus')
    await cancelLogout.click()
    await logoutDialog.waitFor({ state: 'hidden' })
  })
  await step('mine-logout-escape', async () => {
    await logoutButton.press('Enter')
    await logoutDialog.waitFor({ state: 'visible' })
    await cancelLogout.focus()
    const confirm = logoutDialog.getByRole('button', { name: '退出登录', exact: true })
    await page.keyboard.press('Shift+Tab')
    if (!(await confirm.evaluate(element => document.activeElement === element))) throw new Error('Shift+Tab must wrap to confirm')
    await page.keyboard.press('Tab')
    if (!(await cancelLogout.evaluate(element => document.activeElement === element))) throw new Error('Tab must wrap to cancel')
    await page.keyboard.press('Escape')
    await logoutDialog.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('mobile-row--danger'))
  })
  await step('mine-logout-confirm', async () => {
    await logoutButton.click()
    await logoutDialog.getByRole('button', { name: '退出登录', exact: true }).click()
    await page.locator('.login-form').waitFor({ state: 'visible', timeout: 10000 })
  })
  }
} finally {
  await writeFile(join(output, `${phase}-audit.json`), JSON.stringify({ results, dialogs, pageErrors }, null, 2))
  await browser.close()
  if (pageErrors.length || results.some(result => result.error || (result.layout && result.layout.documentWidth > result.layout.width))) process.exitCode = 1
}
