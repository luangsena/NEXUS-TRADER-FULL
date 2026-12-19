import { extractChartFromImageData } from './lib/engine/vision'
import { recognizeVisualIndicatorsFromPixels } from './lib/engine/colorRecognition'

type RGBA = [number, number, number, number]
function setPx(buf: Uint8ClampedArray, w: number, h: number, x: number, y: number, c: RGBA) {
  const xi = Math.round(x), yi = Math.round(y)
  if (xi < 0 || yi < 0 || xi >= w || yi >= h) return
  const i = (yi * w + xi) * 4
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = c[3]
}
function drawLine(buf: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, x1: number, y1: number, c: RGBA, thickness = 2) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    for (let dx = -thickness; dx <= thickness; dx++) {
      for (let dy = -thickness; dy <= thickness; dy++) {
        if (Math.abs(dx) + Math.abs(dy) <= thickness) setPx(buf, w, h, x + dx, y + dy, c)
      }
    }
  }
}
function drawRect(buf: Uint8ClampedArray, w: number, h: number, x: number, y: number, rw: number, rh: number, c: RGBA) {
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(h, Math.ceil(y + rh)); yy++) {
    for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(w, Math.ceil(x + rw)); xx++) {
      setPx(buf, w, h, xx, yy, c)
    }
  }
}
function makeSyntheticChart() {
  const width = 1200
  const height = 800
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) { data[i * 4] = 14; data[i * 4 + 1] = 16; data[i * 4 + 2] = 24; data[i * 4 + 3] = 255 }
  const chart = { x: 60, y: 60, w: 980, h: 460 }
  const rsiPanel = { x: 60, y: 570, w: 980, h: 150 }
  const candleW = 12
  for (let gx = chart.x; gx < chart.x + chart.w; gx += 60) for (let gy = chart.y; gy < chart.y + chart.h; gy += 4) setPx(data, width, height, gx, gy, [40, 45, 55, 255])
  for (let gy = chart.y; gy < chart.y + chart.h; gy += 50) for (let gx = chart.x; gx < chart.x + chart.w; gx += 4) setPx(data, width, height, gx, gy, [40, 45, 55, 255])
  const closes: number[] = []
  let price = 260
  const yOf = (p: number) => chart.y + (340 - p) * (chart.h / 180)
  for (let i = 0; i < 70; i++) {
    const open = price
    const drift = i < 45 ? 3.0 : -1.5
    const close = open + drift + Math.sin(i / 3) * 1.2
    const high = Math.max(open, close) + 4
    const low = Math.min(open, close) - 4
    closes.push(close)
    const x = chart.x + 30 + i * 13
    const oY = yOf(open), cY = yOf(close), hY = yOf(high), lY = yOf(low)
    const color: RGBA = close >= open ? [0, 200, 120, 255] : [255, 70, 70, 255]
    drawLine(data, width, height, x + candleW / 2, hY, x + candleW / 2, lY, color, 2)
    const top = Math.min(oY, cY)
    const bot = Math.max(oY, cY)
    drawRect(data, width, height, x, top, candleW, Math.max(6, bot - top), color)
    price = close
  }
  for (let i = 1; i < closes.length; i++) {
    const x0 = chart.x + 30 + (i - 1) * 13 + candleW / 2
    const x1 = chart.x + 30 + i * 13 + candleW / 2
    const ema = (period: number, idx: number) => {
      const slice = closes.slice(Math.max(0, idx - period + 1), idx + 1)
      return slice.reduce((a, b) => a + b, 0) / slice.length
    }
    drawLine(data, width, height, x0, yOf(ema(100, i - 1)), x1, yOf(ema(100, i)), [255, 140, 0, 255], 2)
    drawLine(data, width, height, x0, yOf(ema(50, i - 1)), x1, yOf(ema(50, i)), [0, 191, 255, 255], 2)
    drawLine(data, width, height, x0, yOf(ema(20, i - 1)), x1, yOf(ema(20, i)), [255, 215, 0, 255], 2)
  }
  for (let i = 20; i < closes.length; i++) {
    const x0 = chart.x + 30 + (i - 1) * 13 + candleW / 2
    const x1 = chart.x + 30 + i * 13 + candleW / 2
    const s0 = closes.slice(i - 20, i)
    const s1 = closes.slice(i - 19, i + 1)
    const m0 = s0.reduce((a, b) => a + b, 0) / s0.length
    const m1 = s1.reduce((a, b) => a + b, 0) / s1.length
    const sd0 = Math.sqrt(s0.reduce((a, b) => a + (b - m0) ** 2, 0) / s0.length)
    const sd1 = Math.sqrt(s1.reduce((a, b) => a + (b - m1) ** 2, 0) / s1.length)
    drawLine(data, width, height, x0, yOf(m0 + 2.8 * sd0), x1, yOf(m1 + 2.8 * sd1), [0, 229, 255, 255], 2)
    drawLine(data, width, height, x0, yOf(m0), x1, yOf(m1), [160, 160, 160, 255], 2)
    drawLine(data, width, height, x0, yOf(m0 - 2.8 * sd0), x1, yOf(m1 - 2.8 * sd1), [0, 229, 255, 255], 2)
  }
  drawRect(data, width, height, rsiPanel.x, rsiPanel.y, rsiPanel.w, rsiPanel.h, [18, 20, 30, 255])
  const rsiY = (v: number) => rsiPanel.y + (1 - v / 100) * rsiPanel.h
  drawLine(data, width, height, rsiPanel.x, rsiY(70), rsiPanel.x + rsiPanel.w, rsiY(70), [255, 82, 82, 255], 2)
  drawLine(data, width, height, rsiPanel.x, rsiY(30), rsiPanel.x + rsiPanel.w, rsiY(30), [0, 200, 83, 255], 2)
  for (let i = 1; i < closes.length; i++) {
    const x0 = rsiPanel.x + 30 + (i - 1) * 13 + candleW / 2
    const x1 = rsiPanel.x + 30 + i * 13 + candleW / 2
    const v0 = 48 + 20 * Math.sin(i / 6) + (i > 45 ? -12 : 8)
    const v1 = 48 + 20 * Math.sin((i + 1) / 6) + ((i + 1) > 45 ? -12 : 8)
    drawLine(data, width, height, x0, rsiY(v0), x1, rsiY(v1), [192, 132, 252, 255], 2)
  }
  return { width, height, data }
}

