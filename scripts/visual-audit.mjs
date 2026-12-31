import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveMobileProRoot } from 'supabase-mobile-pro/scripts/consumer.mjs'

const app = resolve(import.meta.dirname, '..')
const checker = resolve(resolveMobileProRoot(app), 'packages/mobile-core/testing/live-account.mjs')
if (!existsSync(checker)) throw new Error('请设置 MOBILE_PRO_ROOT 指向含真实账号验收工具的 Pro 检出。')
const { checkLiveAccount } = await import(pathToFileURL(checker).href)

const mode = process.argv[2]
if (mode && !['--expense', '--signature'].includes(mode)) throw new Error('请选择 --expense 或 --signature。')
if (mode) console.log(mode === '--expense' ? '请在真实运单中打开费用表单。' : '请在真实运单中打开签收表单。')
else console.log('请在司机端打开首页。')
await checkLiveAccount({
  readPath: '/rest/v1/rpc/' + (mode === '--expense' ? 'tms_get_driver_waybill_expense_context' :
    mode === '--signature' ? 'tms_get_driver_mobile_waybill' : 'tms_list_driver_mobile_waybills'),
  async inspect({ waitVisible, bounds }) {
    if (!mode) {
      await waitVisible('.home-page__content')
      return
    }
    if (mode === '--signature') {
      await waitVisible('#signature-time')
      const date = await bounds('#signature-time')
      const signer = await bounds('#signature-signer')
      const close = await bounds('[aria-label="关闭签收确认"]')
      assert.ok(date && signer && Math.abs(date.height - signer.height) <= 1, '签收字段高度未对齐')
      assert.ok(close && Math.min(close.width, close.height) >= 44, '关闭按钮触控面积不足')
      return
    }
    await waitVisible('#expense-date')
    const date = await bounds('#expense-date')
    const amount = await bounds('#expense-amount')
    assert.ok(date && amount && Math.min(date.height, amount.height) >= 44, '日期或金额触控面积不足')
    const sameRow = Math.abs(date.y - amount.y) <= 1 && date.x >= amount.x + amount.width
    const stacked = date.y >= amount.y + amount.height && Math.abs(date.x - amount.x) <= 1 && Math.abs(date.width - amount.width) <= 1
    assert.ok(Math.abs(date.height - amount.height) <= 1 && (sameRow || stacked), '费用字段未对齐')
  }
})
