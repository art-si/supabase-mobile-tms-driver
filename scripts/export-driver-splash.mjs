// Native launch windows display a static resource before the first app frame.
// Compile the H5 mark with its 12/64 corner radius, preserving the system launcher layers.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const mark = new URL('../src/static/brand/driver-mark.png', import.meta.url)
const target = new URL('../harmony-configs/AppScope/resources/base/media/startIcon.png', import.meta.url)
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome', timeout: 300_000, args: ['--disable-gpu']
})
try {
  const page = await browser.newPage()
  const bytes = await page.evaluate(async source => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + source
    await image.decode()
    const canvas = document.createElement('canvas')
    const size = 256
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.roundRect(0, 0, size, size, size * 12 / 64)
    ctx.clip()
    ctx.drawImage(image, 0, 0, size, size)
    const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3]
    for (const x of [0, size - 1]) {
      for (const y of [0, size - 1]) {
        if (alpha(x, y) !== 0) throw Error('Square launch corner')
      }
      if (alpha(x, size / 2) !== 255 || alpha(size / 2, x) !== 255) throw Error('Unexpected padding')
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, readFileSync(mark).toString('base64'))
  const compiled = Buffer.from(bytes, 'base64')
  if (process.argv.includes('--check')) {
    if (!readFileSync(target).equals(compiled)) throw Error('Regenerate driver startIcon.png')
  } else {
    writeFileSync(target, compiled)
  }
} finally {
  await browser.close()
}
