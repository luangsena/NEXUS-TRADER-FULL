// @ts-nocheck
import fs from 'node:fs'
import path from 'node:path'
import { extractChartFromImageData } from './lib/engine/vision'
import { recognizeVisualIndicatorsFromPixels } from './lib/engine/colorRecognition'
import { analyzeChartFromExtraction } from './lib/engine/index'

async function main() {
  const manifestPath = path.resolve(process.cwd(), 'test-charts/_rgba/manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  for (const item of manifest) {
    const rgba = fs.readFileSync(item.rgbaPath)
    const data = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength)
    const extraction = extractChartFromImageData(item.width, item.height, data)
    const visualRecognition = recognizeVisualIndicatorsFromPixels(item.width, item.height, data, extraction)
    const result = await analyzeChartFromExtraction({
      extraction, visualRecognition, candles: extraction.candles,
      options: { executionProfile: 'completo', riskProfile: 'conservador', recognitionMode: 'hybrid' },
      analysisTime: new Date('2026-12-04T12:00:00-03:00'),
      inputMeta: { imageHash: item.file, fileName: item.file },
    })
    const p = result.nextCandleProjection
    const st = result.specialists.find((s) => s.id === 'structure')
    const nc = result.specialists.find((s) => s.id === 'nextCandle')
    const figs = ((st?.meta as any)?.chartFigures ?? []).map((f) => `${f.name}:${f.direction}:${f.confirmed}`)
    const ind = visualRecognition.indicators.filter((i) => i.status !== 'NAO_IDENTIFICADO').map((i) => `${i.indicator || i.name}:${i.status}`)
    console.log(JSON.stringify({
      file: item.file, dir: result.direction, n: extraction.candles.length, q: extraction.qualityScore,
      blocked: result.consensus.blocked, sq: result.consensus.setupQuality,
      ncDir: nc?.direction, ncConf: nc?.technicalConfidence,
      pDir: p?.direction, pBias: p?.bias, pConf: p?.confidence, pTrig: p?.triggerConfirmed,
      trigger: p?.triggerLabel, trend: p?.trendProbable,
      status: visualRecognition.status,
      ind,
      ema: visualRecognition.emaAlignment,
      bb: visualRecognition.bollingerVisual,
      rsi: visualRecognition.rsiVisual.position,
      figs,
      loc: p?.locationConfluence,
      indc: p?.indicatorConfluence,
      blockReasons: result.consensus.blockReasons.slice(0, 2),
    }))
  }
}
main().catch((e) => { console.error(e); process.exit(1) })
