// @ts-nocheck
import fs from 'node:fs'
import path from 'node:path'
import { extractChartFromImageData } from './lib/engine/vision'
import { recognizeVisualIndicatorsFromPixels } from './lib/engine/colorRecognition'
import { analyzeChartFromExtraction } from './lib/engine/index'

const manifestPath = path.resolve(process.cwd(), 'test-charts/_rgba/manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const item = manifest.find((m: any) => m.file === '03_range_lateral.png')
const rgba = fs.readFileSync(item.rgbaPath)
const data = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength)
const extraction = extractChartFromImageData(item.width, item.height, data)
const visualRecognition = recognizeVisualIndicatorsFromPixels(item.width, item.height, data, extraction)
console.log('area', extraction.chartArea, 'candles', extraction.candles.length, 'quality', extraction.qualityScore, 'issues', extraction.qualityIssues, 'meta', extraction.visionMeta)
console.log('platform', visualRecognition.platformUsed, visualRecognition.status, visualRecognition.indicators.filter((i:any)=>i.status!=='NAO_IDENTIFICADO').map((i:any)=>`${i.indicator}:${i.status}`).join(','))
const last = extraction.candles.slice(-4)
for (const c of last) console.log('candle', c.index, c.color, 'o', c.open.toFixed(4), 'h', c.high.toFixed(4), 'l', c.low.toFixed(4), 'c', c.close.toFixed(4), 'body', c.body.toFixed(4), 'upW', c.upperWick.toFixed(4), 'loW', c.lowerWick.toFixed(4), 'forming', c.possiblyForming)
const result = await analyzeChartFromExtraction({
  extraction,
  visualRecognition,
  candles: extraction.candles,
  options: { executionProfile: 'completo', riskProfile: 'conservador', recognitionMode: 'hybrid' },
  analysisTime: new Date('2026-12-04T12:00:00-03:00'),
  inputMeta: { imageHash: item.file, fileName: item.file },
})
console.log('direction', result.direction, 'consensus', result.consensus.direction, 'setup', result.consensus.setupQuality, 'blocked', result.consensus.blocked)
console.log('proj', result.nextCandleProjection?.direction, result.nextCandleProjection?.bias, result.nextCandleProjection?.confidence, result.nextCandleProjection?.triggerLabel, result.nextCandleProjection?.trendProbable)
console.log('reasons', result.consensus.reasons)
console.log('blocks', result.consensus.blockReasons)
console.log('projReasoning', result.nextCandleProjection?.reasoning)
console.log('emaAlign', JSON.stringify(visualRecognition.emaAlignment)); console.log('structure', JSON.stringify(result.specialists.find((s:any)=>s.id==='structure')?.meta)); console.log('specialists', result.specialists.map((s:any)=>`${s.id}:${s.status}:${s.direction}:${Math.round(s.technicalConfidence)}`).join(' | '))