const { width, height, data } = makeSyntheticChart()
const ex = extractChartFromImageData(width, height, data)
console.log('extraction', ex.candles.length, ex.chartArea, 'price', ex.priceMin, ex.priceMax)
let count = 0
for (const x of [0, 30, 40, 54, 60, 80, 100]) {
  for (const y of [0, 20, 40, 60, 80, 100]) {
    for (const w of [900, 950, 980, 1000, 1050, 1100, 1160]) {
      for (const h of [300, 340, 380, 420, 460, 500, 540, 580, 620, 660]) {
        const area = { x, y, width: w, height: h }
        const rec = recognizeVisualIndicatorsFromPixels(width, height, data, { ...ex, chartArea: area })
        const st = (id: string) => rec.indicators.find(i => i.indicator === id)?.status ?? '-'
        const ok = ['EMA20', 'EMA50', 'EMA100'].every(id => ['IDENTIFICADO', 'PARCIAL'].includes(st(id)))
          && ['BB_UPPER', 'BB_MIDDLE', 'BB_LOWER'].every(id => ['IDENTIFICADO', 'PARCIAL'].includes(st(id)))
          && ['RSI', 'RSI_OB', 'RSI_OS'].every(id => ['IDENTIFICADO', 'PARCIAL'].includes(st(id)))
        if (ok) { count++; if (count <= 25) console.log('ALL OK', JSON.stringify(area), 'BB', st('BB_UPPER'), st('BB_MIDDLE'), st('BB_LOWER'), 'RSI', st('RSI'), st('RSI_OB'), st('RSI_OS')) }
      }
    }
  }
}
console.log('total ok areas', count)
