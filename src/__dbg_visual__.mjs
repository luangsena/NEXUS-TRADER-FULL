// src/lib/engine/utils.ts
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// src/lib/engine/vision.ts
function classifyCandlePixel(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 55) return 0;
  const d = max - min;
  if (d === 0) return 0;
  const s = d / max;
  if (s < 0.24) return 0;
  let h;
  if (max === r) h = (g - b) / d % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  if (h >= 92 && h <= 170 && s >= 0.26 && g > r + 10 && g > b + 6) return 1;
  if ((h >= 344 || h <= 15) && s >= 0.28 && r > g + 14 && r > b + 14) return 2;
  return 0;
}
function detectIqOptionLayout(classified, width2, height2) {
  const startX = Math.floor(width2 * 0.7);
  const minRun = Math.floor(height2 * 0.085);
  const cols = [];
  for (let x = startX; x < width2; x++) {
    let run = 0;
    let best2 = 0;
    for (let y = 0; y < height2; y++) {
      if (classified[y * width2 + x]) {
        run++;
        if (run > best2) best2 = run;
      } else {
        run = 0;
      }
    }
    if (best2 >= minRun) cols.push(x);
  }
  if (cols.length === 0) return null;
  const clusters = [];
  let cur = { x0: cols[0], x1: cols[0], count: 1, last: cols[0] };
  for (let i = 1; i < cols.length; i++) {
    if (cols[i] - cur.last <= 14) {
      cur.x1 = cols[i];
      cur.count++;
      cur.last = cols[i];
    } else {
      clusters.push(cur);
      cur = { x0: cols[i], x1: cols[i], count: 1, last: cols[i] };
    }
  }
  clusters.push(cur);
  let best = null;
  for (const c of clusters) {
    if (!best || c.count > best.count) best = c;
  }
  if (!best) return null;
  const minCount = Math.max(18, Math.round(width2 * 0.012));
  const minSpan = Math.round(width2 * 0.035);
  if (best.count < minCount || best.x1 - best.x0 < minSpan) return null;
  const rightCut = Math.max(Math.round(width2 * 0.5), best.x0 - 4);
  const leftCut = Math.max(0, Math.round(width2 * 0.088));
  const topCut = Math.max(0, Math.round(height2 * 0.16));
  const bottomCut = Math.min(height2, Math.round(height2 * 0.845));
  if (rightCut - leftCut < 80 || bottomCut - topCut < 80) return null;
  return { x: leftCut, y: topCut, width: rightCut - leftCut, height: bottomCut - topCut };
}
function fallbackChartArea(width2, height2) {
  const left = Math.round(width2 * 0.03);
  const top = Math.round(height2 * 0.05);
  const right = Math.round(width2 * 0.97);
  const bottom = Math.round(height2 * 0.9);
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}
function isLooseChartGreen(r, g, b) {
  if (g < 55) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luma < 25 || sat < 0.16) return false;
  return g > r * 1.12 && g >= b * 0.95 && g - r >= 8;
}
function isLooseChartRed(r, g, b) {
  if (r < 55) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luma < 25 || sat < 0.16) return false;
  return r > g * 1.15 && r > b * 1.08 && r - g >= 8;
}
function detectMainBandArea(fullData, width2, height2) {
  const step = 2;
  const rowCount = Math.ceil(height2 / step);
  const rowCounts = new Array(rowCount).fill(0);
  const rowMinX = new Array(rowCount).fill(width2);
  const rowMaxX = new Array(rowCount).fill(0);
  let found = 0;
  for (let y2 = 0; y2 < height2; y2 += step) {
    const ri = Math.floor(y2 / step);
    for (let x2 = 0; x2 < width2; x2 += step) {
      const i = (y2 * width2 + x2) * 4;
      const r = fullData[i];
      const g = fullData[i + 1];
      const b = fullData[i + 2];
      if (isLooseChartGreen(r, g, b) || isLooseChartRed(r, g, b)) {
        found++;
        rowCounts[ri]++;
        if (x2 < rowMinX[ri]) rowMinX[ri] = x2;
        if (x2 > rowMaxX[ri]) rowMaxX[ri] = x2;
      }
    }
  }
  if (found <= 80) return null;
  const bands = [];
  let cur = null;
  for (let ri = 0; ri < rowCount; ri++) {
    if (rowCounts[ri] > 0) {
      const y2 = Math.min(height2 - 1, ri * step);
      if (!cur) {
        cur = { y0: y2, y1: y2, total: rowCounts[ri], minX: rowMinX[ri], maxX: rowMaxX[ri] };
      } else {
        cur.y1 = y2;
        cur.total += rowCounts[ri];
        cur.minX = Math.min(cur.minX, rowMinX[ri]);
        cur.maxX = Math.max(cur.maxX, rowMaxX[ri]);
      }
    } else if (cur) {
      bands.push(cur);
      cur = null;
    }
  }
  if (cur) bands.push(cur);
  if (bands.length === 0) return null;
  const merged = [];
  for (const b of bands) {
    const last = merged[merged.length - 1];
    if (last && b.y0 - last.y1 <= Math.max(12, height2 * 0.025)) {
      last.y1 = b.y1;
      last.total += b.total;
      last.minX = Math.min(last.minX, b.minX);
      last.maxX = Math.max(last.maxX, b.maxX);
    } else {
      merged.push({ ...b });
    }
  }
  let chosen = merged[0];
  for (const b of merged) {
    const areaB = (b.y1 - b.y0) * Math.max(1, b.maxX - b.minX);
    const areaC = (chosen.y1 - chosen.y0) * Math.max(1, chosen.maxX - chosen.minX);
    const scoreB = b.total + areaB * 0.02 + (b.y0 < height2 * 0.55 ? b.total * 0.25 : 0);
    const scoreC = chosen.total + areaC * 0.02 + (chosen.y0 < height2 * 0.55 ? chosen.total * 0.25 : 0);
    if (scoreB > scoreC) chosen = b;
  }
  if (!chosen || chosen.maxX - chosen.minX < 40 || chosen.y1 - chosen.y0 < 30) return null;
  const padX = Math.round(width2 * 0.03);
  const padY = Math.round(height2 * 0.04);
  const x = clamp(chosen.minX - padX, 0, width2 - 1);
  const y = clamp(chosen.y0 - padY, 0, height2 - 1);
  const right = clamp(chosen.maxX + padX, 0, width2 - 1);
  const bottom = clamp(chosen.y1 + padY, y + 40, height2 - 1);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}
function detectChartArea(fullData, classified, width2, height2) {
  const iq = detectIqOptionLayout(classified, width2, height2);
  if (iq) return iq;
  return detectMainBandArea(fullData, width2, height2) ?? fallbackChartArea(width2, height2);
}
function detectTimeframeHint(_width, _height) {
  return {
    timeframe: "UNKNOWN",
    reason: "O timeframe n\xE3o p\xF4de ser lido automaticamente da imagem (OCR de UI n\xE3o integrado). O motor analisa a estrutura vis\xEDvel dos candles sem assumir M1/M5."
  };
}
function detectMarketTypeFromPixels(_data, _width, _height, _area) {
  return "unknown";
}
function collectComponents(mask, w, h) {
  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const comps = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      const color = mask[start];
      if (!color || visited[start]) continue;
      let sp = 0;
      stack[sp++] = start;
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let pixels = 0;
      while (sp > 0) {
        const p = stack[--sp];
        const py = Math.floor(p / w);
        const px = p - py * w;
        pixels++;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = px + dx;
            if (nx < 0 || nx >= w) continue;
            const np = ny * w + nx;
            if (!visited[np] && mask[np] === color) {
              visited[np] = 1;
              stack[sp++] = np;
            }
          }
        }
      }
      comps.push({ color, x0: minX, x1: maxX, y0: minY, y1: maxY, pixels });
    }
  }
  return comps;
}
function emptyColorBox() {
  return { pixels: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
}
function addToColorBox(box, comp) {
  box.pixels += comp.pixels;
  if (comp.x0 < box.x0) box.x0 = comp.x0;
  if (comp.x1 > box.x1) box.x1 = comp.x1;
  if (comp.y0 < box.y0) box.y0 = comp.y0;
  if (comp.y1 > box.y1) box.y1 = comp.y1;
}
function extractChartFromImageData(width2, height2, fullData) {
  const classified = new Uint8Array(width2 * height2);
  for (let p = 0, i = 0; p < width2 * height2; p++, i += 4) {
    if (fullData[i + 3] < 10) continue;
    classified[p] = classifyCandlePixel(fullData[i], fullData[i + 1], fullData[i + 2]);
  }
  const area = detectChartArea(fullData, classified, width2, height2);
  const areaW = area.width;
  const areaH = area.height;
  const mask = new Uint8Array(areaW * areaH);
  for (let y = 0; y < areaH; y++) {
    const srcRow = (area.y + y) * width2 + area.x;
    const dstRow = y * areaW;
    for (let x = 0; x < areaW; x++) {
      mask[dstRow + x] = classified[srcRow + x];
    }
  }
  const vrun = new Int32Array(areaW * areaH);
  for (let x = 0; x < areaW; x++) {
    let y = 0;
    while (y < areaH) {
      const c = mask[y * areaW + x];
      if (!c) {
        y++;
        continue;
      }
      let y2 = y;
      while (y2 + 1 < areaH && mask[(y2 + 1) * areaW + x] === c) y2++;
      const len = y2 - y + 1;
      for (let k = y; k <= y2; k++) vrun[k * areaW + x] = len;
      y = y2 + 1;
    }
  }
  const maxHorizontalRun = Math.max(40, Math.round(areaW * 0.06));
  const minVerticalKeep = 8;
  for (let y = 0; y < areaH; y++) {
    let x = 0;
    while (x < areaW) {
      const c = mask[y * areaW + x];
      if (!c) {
        x++;
        continue;
      }
      let x2 = x;
      while (x2 + 1 < areaW && mask[y * areaW + x2 + 1] === c) x2++;
      const len = x2 - x + 1;
      if (len > maxHorizontalRun) {
        for (let k = x; k <= x2; k++) {
          if (vrun[y * areaW + k] < minVerticalKeep) mask[y * areaW + k] = 0;
        }
      }
      x = x2 + 1;
    }
  }
  const rawComps = collectComponents(mask, areaW, areaH);
  const comps = rawComps.filter((c) => {
    const w = c.x1 - c.x0 + 1;
    if (w > areaW * 0.35) return false;
    if (c.pixels > areaW * areaH * 0.08) return false;
    return true;
  });
  comps.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
  const parent = comps.map((_, i) => i);
  const findRoot = (i) => {
    let r = i;
    while (parent[r] !== r) r = parent[r];
    let c = i;
    while (parent[c] !== r) {
      const next = parent[c];
      parent[c] = r;
      c = next;
    }
    return r;
  };
  const union = (a, b) => {
    const ra = findRoot(a);
    const rb = findRoot(b);
    if (ra !== rb) parent[rb] = ra;
  };
  const vProx = Math.max(6, Math.round(areaH * 0.012));
  for (let i = 0; i < comps.length; i++) {
    const a = comps[i];
    for (let j = i + 1; j < comps.length; j++) {
      const b = comps[j];
      if (b.x0 > a.x1) break;
      if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 + vProx && b.y0 <= a.y1 + vProx) {
        union(i, j);
      }
    }
  }
  const groupMap = /* @__PURE__ */ new Map();
  for (let i = 0; i < comps.length; i++) {
    const comp = comps[i];
    const root = findRoot(i);
    let grp = groupMap.get(root);
    if (!grp) {
      grp = {
        boxX0: comp.x0,
        boxX1: comp.x1,
        boxY0: comp.y0,
        boxY1: comp.y1,
        totalPixels: 0,
        green: emptyColorBox(),
        red: emptyColorBox()
      };
      groupMap.set(root, grp);
    }
    grp.boxX0 = Math.min(grp.boxX0, comp.x0);
    grp.boxX1 = Math.max(grp.boxX1, comp.x1);
    grp.boxY0 = Math.min(grp.boxY0, comp.y0);
    grp.boxY1 = Math.max(grp.boxY1, comp.y1);
    grp.totalPixels += comp.pixels;
    addToColorBox(comp.color === 1 ? grp.green : grp.red, comp);
  }
  const groups = [...groupMap.values()];
  const vMerge = Math.max(10, Math.round(areaH * 0.022));
  let mergedPass = true;
  while (mergedPass) {
    mergedPass = false;
    outer: for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i];
        const b = groups[j];
        const aCx = (a.boxX0 + a.boxX1) / 2;
        const bCx = (b.boxX0 + b.boxX1) / 2;
        const xOverlap = Math.min(a.boxX1, b.boxX1) >= Math.max(a.boxX0, b.boxX0);
        const xInside = bCx >= a.boxX0 && bCx <= a.boxX1 || aCx >= b.boxX0 && aCx <= b.boxX1;
        if (!xOverlap && !xInside) continue;
        const vGap = Math.max(0, Math.max(a.boxY0, b.boxY0) - Math.min(a.boxY1, b.boxY1) - 1);
        if (vGap > vMerge) continue;
        a.boxX0 = Math.min(a.boxX0, b.boxX0);
        a.boxX1 = Math.max(a.boxX1, b.boxX1);
        a.boxY0 = Math.min(a.boxY0, b.boxY0);
        a.boxY1 = Math.max(a.boxY1, b.boxY1);
        a.totalPixels += b.totalPixels;
        for (const key of ["green", "red"]) {
          const src = b[key];
          if (src.pixels > 0) {
            const dst = a[key];
            dst.pixels += src.pixels;
            dst.x0 = Math.min(dst.x0, src.x0);
            dst.x1 = Math.max(dst.x1, src.x1);
            dst.y0 = Math.min(dst.y0, src.y0);
            dst.y1 = Math.max(dst.y1, src.y1);
          }
        }
        groups.splice(j, 1);
        mergedPass = true;
        break outer;
      }
    }
  }
  const gapTol = Math.max(12, Math.round(areaH * 0.05));
  const byY = [...groups].sort((a, b) => a.boxY0 - b.boxY0);
  const bands = [];
  for (const g of byY) {
    const lastBand = bands[bands.length - 1];
    if (!lastBand || g.boxY0 > lastBand.maxY1 + gapTol) {
      bands.push({ groups: [g], maxY1: g.boxY1, pixels: g.totalPixels });
    } else {
      lastBand.groups.push(g);
      if (g.boxY1 > lastBand.maxY1) lastBand.maxY1 = g.boxY1;
      lastBand.pixels += g.totalPixels;
    }
  }
  let mainBand = null;
  for (const b of bands) {
    if (!mainBand || b.groups.length > mainBand.groups.length || b.groups.length === mainBand.groups.length && b.pixels > mainBand.pixels) {
      mainBand = b;
    }
  }
  const bandGroups = mainBand ? mainBand.groups : [];
  const widths = bandGroups.map((g) => g.boxX1 - g.boxX0 + 1);
  const typicalWidth = widths.length ? median(widths) : 1;
  const fullRef = Math.max(2, typicalWidth * 0.75);
  const fullGroups = bandGroups.filter((g) => g.boxX1 - g.boxX0 + 1 >= fullRef);
  const firstFullX0 = fullGroups.length ? Math.min(...fullGroups.map((g) => g.boxX0)) : 0;
  const kept = bandGroups.filter((g) => {
    const w = g.boxX1 - g.boxX0 + 1;
    if (w >= fullRef) return true;
    if (g.totalPixels < 5) return false;
    if (g.boxX1 < firstFullX0 - 1) return false;
    return true;
  }).sort((a, b) => a.boxX0 - b.boxX0);
  const rawCandles = [];
  for (let idx = 0; idx < kept.length; idx++) {
    const g = kept[idx];
    let color;
    let x0, x1, y0, y1;
    const gPix = g.green.pixels;
    const rPix = g.red.pixels;
    if (gPix >= rPix * 1.08 && gPix > 0) {
      color = "green";
      x0 = g.green.x0;
      x1 = g.green.x1;
      y0 = g.green.y0;
      y1 = g.green.y1;
    } else if (rPix >= gPix * 1.08 && rPix > 0) {
      color = "red";
      x0 = g.red.x0;
      x1 = g.red.x1;
      y0 = g.red.y0;
      y1 = g.red.y1;
    } else {
      color = "doji";
      x0 = g.boxX0;
      x1 = g.boxX1;
      y0 = g.boxY0;
      y1 = g.boxY1;
    }
    const groupWidth = x1 - x0 + 1;
    if (groupWidth < 2) continue;
    const boxH = y1 - y0 + 1;
    const rowHits = new Int32Array(boxH);
    for (let y = y0; y <= y1; y++) {
      let hits = 0;
      const row = y * areaW;
      for (let x = x0; x <= x1; x++) {
        const c = mask[row + x];
        if (!c) continue;
        if (color === "green" && c !== 1) continue;
        if (color === "red" && c !== 2) continue;
        hits++;
      }
      rowHits[y - y0] = hits;
    }
    let maxHits = 0;
    for (let i = 0; i < boxH; i++) if (rowHits[i] > maxHits) maxHits = rowHits[i];
    if (maxHits === 0) continue;
    const bodyThreshold = Math.max(2, Math.ceil(maxHits * 0.55));
    let bodyMinY = -1;
    let bodyMaxY = -1;
    for (let i = 0; i < boxH; i++) {
      if (rowHits[i] >= bodyThreshold) {
        if (bodyMinY === -1) bodyMinY = y0 + i;
        bodyMaxY = y0 + i;
      }
    }
    if (bodyMinY === -1 || bodyMaxY === -1) {
      bodyMinY = y0;
      bodyMaxY = y1;
    }
    const yToPrice = (y) => 1 - y / Math.max(1, areaH - 1);
    const wickTop = yToPrice(y0);
    const wickBottom = yToPrice(y1);
    const bodyTop = yToPrice(bodyMinY);
    const bodyBottom = yToPrice(bodyMaxY);
    let open;
    let close;
    if (color === "green") {
      open = bodyBottom;
      close = bodyTop;
    } else if (color === "red") {
      open = bodyTop;
      close = bodyBottom;
    } else {
      open = (bodyTop + bodyBottom) / 2;
      close = open;
    }
    const high = Math.max(wickTop, wickBottom, bodyTop, bodyBottom);
    const low = Math.min(wickTop, wickBottom, bodyTop, bodyBottom);
    let body = Math.abs(close - open);
    const range = Math.max(1e-4, high - low);
    let upperWick = high - Math.max(open, close);
    let lowerWick = Math.min(open, close) - low;
    if (body / range <= 0.07 && color !== "doji") {
      color = "doji";
      const mid = (open + close) / 2;
      open = mid;
      close = mid;
      body = 0;
      upperWick = high - mid;
      lowerWick = mid - low;
    }
    const narrow = groupWidth < typicalWidth * 0.7;
    const touchesRightEdge = x1 >= areaW - 2;
    rawCandles.push({
      index: idx,
      x: (x0 + x1) / 2,
      open,
      high,
      low,
      close,
      bodyTop,
      bodyBottom,
      wickTop: high,
      wickBottom: low,
      color,
      range,
      body,
      upperWick,
      lowerWick,
      // Conservador: sinaliza apenas candle estreito/incompleto ou cortado na borda direita da ROI.
      possiblyForming: narrow || touchesRightEdge
    });
  }
  rawCandles.sort((a, b) => a.x - b.x);
  const filtered = rawCandles.filter((c) => c.range > 5e-4);
  filtered.forEach((c, i) => {
    c.index = i;
  });
  const maxCandles = 140;
  let candles = filtered.length > maxCandles ? filtered.slice(-maxCandles) : filtered;
  candles = candles.map((c, i) => ({ ...c, index: i }));
  const coloredRatio = foundColoredPixelRatioFromMask(mask);
  const qualityIssues = [];
  const notes = [];
  if (candles.length < 10) qualityIssues.push("Poucos candles detectados (m\xEDnimo recomendado: 10).");
  if (candles.length < 20) qualityIssues.push("Quantidade limitada de candles pode reduzir a confiabilidade dos indicadores.");
  if (candles.length === 0) qualityIssues.push("Nenhum candle foi detectado na imagem.");
  if (coloredRatio < 2e-3) qualityIssues.push("Poucos pixels de candle (verde/vermelho) detectados; a imagem pode n\xE3o ser um gr\xE1fico de candles padr\xE3o.");
  if (coloredRatio > 0.35) qualityIssues.push("Muitos pixels coloridos detectados; pode haver ru\xEDdo/elementos de UI afetando a extra\xE7\xE3o.");
  const last = candles[candles.length - 1];
  if (last?.possiblyForming) {
    notes.push("O \xFAltimo candle parece estar incompleto/estreito (possivelmente em forma\xE7\xE3o).");
  }
  notes.push("OHLC extra\xEDdo por an\xE1lise visual geom\xE9trica (coordenadas normalizadas). N\xE3o \xE9 leitura de feed de pre\xE7os da corretora.");
  notes.push("Quando a escala de pre\xE7o/tempo da UI n\xE3o \xE9 leg\xEDvel por OCR, a an\xE1lise usa normaliza\xE7\xE3o visual e indicadores derivados da sequ\xEAncia extra\xEDda.");
  const timeframeInfo = detectTimeframeHint(width2, height2);
  const marketType = detectMarketTypeFromPixels(fullData, width2, height2, area);
  let qualityScore = 100;
  if (candles.length === 0) qualityScore = 5;
  else {
    if (candles.length < 10) qualityScore -= 45;
    else if (candles.length < 20) qualityScore -= 25;
    else if (candles.length < 40) qualityScore -= 10;
    if (coloredRatio < 2e-3) qualityScore -= 30;
    if (coloredRatio > 0.35) qualityScore -= 20;
  }
  qualityScore = clamp(Math.round(qualityScore), 0, 100);
  const prices = candles.flatMap((c) => [c.high, c.low]);
  const priceMin = prices.length ? Math.min(...prices) : 0;
  const priceMax = prices.length ? Math.max(...prices) : 1;
  return {
    ok: candles.length >= 5,
    imageWidth: width2,
    imageHeight: height2,
    chartArea: area,
    candles,
    priceMin,
    priceMax,
    scale: "pixel-normalized",
    timeframe: timeframeInfo.timeframe,
    timeframeReason: timeframeInfo.reason,
    asset: null,
    marketType,
    qualityScore,
    qualityIssues,
    notes
  };
}
function foundColoredPixelRatioFromMask(mask) {
  let colored = 0;
  for (let i = 0; i < mask.length; i += 4) {
    if (mask[i]) colored++;
  }
  return mask.length === 0 ? 0 : colored / (mask.length / 4);
}

// src/lib/engine/colorRecognition.ts
var PALETTES = {
  iq_option: {
    platform: "iq_option",
    label: "IQ Option",
    theme: "dark",
    ema20: { r: 255, g: 215, b: 0 },
    ema50: { r: 0, g: 191, b: 255 },
    ema100: { r: 255, g: 140, b: 0 },
    ema200: { r: 255, g: 255, b: 255 },
    bb: { r: 0, g: 229, b: 255 },
    bbMiddle: { r: 160, g: 160, b: 160 },
    rsi: { r: 192, g: 132, b: 252 },
    rsiOb: { r: 255, g: 82, b: 82 },
    rsiOs: { r: 0, g: 200, b: 83 },
    macdLine: { r: 0, g: 188, b: 212 },
    macdSignal: { r: 255, g: 152, b: 0 },
    macdHistUp: { r: 38, g: 166, b: 154 },
    macdHistDown: { r: 239, g: 83, b: 80 },
    stochK: { r: 33, g: 150, b: 243 },
    stochD: { r: 255, g: 152, b: 0 },
    vwap: { r: 156, g: 39, b: 176 },
    volumeUp: { r: 38, g: 166, b: 154 },
    volumeDown: { r: 239, g: 83, b: 80 }
  },
  tradingview_dark: {
    platform: "tradingview_dark",
    label: "TradingView (Dark)",
    theme: "dark",
    ema20: { r: 255, g: 235, b: 59 },
    ema50: { r: 33, g: 150, b: 243 },
    ema100: { r: 255, g: 152, b: 0 },
    ema200: { r: 242, g: 54, b: 69 },
    bb: { r: 33, g: 150, b: 243 },
    bbMiddle: { r: 156, g: 39, b: 176 },
    rsi: { r: 126, g: 87, b: 194 },
    rsiOb: { r: 242, g: 54, b: 69 },
    rsiOs: { r: 8, g: 153, b: 129 },
    macdLine: { r: 41, g: 98, b: 255 },
    macdSignal: { r: 255, g: 109, b: 0 },
    macdHistUp: { r: 38, g: 166, b: 154 },
    macdHistDown: { r: 239, g: 83, b: 80 },
    stochK: { r: 41, g: 98, b: 255 },
    stochD: { r: 255, g: 109, b: 0 },
    vwap: { r: 255, g: 152, b: 0 },
    volumeUp: { r: 38, g: 166, b: 154 },
    volumeDown: { r: 239, g: 83, b: 80 }
  },
  tradingview_light: {
    platform: "tradingview_light",
    label: "TradingView (Light)",
    theme: "light",
    ema20: { r: 245, g: 166, b: 35 },
    ema50: { r: 33, g: 150, b: 243 },
    ema100: { r: 255, g: 109, b: 0 },
    ema200: { r: 216, g: 27, b: 96 },
    bb: { r: 33, g: 150, b: 243 },
    bbMiddle: { r: 156, g: 39, b: 176 },
    rsi: { r: 126, g: 87, b: 194 },
    rsiOb: { r: 242, g: 54, b: 69 },
    rsiOs: { r: 8, g: 153, b: 129 },
    macdLine: { r: 41, g: 98, b: 255 },
    macdSignal: { r: 255, g: 109, b: 0 },
    macdHistUp: { r: 38, g: 166, b: 154 },
    macdHistDown: { r: 239, g: 83, b: 80 },
    stochK: { r: 41, g: 98, b: 255 },
    stochD: { r: 255, g: 109, b: 0 },
    vwap: { r: 255, g: 152, b: 0 },
    volumeUp: { r: 38, g: 166, b: 154 },
    volumeDown: { r: 239, g: 83, b: 80 }
  },
  mt4_mt5: {
    platform: "mt4_mt5",
    label: "MT4/MT5",
    theme: "dark",
    ema20: { r: 255, g: 255, b: 0 },
    ema50: { r: 0, g: 255, b: 255 },
    ema100: { r: 255, g: 165, b: 0 },
    ema200: { r: 255, g: 255, b: 255 },
    bb: { r: 0, g: 255, b: 255 },
    bbMiddle: { r: 192, g: 192, b: 192 },
    rsi: { r: 255, g: 0, b: 255 },
    rsiOb: { r: 255, g: 0, b: 0 },
    rsiOs: { r: 0, g: 255, b: 0 },
    macdLine: { r: 192, g: 192, b: 192 },
    macdSignal: { r: 255, g: 0, b: 0 },
    macdHistUp: { r: 0, g: 128, b: 0 },
    macdHistDown: { r: 255, g: 0, b: 0 },
    stochK: { r: 0, g: 255, b: 0 },
    stochD: { r: 255, g: 0, b: 0 },
    vwap: { r: 255, g: 255, b: 0 },
    volumeUp: { r: 0, g: 255, b: 0 },
    volumeDown: { r: 255, g: 0, b: 0 }
  },
  binance: {
    platform: "binance",
    label: "Binance",
    theme: "dark",
    ema20: { r: 240, g: 185, b: 11 },
    ema50: { r: 41, g: 98, b: 255 },
    ema100: { r: 255, g: 152, b: 0 },
    ema200: { r: 255, g: 255, b: 255 },
    bb: { r: 130, g: 87, b: 229 },
    bbMiddle: { r: 183, g: 189, b: 198 },
    rsi: { r: 240, g: 185, b: 11 },
    rsiOb: { r: 246, g: 70, b: 93 },
    rsiOs: { r: 14, g: 203, b: 129 },
    macdLine: { r: 41, g: 98, b: 255 },
    macdSignal: { r: 240, g: 185, b: 11 },
    macdHistUp: { r: 14, g: 203, b: 129 },
    macdHistDown: { r: 246, g: 70, b: 93 },
    stochK: { r: 41, g: 98, b: 255 },
    stochD: { r: 240, g: 185, b: 11 },
    vwap: { r: 130, g: 87, b: 229 },
    volumeUp: { r: 14, g: 203, b: 129 },
    volumeDown: { r: 246, g: 70, b: 93 }
  },
  generic: {
    platform: "generic",
    label: "Gen\xC3\xA9rico",
    theme: "dark",
    ema20: { r: 255, g: 215, b: 0 },
    ema50: { r: 0, g: 191, b: 255 },
    ema100: { r: 255, g: 140, b: 0 },
    ema200: { r: 240, g: 240, b: 240 },
    bb: { r: 0, g: 229, b: 255 },
    bbMiddle: { r: 160, g: 160, b: 160 },
    rsi: { r: 192, g: 132, b: 252 },
    rsiOb: { r: 255, g: 82, b: 82 },
    rsiOs: { r: 0, g: 200, b: 83 },
    macdLine: { r: 0, g: 188, b: 212 },
    macdSignal: { r: 255, g: 152, b: 0 },
    macdHistUp: { r: 38, g: 166, b: 154 },
    macdHistDown: { r: 239, g: 83, b: 80 },
    stochK: { r: 66, g: 165, b: 245 },
    stochD: { r: 255, g: 167, b: 38 },
    vwap: { r: 156, g: 39, b: 176 },
    volumeUp: { r: 38, g: 166, b: 154 },
    volumeDown: { r: 239, g: 83, b: 80 }
  }
};
function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    switch (max) {
      case rn:
        h = (gn - bn) / d % 6;
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}
function colorDistance(a, b) {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}
function matchesTarget(rgb, target, opts) {
  const maxDist = opts?.maxDist ?? 90;
  const dist = colorDistance(rgb, target);
  if (dist <= maxDist) return true;
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const th = rgbToHsv(target.r, target.g, target.b);
  const minS = opts?.minS ?? 0.25;
  const minV = opts?.minV ?? 0.2;
  const maxV = opts?.maxV ?? 1;
  if (hsv.s < minS || hsv.v < minV || hsv.v > maxV) return false;
  if (th.s < 0.1) {
    return hsv.s <= (opts?.sRange?.[1] ?? 0.2) && hsv.v >= (opts?.minV ?? 0.55);
  }
  const hueTol = opts?.hueTol ?? 18;
  const hueDiff = Math.min(Math.abs(hsv.h - th.h), 360 - Math.abs(hsv.h - th.h));
  if (hueDiff > hueTol) return false;
  if (opts?.sRange && (hsv.s < opts.sRange[0] || hsv.s > opts.sRange[1])) return false;
  return dist <= maxDist * 1.8;
}
function hueOf(rgb) {
  return rgbToHsv(rgb.r, rgb.g, rgb.b).h;
}
function satOf(rgb) {
  return rgbToHsv(rgb.r, rgb.g, rgb.b).s;
}
function isWhiteish(rgb) {
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  return hsv.s <= 0.12 && hsv.v >= 0.78 && rgb.r >= 180 && rgb.g >= 180 && rgb.b >= 180;
}
function isGrayish(rgb) {
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  return hsv.s <= 0.15 && hsv.v >= 0.35 && hsv.v <= 0.85 && Math.abs(rgb.r - rgb.g) < 18 && Math.abs(rgb.g - rgb.b) < 18;
}
function colorNearHue(rgb, targetHue, tol, minS = 0.25, minV = 0.25) {
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  if (hsv.s < minS || hsv.v < minV) return false;
  const diff = Math.min(Math.abs(hsv.h - targetHue), 360 - Math.abs(hsv.h - targetHue));
  return diff <= tol;
}
function platformTol(platform) {
  if (platform === "mt4_mt5") return 28;
  if (platform === "tradingview_light") return 22;
  return 20;
}
function makeColorMatcher(target, platform, kind) {
  const tol = platformTol(platform);
  const th = hueOf(target);
  const ts = satOf(target);
  if (kind === "white") {
    return (rgb) => {
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      const white = hsv.s <= 0.14 && hsv.v >= 0.72 && rgb.r >= 170 && rgb.g >= 170 && rgb.b >= 170;
      if (white) return true;
      if (th > 340 || th < 20) return matchesTarget(rgb, target, { maxDist: 110, hueTol: 18, minS: 0.25, minV: 0.35 });
      return matchesTarget(rgb, target, { maxDist: 110, hueTol: tol, minS: 0.2, minV: 0.3 });
    };
  }
  if (kind === "gray") {
    return (rgb) => isGrayish(rgb) || satOf(target) < 0.12 && matchesTarget(rgb, target, { maxDist: 90, hueTol: tol, minS: 0, minV: 0.35, sRange: [0, 0.25] });
  }
  return (rgb) => {
    if (ts < 0.12) return isGrayish(rgb);
    return matchesTarget(rgb, target, { maxDist: 115, hueTol: tol, minS: 0.22, minV: 0.22 }) || colorNearHue(rgb, th, tol, 0.22, 0.22);
  };
}
function buildMatchers(palette) {
  const p = palette.platform;
  return {
    ema20: (rgb) => makeColorMatcher(palette.ema20, p, "ema")(rgb) && isHueBand(rgb, palette.ema20, 28),
    ema50: (rgb) => makeColorMatcher(palette.ema50, p, "ema")(rgb) && isHueBand(rgb, palette.ema50, 30),
    ema100: (rgb) => makeColorMatcher(palette.ema100, p, "ema")(rgb) && isHueBand(rgb, palette.ema100, 28),
    ema200: (rgb) => {
      const targetIsWhite = satOf(palette.ema200) < 0.12;
      if (targetIsWhite) return isWhiteish(rgb);
      return makeColorMatcher(palette.ema200, p, "white")(rgb);
    },
    bb: (rgb) => makeColorMatcher(palette.bb, p, "bb")(rgb) && isHueBand(rgb, palette.bb, 30),
    bbMiddle: (rgb) => isGrayish(rgb) || makeColorMatcher(palette.bbMiddle, p, "gray")(rgb),
    rsi: (rgb) => makeColorMatcher(palette.rsi, p, "rsi")(rgb) && isHueBand(rgb, palette.rsi, 35),
    rsiOb: (rgb) => makeColorMatcher(palette.rsiOb, p, "rsiob")(rgb) && isHueBand(rgb, palette.rsiOb, 28),
    rsiOs: (rgb) => makeColorMatcher(palette.rsiOs, p, "rsios")(rgb) && isHueBand(rgb, palette.rsiOs, 32),
    macdLine: (rgb) => makeColorMatcher(palette.macdLine, p, "macd")(rgb) && isHueBand(rgb, palette.macdLine, 30),
    macdSignal: (rgb) => makeColorMatcher(palette.macdSignal, p, "macd")(rgb) && isHueBand(rgb, palette.macdSignal, 30),
    macdHistUp: (rgb) => makeColorMatcher(palette.macdHistUp, p, "macd")(rgb) && isHueBand(rgb, palette.macdHistUp, 35),
    macdHistDown: (rgb) => makeColorMatcher(palette.macdHistDown, p, "macd")(rgb) && isHueBand(rgb, palette.macdHistDown, 35),
    stochK: (rgb) => makeColorMatcher(palette.stochK, p, "stoch")(rgb) && isHueBand(rgb, palette.stochK, 30),
    stochD: (rgb) => makeColorMatcher(palette.stochD, p, "stoch")(rgb) && isHueBand(rgb, palette.stochD, 30),
    vwap: (rgb) => makeColorMatcher(palette.vwap, p, "vwap")(rgb) && isHueBand(rgb, palette.vwap, 35),
    volumeUp: (rgb) => makeColorMatcher(palette.volumeUp, p, "vol")(rgb) && isHueBand(rgb, palette.volumeUp, 35),
    volumeDown: (rgb) => makeColorMatcher(palette.volumeDown, p, "vol")(rgb) && isHueBand(rgb, palette.volumeDown, 35)
  };
}
function isHueBand(rgb, target, tol) {
  const th = hueOf(target);
  const ts = satOf(target);
  if (ts < 0.12) return true;
  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  if (hsv.s < 0.2 || hsv.v < 0.2) return false;
  const diff = Math.min(Math.abs(hsv.h - th), 360 - Math.abs(hsv.h - th));
  if (th < 15 || th > 345) return hsv.h <= tol || hsv.h >= 360 - tol;
  return diff <= tol;
}
function averageColor(colors) {
  if (colors.length === 0) return null;
  const sum = colors.reduce((acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b }), { r: 0, g: 0, b: 0 });
  return { r: Math.round(sum.r / colors.length), g: Math.round(sum.g / colors.length), b: Math.round(sum.b / colors.length) };
}
function rgbToHex(c) {
  if (!c) return null;
  const h = (n) => n.toString(16).padStart(2, "0").toUpperCase();
  return `#${h(clamp(c.r, 0, 255))}${h(clamp(c.g, 0, 255))}${h(clamp(c.b, 0, 255))}`;
}
function median2(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[m - 1] + sorted[m]) / 2 : sorted[m];
}
function linearSlope(points) {
  if (points.length < 5) return null;
  const n = points.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumXX += p.x * p.x;
  }
  const den = n * sumXX - sumX * sumX;
  if (den === 0) return 0;
  return (n * sumXY - sumX * sumY) / den;
}
function sampleLineFromMask(mask, width2, height2, area, opts) {
  const xStep = opts?.xStep ?? 2;
  const minPixelsPerColumn = opts?.minPixelsPerColumn ?? 1;
  const maxJump = opts?.maxJump ?? Math.max(12, Math.round(area.height * 0.08));
  const yMinBand = opts?.band?.yMin ?? 0;
  const yMaxBand = opts?.band?.yMax ?? height2 - 1;
  const points = [];
  let prevY = null;
  const spreads = [];
  for (let x = area.x; x < area.x + area.width; x += xStep) {
    const ys = [];
    for (let y2 = Math.max(area.y, yMinBand); y2 < Math.min(area.y + area.height, yMaxBand + 1); y2++) {
      const idx = y2 * width2 + x;
      if (mask[idx]) ys.push(y2);
    }
    if (ys.length < minPixelsPerColumn) continue;
    const y = median2(ys);
    spreads.push(ys[ys.length - 1] - ys[0]);
    if (prevY !== null && Math.abs(y - prevY) > maxJump) {
      const closest = ys.reduce((best, cur) => Math.abs(cur - prevY) < Math.abs(best - prevY) ? cur : best, ys[0]);
      if (Math.abs(closest - prevY) <= maxJump) {
        points.push({ x, y: closest });
        prevY = closest;
      }
      continue;
    }
    points.push({ x, y });
    prevY = y;
  }
  const scannedCols = Math.max(1, Math.floor(area.width / xStep));
  const continuity = clamp(points.length / scannedCols * 100, 0, 100);
  const meanY = points.length ? points.reduce((a, p) => a + p.y, 0) / points.length : 0;
  const lastY = points.length ? points[points.length - 1].y : null;
  const slope = linearSlope(points);
  const verticalSpread = spreads.length ? median2(spreads) : 0;
  return { points, minX: points[0]?.x ?? 0, maxX: points[points.length - 1]?.x ?? 0, meanY, lastY, slope, continuity, colorSample: null, verticalSpread };
}
function sampleLineFromMaskWithColor(imgData, mask, width2, height2, area, opts) {
  const base = sampleLineFromMask(mask, width2, height2, area, opts);
  const colors = [];
  for (let i = 0; i < base.points.length; i += Math.max(1, Math.floor(base.points.length / 30))) {
    const p = base.points[i];
    const off = (Math.round(p.y) * width2 + Math.round(p.x)) * 4;
    colors.push({ r: imgData[off], g: imgData[off + 1], b: imgData[off + 2] });
  }
  base.colorSample = averageColor(colors);
  return base;
}
function splitMaskByHorizontalBands(mask, width2, height2, area, maxBands = 4) {
  const hist = new Array(area.height).fill(0);
  for (let y = area.y; y < area.y + area.height; y++) {
    let row = 0;
    for (let x = area.x; x < area.x + area.width; x++) {
      if (mask[y * width2 + x]) row++;
    }
    hist[y - area.y] = row;
  }
  const smooth = hist.map((_, i) => {
    let s = 0, n = 0;
    for (let k = i - 2; k <= i + 2; k++) {
      if (k >= 0 && k < hist.length) {
        s += hist[k];
        n++;
      }
    }
    return n ? s / n : 0;
  });
  const maxVal = Math.max(1, ...smooth);
  const threshold = Math.max(3, maxVal * 0.2);
  const bands = [];
  let inBand = false;
  let start = 0;
  let sum = 0;
  for (let i = 0; i < smooth.length; i++) {
    const on = smooth[i] >= threshold;
    if (on && !inBand) {
      inBand = true;
      start = i;
      sum = smooth[i];
    } else if (on && inBand) {
      sum += smooth[i];
    } else if (!on && inBand) {
      inBand = false;
      const end = i - 1;
      if (end - start >= 2) bands.push({ yMin: area.y + start, yMax: area.y + end, pixelCount: sum });
      sum = 0;
    }
  }
  if (inBand) {
    const end = smooth.length - 1;
    if (end - start >= 2) bands.push({ yMin: area.y + start, yMax: area.y + end, pixelCount: sum });
  }
  const merged = [];
  for (const b of bands) {
    const last = merged[merged.length - 1];
    if (last && b.yMin - last.yMax < Math.max(4, area.height * 0.01)) {
      last.yMax = b.yMax;
      last.pixelCount += b.pixelCount;
    } else merged.push({ ...b });
  }
  merged.sort((a, b) => a.yMin - b.yMin);
  return merged.slice(0, maxBands);
}
function statusFromQuality(quality, continuity, pointsCount) {
  if (quality >= 65 && continuity >= 35 && pointsCount >= 20) return "IDENTIFICADO";
  if (quality >= 35 && continuity >= 15 && pointsCount >= 8) return "PARCIAL";
  return "NAO_IDENTIFICADO";
}
function slopeLabel(slope) {
  if (slope === null) return null;
  if (slope < -0.02) return "up";
  if (slope > 0.02) return "down";
  return "flat";
}
function makeMask(width2, height2, image, predicate, area) {
  const mask = new Uint8Array(width2 * height2);
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      if (predicate(rgb, x, y)) mask[y * width2 + x] = 1;
    }
  }
  return mask;
}
function yFromPrice(price, priceMin, priceMax, area) {
  const range = Math.max(1e-4, priceMax - priceMin);
  const norm = (price - priceMin) / range;
  return area.y + (1 - norm) * (area.height - 1);
}
function buildConfidenceReasons(args) {
  const reasons = [];
  reasons.push({ factor: "color", impact: args.colorMatched ? 30 : -20, detail: args.colorMatched ? "Cor compat\xC3\xADvel com a paleta/plataforma." : "Cor n\xC3\xA3o compat\xC3\xADvel com a paleta esperada." });
  reasons.push({ factor: "continuity", impact: Math.round(clamp(args.continuity - 30, -30, 35)), detail: `Continuidade ${Math.round(args.continuity)}%.` });
  reasons.push({ factor: "geometry", impact: args.geometryOk ? 15 : -10, detail: args.geometryOk ? "Geometria de linha consistente." : "Geometria fraca/ruidosa." });
  reasons.push({ factor: "position", impact: args.inExpectedPanel ? 10 : -10, detail: args.inExpectedPanel ? "Posi\xC3\xA7\xC3\xA3o dentro do painel esperado." : "Fora do painel esperado." });
  reasons.push({ factor: "legend", impact: args.legendMatched ? 25 : 0, detail: args.legendMatched ? "Cor/linha associada \xC3\xA0 legenda detectada." : "Sem confirma\xC3\xA7\xC3\xA3o por legenda (ou legenda indispon\xC3\xADvel)." });
  if (args.ambiguous) reasons.push({ factor: "ambiguity", impact: -20, detail: "Padr\xC3\xA3o amb\xC3\xADguo (pode confundir com grade/eixo/outro elemento)." });
  if (args.notes?.length) {
    for (const n of args.notes.slice(0, 2)) reasons.push({ factor: "geometry", impact: 0, detail: n });
  }
  return reasons;
}
function confidenceFromReasons(baseQuality, reasons) {
  const delta = reasons.reduce((s, r) => s + r.impact, 0);
  return clamp(Math.round(baseQuality * 0.6 + (50 + delta) * 0.4), 0, 100);
}
function buildIndicatorLine(args) {
  const sample = args.sample;
  const pointsCount = sample?.points.length ?? 0;
  const continuity = sample?.continuity ?? 0;
  const geometryOk = pointsCount >= 10 && continuity >= 20 && (sample?.verticalSpread ?? 999) <= Math.max(8, pointsCount * 0.15);
  const baseQuality = pointsCount === 0 ? 0 : clamp(Math.round(continuity * 0.7 + Math.min(pointsCount, 80) * 0.3), 0, 100);
  const reasons = buildConfidenceReasons({
    colorMatched: pointsCount > 0,
    continuity,
    pointsCount,
    legendMatched: !!args.legendMatch?.matched,
    inExpectedPanel: args.inExpectedPanel ?? true,
    ambiguous: !!args.ambiguous,
    geometryOk,
    notes: args.extraNotes
  });
  const calibratedQuality = confidenceFromReasons(baseQuality, reasons);
  let status = args.forceStatus ?? statusFromQuality(calibratedQuality, continuity, pointsCount);
  if (args.legendMatch?.matched && status === "PARCIAL" && calibratedQuality >= 50) status = "IDENTIFICADO";
  if (args.ambiguous && status === "IDENTIFICADO" && calibratedQuality < 72) status = "PARCIAL";
  const notes = [...args.extraNotes ?? []];
  if (pointsCount === 0) notes.push("Nenhuma linha cont\xC3\xADnua detectada para esta cor/regi\xC3\xA3o.");
  if (args.legendMatch?.matched) notes.push(`Legenda associada (${args.legendMatch.source ?? "heuristic"}): ${args.legendMatch.text ?? "cor correspondente"}.`);
  if (args.ambiguous) notes.push("Marcado como amb\xC3\xADguo/candidato: evid\xC3\xAAncia visual insuficiente para confian\xC3\xA7a plena.");
  return {
    name: args.name,
    indicator: args.indicator,
    expectedColor: args.expectedColor,
    detectedColor: args.detectedColor,
    region: args.region,
    continuity: Math.round(continuity),
    quality: calibratedQuality,
    status,
    pointsCount,
    slope: sample?.slope ?? null,
    yMean: sample ? Number(sample.meanY.toFixed(2)) : null,
    yLast: sample?.lastY != null ? Number(sample.lastY.toFixed(2)) : null,
    notes,
    confidenceReasons: reasons,
    legendMatch: args.legendMatch ?? null,
    ambiguous: !!args.ambiguous,
    candidate: !!args.candidate,
    crossingIndex: args.crossingIndex ?? null,
    panelId: args.panelId ?? null
  };
}
function detectPanelByColors(width2, height2, image, searchArea, predicate, opts) {
  const minCount = opts?.minCount ?? 30;
  const padY = opts?.padY ?? 12;
  const padX = opts?.padX ?? 8;
  const maxHeightRatio = opts?.maxHeightRatio ?? 0.75;
  let minY = height2, maxY = 0, minX = width2, maxX = 0, count2 = 0;
  for (let y = searchArea.y; y < searchArea.y + searchArea.height; y += 2) {
    for (let x = searchArea.x; x < searchArea.x + searchArea.width; x += 2) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      if (predicate(rgb)) {
        count2++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  if (count2 < minCount) return null;
  const ay = clamp(minY - padY, 0, height2 - 10);
  const by = clamp(maxY + padY, ay + 10, height2 - 1);
  const ax = clamp(minX - padX, 0, width2 - 10);
  const bx = clamp(maxX + padX, ax + 10, width2 - 1);
  const area = { x: ax, y: ay, width: bx - ax, height: by - ay };
  if (area.height > searchArea.height * maxHeightRatio) return null;
  if (area.height < 18) return null;
  return area;
}
function detectRsiPanelArea(width2, height2, image, mainArea, matchers) {
  const yStart = Math.min(height2 - 20, mainArea.y + Math.floor(mainArea.height * 0.55));
  const search = { x: mainArea.x, y: yStart, width: mainArea.width, height: Math.max(20, height2 - yStart - 5) };
  const area = detectPanelByColors(width2, height2, image, search, (rgb) => matchers.rsi(rgb) || matchers.rsiOb(rgb) || matchers.rsiOs(rgb), { minCount: 25, maxHeightRatio: 0.7 });
  if (area) return area;
  return null;
}
function detectMacdPanelArea(width2, height2, image, mainArea, matchers, rsiArea) {
  const yStart = Math.min(height2 - 20, rsiArea ? rsiArea.y + rsiArea.height + 4 : mainArea.y + Math.floor(mainArea.height * 0.65));
  const search = { x: mainArea.x, y: yStart, width: mainArea.width, height: Math.max(20, height2 - yStart - 5) };
  return detectPanelByColors(width2, height2, image, search, (rgb) => matchers.macdLine(rgb) || matchers.macdSignal(rgb) || matchers.macdHistUp(rgb) || matchers.macdHistDown(rgb), { minCount: 25, maxHeightRatio: 0.7 });
}
function detectStochPanelArea(width2, height2, image, mainArea, matchers, occupied) {
  const lowestOccupiedBottom = occupied.reduce((m, a) => Math.max(m, a.y + a.height), mainArea.y + Math.floor(mainArea.height * 0.65));
  const yStart = Math.min(height2 - 20, lowestOccupiedBottom + 4);
  const search = { x: mainArea.x, y: yStart, width: mainArea.width, height: Math.max(20, height2 - yStart - 5) };
  return detectPanelByColors(width2, height2, image, search, (rgb) => matchers.stochK(rgb) || matchers.stochD(rgb), { minCount: 20, maxHeightRatio: 0.7 });
}
function detectVolumePanelArea(width2, height2, image, mainArea, matchers) {
  const yStart = Math.min(height2 - 20, mainArea.y + Math.floor(mainArea.height * 0.75));
  const search = { x: mainArea.x, y: yStart, width: mainArea.width, height: Math.max(20, mainArea.y + mainArea.height - yStart) };
  return detectPanelByColors(width2, height2, image, search, (rgb) => {
    if (!(matchers.volumeUp(rgb) || matchers.volumeDown(rgb))) return false;
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    return hsv.s > 0.25 && hsv.v > 0.2;
  }, { minCount: 40, maxHeightRatio: 0.45, padY: 4 });
}
function buildPanels(mainArea, rsiArea, macdArea, stochArea, volumeArea) {
  const panels = [{ kind: "price", area: mainArea, confidence: 0.9 }];
  if (rsiArea) panels.push({ kind: "rsi", area: rsiArea, confidence: 0.75 });
  if (macdArea) panels.push({ kind: "macd", area: macdArea, confidence: 0.7 });
  if (stochArea) panels.push({ kind: "stochastic", area: stochArea, confidence: 0.7 });
  if (volumeArea) panels.push({ kind: "volume", area: volumeArea, confidence: 0.65 });
  return panels;
}
function detectLegendSwatches(width2, height2, image, mainArea, palette) {
  const yStart = clamp(mainArea.y - Math.round(mainArea.height * 0.06), 0, height2 - 10);
  const yEnd = clamp(mainArea.y + Math.round(mainArea.height * 0.18), yStart + 10, height2 - 1);
  const xStart = mainArea.x;
  const xEnd = Math.min(width2 - 1, mainArea.x + mainArea.width);
  const mask = new Uint8Array(width2 * height2);
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      const isNeutral = hsv.s < 0.18 || hsv.v < 0.2;
      if (isNeutral) continue;
      mask[y * width2 + x] = 1;
    }
  }
  const swatches = [];
  const visited = new Uint8Array(width2 * height2);
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const idx = y * width2 + x;
      if (!mask[idx] || visited[idx]) continue;
      const q = [idx];
      visited[idx] = 1;
      let minX = x, maxX = x, minY = y, maxY = y;
      let count2 = 0;
      const colors = [];
      while (q.length > 0 && count2 < 2e3) {
        const cur = q.pop();
        const cy = Math.floor(cur / width2);
        const cx = cur % width2;
        count2++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const off = cur * 4;
        colors.push({ r: image[off], g: image[off + 1], b: image[off + 2] });
        const neighbors = [cur - 1, cur + 1, cur - width2, cur + width2];
        for (const n of neighbors) {
          if (n < 0 || n >= width2 * height2) continue;
          const ny = Math.floor(n / width2);
          const nx = n % width2;
          if (nx < xStart || nx > xEnd || ny < yStart || ny > yEnd) continue;
          if (visited[n] || !mask[n]) continue;
          const noff = n * 4;
          const nrgb = { r: image[noff], g: image[noff + 1], b: image[noff + 2] };
          const crgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
          if (colorDistance(nrgb, crgb) > 60) continue;
          visited[n] = 1;
          q.push(n);
        }
      }
      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (count2 < 8) continue;
      if (w > mainArea.width * 0.45) continue;
      if (h > Math.max(30, mainArea.height * 0.12)) continue;
      if (w < 4 && h < 4) continue;
      const avg = averageColor(colors);
      if (!avg) continue;
      const hsv = rgbToHsv(avg.r, avg.g, avg.b);
      if (hsv.s < 0.2 || hsv.v < 0.25) continue;
      swatches.push({ color: avg, hex: rgbToHex(avg) || "#FFFFFF", x: minX, y: minY, width: w, height: h, pixelCount: count2 });
    }
  }
  const filtered = [];
  for (const s of swatches.sort((a, b) => b.pixelCount - a.pixelCount)) {
    if (filtered.some((f) => Math.abs(f.x - s.x) < 10 && Math.abs(f.y - s.y) < 10 && colorDistance(f.color, s.color) < 30)) continue;
    filtered.push(s);
  }
  return filtered.slice(0, 12);
}
function indicatorFromColor(rgb, palette) {
  const matchers = buildMatchers(palette);
  const tests = [
    ["EMA20", matchers.ema20],
    ["EMA50", matchers.ema50],
    ["EMA100", matchers.ema100],
    ["EMA200", matchers.ema200],
    ["BB_UPPER", matchers.bb],
    ["RSI", matchers.rsi],
    ["MACD", matchers.macdLine],
    ["STOCH", matchers.stochK],
    ["VWAP", matchers.vwap]
  ];
  for (const [name, fn] of tests) {
    if (fn(rgb)) return name;
  }
  const candidates = [
    ["EMA20", palette.ema20],
    ["EMA50", palette.ema50],
    ["EMA100", palette.ema100],
    ["EMA200", palette.ema200],
    ["BB_UPPER", palette.bb],
    ["RSI", palette.rsi],
    ["MACD", palette.macdLine],
    ["STOCH", palette.stochK],
    ["VWAP", palette.vwap]
  ];
  let best = "UNKNOWN";
  let bestDist = Infinity;
  for (const [name, c] of candidates) {
    const d = colorDistance(rgb, c);
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return bestDist <= 140 ? best : "UNKNOWN";
}
function parseLegendTextToIndicator(text) {
  const t = text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
  if (!t) return null;
  if (/\bema\s*20\b|\bema20\b|\bmm\s*20\b/.test(t)) return "EMA20";
  if (/\bema\s*50\b|\bema50\b|\bmm\s*50\b/.test(t)) return "EMA50";
  if (/\bema\s*100\b|\bema100\b|\bmm\s*100\b/.test(t)) return "EMA100";
  if (/\bema\s*200\b|\bema200\b|\bmm\s*200\b/.test(t)) return "EMA200";
  if (/\bbollinger\b|\bbb\b|\bbandas?\b/.test(t)) return "BB_UPPER";
  if (/\brsi\b/.test(t)) return "RSI";
  if (/\bmacd\b/.test(t)) return "MACD";
  if (/\bstoch\b|\bestoc/.test(t)) return "STOCH";
  if (/\bvwap\b/.test(t)) return "VWAP";
  if (/\bvol(ume)?\b/.test(t)) return "VOLUME";
  return null;
}
function buildLegendMap(width2, height2, image, mainArea, palette, options) {
  const notes = [];
  const entries = [];
  const swatches = detectLegendSwatches(width2, height2, image, mainArea, palette);
  for (const sw of swatches) {
    const ind = indicatorFromColor(sw.color, palette);
    entries.push({
      text: ind !== "UNKNOWN" ? ind : "swatch",
      indicator: ind,
      color: sw.hex,
      confidence: ind !== "UNKNOWN" ? 58 : 25,
      source: "color_swatch",
      area: { x: sw.x, y: sw.y, width: sw.width, height: sw.height }
    });
  }
  for (const hint of options?.legendHints ?? []) {
    entries.push({ ...hint, source: hint.source ?? "manual" });
  }
  const ocrTexts = options?.legendOcrTexts ?? [];
  for (const t of ocrTexts) {
    const ind = parseLegendTextToIndicator(t.text);
    if (!ind) continue;
    let nearest = null;
    let bestDist = Infinity;
    for (const sw of swatches) {
      const cx = sw.x + sw.width / 2;
      const cy = sw.y + sw.height / 2;
      const tx = t.x + t.width / 2;
      const ty = t.y + t.height / 2;
      const d = Math.hypot(cx - tx, cy - ty);
      if (d < bestDist) {
        bestDist = d;
        nearest = sw;
      }
    }
    entries.push({
      text: t.text,
      indicator: ind,
      color: nearest?.hex ?? null,
      confidence: nearest && bestDist < 120 ? 85 : 65,
      source: "ocr",
      area: { x: t.x, y: t.y, width: t.width, height: t.height }
    });
  }
  const byIndicator = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const key = e.indicator;
    const prev = byIndicator.get(key);
    if (!prev || e.confidence > prev.confidence || e.source === "ocr" && prev.source !== "ocr") {
      byIndicator.set(key, e);
    }
  }
  const deduped = Array.from(byIndicator.values()).filter((e) => e.indicator !== "UNKNOWN" || e.source !== "color_swatch");
  if (swatches.length > 0) notes.push(`${swatches.length} swatch(es) de cor detectado(s) na faixa de legenda.`);
  if (ocrTexts.length > 0) notes.push(`${ocrTexts.length} texto(s) OCR recebidos para mapeamento de legenda.`);
  if (deduped.some((e) => e.source === "ocr")) notes.push("Legenda textual (OCR) usada com prioridade para associa\xC3\xA7\xC3\xA3o cor-indicador.");
  if (deduped.length === 0) notes.push("Nenhuma legenda detectada; reconhecimento usar\xC3\xA1 cor+posi\xC3\xA7\xC3\xA3o+continuidade.");
  return { detected: deduped.length > 0, entries: deduped, notes };
}
function legendMatchFor(indicator, legend) {
  const candidates = [indicator];
  if (indicator.startsWith("BB_")) candidates.push("BB_UPPER");
  if (indicator === "RSI_OB" || indicator === "RSI_OS") candidates.push("RSI");
  if (indicator === "MACD_LINE" || indicator === "MACD_SIGNAL" || indicator === "MACD_HIST") candidates.push("MACD");
  if (indicator === "STOCH_K" || indicator === "STOCH_D" || indicator === "STOCH_OB" || indicator === "STOCH_OS") candidates.push("STOCH");
  for (const c of candidates) {
    const e = legend.entries.find((x) => String(x.indicator) === c);
    if (e) return { matched: true, text: e.text, source: e.source, confidence: e.confidence };
  }
  return { matched: false };
}
function detectTheme(width2, height2, image, area) {
  let sum = 0;
  let n = 0;
  const step = 4;
  for (let y = area.y; y < area.y + area.height; y += step) {
    for (let x = area.x; x < area.x + area.width; x += step) {
      const off = (y * width2 + x) * 4;
      const luma = 0.2126 * image[off] + 0.7152 * image[off + 1] + 0.0722 * image[off + 2];
      sum += luma;
      n++;
    }
  }
  const avg = n ? sum / n : 0;
  return avg > 140 ? "light" : "dark";
}
function detectPlatform(width2, height2, image, mainArea) {
  const theme = detectTheme(width2, height2, image, mainArea);
  const scores = {};
  const platforms = ["iq_option", "tradingview_dark", "tradingview_light", "mt4_mt5", "binance", "generic"];
  for (const p of platforms) {
    const pal = PALETTES[p];
    let score = 0;
    if (pal.theme === theme) score += 20;
    else score -= 10;
    const matchers = buildMatchers(pal);
    const keys = ["ema20", "ema50", "ema100", "bb", "rsi"];
    for (const k of keys) {
      const fn = matchers[k];
      let hits = 0;
      const stepX = Math.max(3, Math.floor(mainArea.width / 60));
      const stepY = Math.max(3, Math.floor(mainArea.height / 40));
      for (let y = mainArea.y; y < mainArea.y + mainArea.height; y += stepY) {
        for (let x = mainArea.x; x < mainArea.x + mainArea.width; x += stepX) {
          const off = (y * width2 + x) * 4;
          const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
          if (fn(rgb)) hits++;
        }
      }
      score += Math.min(18, hits);
    }
    scores[p] = score;
  }
  const iq = scores["iq_option"] ?? 0;
  const tvd = scores["tradingview_dark"] ?? 0;
  const bin = scores["binance"] ?? 0;
  let best = "unknown";
  let bestScore = -Infinity;
  for (const p of platforms) {
    if (scores[p] > bestScore) {
      bestScore = scores[p];
      best = p;
    }
  }
  if (bestScore < 35) return { detected: "unknown", scores, theme };
  if (best === "generic" && (iq > 40 || tvd > 40 || bin > 40)) {
    best = iq >= tvd && iq >= bin ? "iq_option" : tvd >= bin ? "tradingview_dark" : "binance";
  }
  if (best === "tradingview_light" && theme === "dark") best = tvd >= iq ? "tradingview_dark" : "iq_option";
  if (best === "tradingview_dark" && theme === "light") best = "tradingview_light";
  return { detected: best, scores, theme };
}
function detectGridPattern(width2, height2, image, area) {
  let horizontalRuns = 0;
  let verticalRuns = 0;
  const stepY = Math.max(2, Math.floor(area.height / 60));
  const stepX = Math.max(2, Math.floor(area.width / 60));
  for (let y = area.y; y < area.y + area.height; y += stepY) {
    let run = 0;
    let maxRun = 0;
    for (let x = area.x; x < area.x + area.width; x++) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      if (isWhiteish(rgb) || isGrayish(rgb)) {
        run++;
        maxRun = Math.max(maxRun, run);
      } else run = 0;
    }
    if (maxRun > area.width * 0.55) horizontalRuns++;
  }
  for (let x = area.x; x < area.x + area.width; x += stepX) {
    let run = 0;
    let maxRun = 0;
    for (let y = area.y; y < area.y + area.height; y++) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      if (isWhiteish(rgb) || isGrayish(rgb)) {
        run++;
        maxRun = Math.max(maxRun, run);
      } else run = 0;
    }
    if (maxRun > area.height * 0.55) verticalRuns++;
  }
  const score = horizontalRuns * 2 + verticalRuns;
  const isGridLike = horizontalRuns >= 3 || score >= 6;
  const reason = isGridLike ? `Padr\xC3\xA3o de grade detectado (linhas horizontais longas=${horizontalRuns}, verticais=${verticalRuns}).` : `Sem padr\xC3\xA3o forte de grade (h=${horizontalRuns}, v=${verticalRuns}).`;
  return { isGridLike, score, reason };
}
function isSingleLinePattern(sample, area) {
  const spreadOk = sample.verticalSpread <= Math.max(3, area.height * 0.015);
  const pointsOk = sample.points.length >= 20;
  const continuityOk = sample.continuity >= 40;
  const ok = spreadOk && pointsOk && continuityOk;
  return {
    ok,
    reason: ok ? `Padr\xC3\xA3o de linha \xC3\xBAnica (spread vertical ${sample.verticalSpread.toFixed(1)}px, continuidade ${sample.continuity.toFixed(0)}%).` : `Padr\xC3\xA3o n\xC3\xA3o confirmado como linha \xC3\xBAnica (spread ${sample.verticalSpread.toFixed(1)}px, continuidade ${sample.continuity.toFixed(0)}%, pontos ${sample.points.length}).`
  };
}
function detectCrossWithWindow(a, b, windowSize = 8) {
  if (!a || !b || a.points.length < 10 || b.points.length < 10) {
    return { cross: null, index: null, confidence: 0, reason: "Pontos insuficientes para validar cruzamento." };
  }
  const mapB = /* @__PURE__ */ new Map();
  for (const p of b.points) mapB.set(p.x, p.y);
  const diffs = [];
  for (let i = 0; i < a.points.length; i++) {
    const p = a.points[i];
    let yb = mapB.get(p.x);
    if (yb === void 0) {
      let best = null;
      for (const pb of b.points) {
        if (!best || Math.abs(pb.x - p.x) < Math.abs(best.x - p.x)) best = pb;
      }
      if (best && Math.abs(best.x - p.x) <= 3) yb = best.y;
    }
    if (yb !== void 0) diffs.push({ x: p.x, d: p.y - yb, idx: i });
  }
  if (diffs.length < windowSize * 2) return { cross: null, index: null, confidence: 0, reason: "Sobreposi\xC3\xA7\xC3\xA3o insuficiente entre linhas para cruzamento." };
  const minPersist = Math.max(3, Math.floor(windowSize / 2));
  for (let i = minPersist; i < diffs.length - minPersist; i++) {
    const prevWindow = diffs.slice(Math.max(0, i - windowSize), i);
    const nextWindow = diffs.slice(i, Math.min(diffs.length, i + windowSize));
    const prevAvg = prevWindow.reduce((s, p) => s + p.d, 0) / prevWindow.length;
    const nextAvg = nextWindow.reduce((s, p) => s + p.d, 0) / nextWindow.length;
    const prevNeg = prevWindow.filter((p) => p.d < -0.5).length;
    const prevPos = prevWindow.filter((p) => p.d > 0.5).length;
    const nextNeg = nextWindow.filter((p) => p.d < -0.5).length;
    const nextPos = nextWindow.filter((p) => p.d > 0.5).length;
    if (prevAvg >= 0 && nextAvg < -0.5 && prevPos >= minPersist && nextNeg >= minPersist) {
      const confidence = clamp(Math.round(55 + Math.min(prevPos, nextNeg) * 5), 0, 95);
      return { cross: "bullish", index: diffs[i].x, confidence, reason: `Cruzamento bullish confirmado em janela temporal (prevAvg=${prevAvg.toFixed(2)}, nextAvg=${nextAvg.toFixed(2)}, persist\xC3\xAAncia=${minPersist}+).` };
    }
    if (prevAvg <= 0 && nextAvg > 0.5 && prevNeg >= minPersist && nextPos >= minPersist) {
      const confidence = clamp(Math.round(55 + Math.min(prevNeg, nextPos) * 5), 0, 95);
      return { cross: "bearish", index: diffs[i].x, confidence, reason: `Cruzamento bearish confirmado em janela temporal (prevAvg=${prevAvg.toFixed(2)}, nextAvg=${nextAvg.toFixed(2)}, persist\xC3\xAAncia=${minPersist}+).` };
    }
  }
  const last = diffs[diffs.length - 1];
  return { cross: "none", index: null, confidence: 60, reason: `Sem cruzamento persistente na janela analisada (\xC3\xBAltimo delta=${last?.d.toFixed(2) ?? "N/D"}).` };
}
function detectVolumeBars(width2, height2, image, area, matchers) {
  let up = 0;
  let down = 0;
  const xStep = 2;
  const colTotals = [];
  for (let x = area.x; x < area.x + area.width; x += xStep) {
    let col = 0;
    for (let y = area.y; y < area.y + area.height; y += 2) {
      const off = (y * width2 + x) * 4;
      const rgb = { r: image[off], g: image[off + 1], b: image[off + 2] };
      if (matchers.volumeUp(rgb)) {
        up++;
        col++;
      } else if (matchers.volumeDown(rgb)) {
        down++;
        col++;
      }
    }
    if (col > 0) colTotals.push(col);
  }
  const bars = Math.round((up + down) / Math.max(1, area.height / 4));
  let dominant = "unknown";
  if (up + down < 20) dominant = "unknown";
  else if (up > down * 1.3) dominant = "green";
  else if (down > up * 1.3) dominant = "red";
  else dominant = "mixed";
  let increasing = null;
  if (colTotals.length >= 8) {
    const first = colTotals.slice(0, Math.floor(colTotals.length / 2)).reduce((a, b) => a + b, 0);
    const second = colTotals.slice(Math.floor(colTotals.length / 2)).reduce((a, b) => a + b, 0);
    if (second > first * 1.2) increasing = true;
    else if (second < first * 0.8) increasing = false;
    else increasing = false;
  }
  const status = bars >= 10 ? "IDENTIFICADO" : bars >= 4 ? "PARCIAL" : "NAO_IDENTIFICADO";
  const notes = [];
  notes.push(`Barras de volume detectadas (aprox.): ${bars}.`);
  notes.push(`Domin\xC3\xA2ncia: ${dominant}.`);
  if (increasing !== null) notes.push(`Tend\xC3\xAAncia de volume: ${increasing ? "aumentando" : "est\xC3\xA1vel/caindo"}.`);
  return { bars, dominant, increasing, status, notes };
}
function detectMacdVisual(width2, height2, image, area, matchers) {
  const macdMask = makeMask(width2, height2, image, (rgb) => matchers.macdLine(rgb), area);
  const sigMask = makeMask(width2, height2, image, (rgb) => matchers.macdSignal(rgb), area);
  const histUpMask = makeMask(width2, height2, image, (rgb) => matchers.macdHistUp(rgb), area);
  const histDownMask = makeMask(width2, height2, image, (rgb) => matchers.macdHistDown(rgb), area);
  const macdSample = sampleLineFromMask(macdMask, width2, height2, area, { maxJump: Math.max(10, Math.round(area.height * 0.2)) });
  const sigSample = sampleLineFromMask(sigMask, width2, height2, area, { maxJump: Math.max(10, Math.round(area.height * 0.2)) });
  const cross = detectCrossWithWindow(macdSample.points.length ? macdSample : null, sigSample.points.length ? sigSample : null, 6);
  let histUp = 0, histDown = 0;
  for (let y = area.y; y < area.y + area.height; y += 2) {
    for (let x = area.x; x < area.x + area.width; x += 2) {
      const idx = y * width2 + x;
      if (histUpMask[idx]) histUp++;
      if (histDownMask[idx]) histDown++;
    }
  }
  const histTotal = histUp + histDown;
  const histogramDetected = histTotal > 20;
  let histDirection = "unknown";
  if (histogramDetected) {
    const mid = area.x + Math.floor(area.width / 2);
    let left = 0, right = 0;
    for (let y = area.y; y < area.y + area.height; y += 2) {
      for (let x = area.x; x < area.x + area.width; x += 2) {
        const idx = y * width2 + x;
        if (!(histUpMask[idx] || histDownMask[idx])) continue;
        if (x < mid) left++;
        else right++;
      }
    }
    if (right > left * 1.2) histDirection = "increasing";
    else if (right < left * 0.8) histDirection = "decreasing";
    else histDirection = "flat";
  }
  const lineDetected = macdSample.points.length >= 10;
  const signalDetected = sigSample.points.length >= 10;
  const detected = lineDetected || signalDetected || histogramDetected;
  let status = "NAO_IDENTIFICADO";
  if (lineDetected && signalDetected || lineDetected && histogramDetected || signalDetected && histogramDetected) status = "IDENTIFICADO";
  else if (detected) status = "PARCIAL";
  const notes = [];
  if (lineDetected) notes.push(`Linha MACD detectada (${macdSample.points.length} pts, cont. ${macdSample.continuity.toFixed(0)}%).`);
  if (signalDetected) notes.push(`Linha de sinal detectada (${sigSample.points.length} pts, cont. ${sigSample.continuity.toFixed(0)}%).`);
  if (histogramDetected) notes.push(`Histograma detectado (up=${histUp}, down=${histDown}, dire\xC3\xA7\xC3\xA3o ${histDirection}).`);
  if (!detected) notes.push("MACD n\xC3\xA3o identificado visualmente no painel.");
  return { detected, lineDetected, signalDetected, histogramDetected, histogramDirection: histDirection, crossover: cross.cross, status, notes };
}
function detectStochasticVisual(width2, height2, image, area, matchers) {
  const kMask = makeMask(width2, height2, image, (rgb) => matchers.stochK(rgb), area);
  const dMask = makeMask(width2, height2, image, (rgb) => matchers.stochD(rgb), area);
  const obMask = makeMask(width2, height2, image, (rgb) => matchers.rsiOb(rgb), area);
  const osMask = makeMask(width2, height2, image, (rgb) => matchers.rsiOs(rgb), area);
  const kSample = sampleLineFromMask(kMask, width2, height2, area, { maxJump: Math.max(10, Math.round(area.height * 0.25)) });
  const dSample = sampleLineFromMask(dMask, width2, height2, area, { maxJump: Math.max(10, Math.round(area.height * 0.25)) });
  const obSample = sampleLineFromMask(obMask, width2, height2, area, { maxJump: 6 });
  const osSample = sampleLineFromMask(osMask, width2, height2, area, { maxJump: 6 });
  const kDetected = kSample.points.length >= 10;
  const dDetected = dSample.points.length >= 10;
  const detected = kDetected || dDetected;
  let position = "unknown";
  const yLast = kSample.points[kSample.points.length - 1]?.y;
  const obY = obSample.points.length >= 8 ? obSample.meanY : null;
  const osY = osSample.points.length >= 8 ? osSample.meanY : null;
  if (yLast != null && obY != null && osY != null) {
    const range = Math.max(1, osY - obY);
    const near = range * 0.12;
    if (yLast < obY - near) position = "above_80";
    else if (Math.abs(yLast - obY) <= near) position = "near_80";
    else if (yLast > osY + near) position = "below_20";
    else if (Math.abs(yLast - osY) <= near) position = "near_20";
    else position = "between";
  }
  const cross = detectCrossWithWindow(kDetected ? kSample : null, dDetected ? dSample : null, 6);
  let status = "NAO_IDENTIFICADO";
  if (kDetected && dDetected) status = "IDENTIFICADO";
  else if (detected) status = "PARCIAL";
  const notes = [];
  if (kDetected) notes.push(`%K detectado (${kSample.points.length} pts).`);
  if (dDetected) notes.push(`%D detectado (${dSample.points.length} pts).`);
  if (!detected) notes.push("Estoc\xC3\xA1stico n\xC3\xA3o identificado visualmente.");
  if (position !== "unknown") notes.push(`Posi\xC3\xA7\xC3\xA3o visual aproximada: ${position}.`);
  return { detected, kDetected, dDetected, position, crossover: cross.cross, status, notes };
}
function detectVwapVisual(width2, height2, image, mainArea, matchers, extraction) {
  const mask = makeMask(width2, height2, image, (rgb) => matchers.vwap(rgb), mainArea);
  const sample = sampleLineFromMask(mask, width2, height2, mainArea, { maxJump: Math.max(10, Math.round(mainArea.height * 0.05)) });
  const detected = sample.points.length >= 12 && sample.continuity >= 18;
  const status = detected && sample.continuity >= 35 ? "IDENTIFICADO" : detected ? "PARCIAL" : "NAO_IDENTIFICADO";
  const slope = slopeLabel(sample.slope);
  let priceAbove = null;
  const lastCandle = extraction.candles[extraction.candles.length - 1];
  if (lastCandle && sample.lastY != null) {
    const lastCloseY = yFromPrice(lastCandle.close, extraction.priceMin, extraction.priceMax, mainArea);
    priceAbove = lastCloseY < sample.lastY;
  }
  const notes = [];
  if (detected) notes.push(`VWAP detectado (${sample.points.length} pts, cont. ${sample.continuity.toFixed(0)}%).`);
  else notes.push("VWAP n\xC3\xA3o identificado visualmente.");
  return { detected, slope, priceAbove, status, notes };
}
function detectCross(a, b) {
  const r = detectCrossWithWindow(a, b, 8);
  return { cross: r.cross, index: r.index };
}
function recognizeVisualIndicatorsFromPixels(width2, height2, data2, extraction, options) {
  const mode = options?.mode ?? "hybrid";
  const requestedPlatform = options?.platform ?? "auto";
  const mainArea = extraction.chartArea ?? { x: Math.round(width2 * 0.04), y: Math.round(height2 * 0.1), width: Math.round(width2 * 0.9), height: Math.round(height2 * 0.72) };
  const auto = detectPlatform(width2, height2, data2, mainArea);
  const platformUsed = requestedPlatform === "auto" ? auto.detected !== "unknown" ? auto.detected : "iq_option" : requestedPlatform;
  const platformAutoDetected = requestedPlatform === "auto";
  const palette = PALETTES[platformUsed];
  const matchers = buildMatchers(palette);
  const legend = buildLegendMap(width2, height2, data2, mainArea, palette, options);
  const rsiArea = detectRsiPanelArea(width2, height2, data2, mainArea, matchers) ?? {
    x: mainArea.x,
    y: clamp(mainArea.y + Math.floor(mainArea.height * 0.72), 0, height2 - 40),
    width: mainArea.width,
    height: clamp(Math.floor(mainArea.height * 0.22), 30, Math.max(30, height2 - (mainArea.y + Math.floor(mainArea.height * 0.72)) - 2))
  };
  const macdArea = detectMacdPanelArea(width2, height2, data2, mainArea, matchers, rsiArea);
  const stochArea = detectStochPanelArea(width2, height2, data2, mainArea, matchers, [rsiArea, ...macdArea ? [macdArea] : []].filter(Boolean));
  const volumeArea = detectVolumePanelArea(width2, height2, data2, mainArea, matchers);
  const panels = buildPanels(mainArea, rsiArea, macdArea, stochArea, volumeArea);
  const warnings = [];
  const notes = [];
  notes.push("Reconhecimento baseado em cor + posi\xC3\xA7\xC3\xA3o + continuidade + geometria (e legenda quando dispon\xC3\xADvel).");
  if (platformAutoDetected) notes.push(`Plataforma detectada automaticamente: ${palette.label}${auto.detected === "unknown" ? " (fallback IQ Option por baixa confian\xC3\xA7a)" : ""}.`);
  else notes.push(`Plataforma selecionada manualmente: ${palette.label}.`);
  notes.push(`Tema detectado: ${auto.theme}.`);
  if (legend.detected) notes.push("Legenda detectada: associa\xC3\xA7\xC3\xA3o cor+legenda aplicada com prioridade.");
  else notes.push("Sem legenda textual confirmada: usando heur\xC3\xADstica de cor/posi\xC3\xA7\xC3\xA3o.");
  const ema20Mask = makeMask(width2, height2, data2, (rgb) => matchers.ema20(rgb), mainArea);
  const ema50Mask = makeMask(width2, height2, data2, (rgb) => matchers.ema50(rgb), mainArea);
  const ema100Mask = makeMask(width2, height2, data2, (rgb) => matchers.ema100(rgb), mainArea);
  const ema200Mask = makeMask(width2, height2, data2, (rgb) => matchers.ema200(rgb), mainArea);
  const ema20Sample = sampleLineFromMaskWithColor(data2, ema20Mask, width2, height2, mainArea, { maxJump: Math.max(14, Math.round(mainArea.height * 0.06)) });
  const ema50Sample = sampleLineFromMaskWithColor(data2, ema50Mask, width2, height2, mainArea, { maxJump: Math.max(14, Math.round(mainArea.height * 0.06)) });
  const ema100Sample = sampleLineFromMaskWithColor(data2, ema100Mask, width2, height2, mainArea, { maxJump: Math.max(14, Math.round(mainArea.height * 0.06)) });
  const ema200Sample = sampleLineFromMaskWithColor(data2, ema200Mask, width2, height2, mainArea, { maxJump: Math.max(10, Math.round(mainArea.height * 0.04)), minPixelsPerColumn: 1 });
  const grid = detectGridPattern(width2, height2, data2, mainArea);
  const ema200Single = isSingleLinePattern(ema200Sample, mainArea);
  const ema200Ambiguous = !ema200Single.ok || grid.isGridLike && ema200Sample.continuity < 75;
  const ema200Candidate = ema200Sample.points.length > 0 && (ema200Ambiguous || ema200Sample.continuity < 45);
  if (grid.isGridLike) warnings.push(`EMA200: ${grid.reason}`);
  if (ema200Sample.points.length > 0) notes.push(`EMA200: ${ema200Single.reason}`);
  const bbMask = makeMask(width2, height2, data2, (rgb) => matchers.bb(rgb), mainArea);
  const bbGrayMask = makeMask(width2, height2, data2, (rgb) => matchers.bbMiddle(rgb), mainArea);
  const bbBands = splitMaskByHorizontalBands(bbMask, width2, height2, mainArea, 4);
  let upperBand = null;
  let lowerBand = null;
  if (bbBands.length >= 2) {
    const sortedByStrength = [...bbBands].sort((a, b) => b.pixelCount - a.pixelCount).slice(0, 3);
    const sortedByPos = [...sortedByStrength].sort((a, b) => a.yMin - b.yMin);
    upperBand = { yMin: sortedByPos[0].yMin, yMax: sortedByPos[0].yMax };
    lowerBand = { yMin: sortedByPos[sortedByPos.length - 1].yMin, yMax: sortedByPos[sortedByPos.length - 1].yMax };
  } else if (bbBands.length === 1) {
    upperBand = { yMin: bbBands[0].yMin, yMax: bbBands[0].yMax };
  }
  const bbUpperSample = upperBand ? sampleLineFromMaskWithColor(data2, bbMask, width2, height2, mainArea, { band: upperBand, maxJump: 10 }) : null;
  const bbLowerSample = lowerBand ? sampleLineFromMaskWithColor(data2, bbMask, width2, height2, mainArea, { band: lowerBand, maxJump: 10 }) : null;
  const middleBandArea = upperBand && lowerBand ? { yMin: upperBand.yMax + 2, yMax: Math.max(upperBand.yMax + 3, lowerBand.yMin - 2) } : void 0;
  const bbMiddleSample = sampleLineFromMaskWithColor(data2, bbGrayMask, width2, height2, mainArea, { band: middleBandArea, maxJump: 10, minPixelsPerColumn: 1 });
  const rsiMask = makeMask(width2, height2, data2, (rgb) => matchers.rsi(rgb), rsiArea);
  const rsiObMask = makeMask(width2, height2, data2, (rgb) => matchers.rsiOb(rgb), rsiArea);
  const rsiOsMask = makeMask(width2, height2, data2, (rgb) => matchers.rsiOs(rgb), rsiArea);
  const rsiSample = sampleLineFromMaskWithColor(data2, rsiMask, width2, height2, rsiArea, { maxJump: Math.max(10, Math.round(rsiArea.height * 0.25)), minPixelsPerColumn: 1 });
  const rsiObSample = sampleLineFromMaskWithColor(data2, rsiObMask, width2, height2, rsiArea, { maxJump: 6, minPixelsPerColumn: 1 });
  const rsiOsSample = sampleLineFromMaskWithColor(data2, rsiOsMask, width2, height2, rsiArea, { maxJump: 6, minPixelsPerColumn: 1 });
  const indicators = [];
  indicators.push(buildIndicatorLine({
    name: "EMA 20",
    indicator: "EMA20",
    expectedColor: rgbToHex(palette.ema20) || "#FFD700",
    detectedColor: rgbToHex(ema20Sample.colorSample),
    region: "main_chart",
    sample: ema20Sample.points.length ? ema20Sample : null,
    extraNotes: ["Cor alvo EMA20 + linha cont\xC3\xADnua no gr\xC3\xA1fico principal."],
    legendMatch: legendMatchFor("EMA20", legend),
    inExpectedPanel: true
  }));
  indicators.push(buildIndicatorLine({
    name: "EMA 50",
    indicator: "EMA50",
    expectedColor: rgbToHex(palette.ema50) || "#00BFFF",
    detectedColor: rgbToHex(ema50Sample.colorSample),
    region: "main_chart",
    sample: ema50Sample.points.length ? ema50Sample : null,
    extraNotes: ["Cor alvo EMA50 + linha cont\xC3\xADnua no gr\xC3\xA1fico principal."],
    legendMatch: legendMatchFor("EMA50", legend),
    inExpectedPanel: true
  }));
  indicators.push(buildIndicatorLine({
    name: "EMA 100",
    indicator: "EMA100",
    expectedColor: rgbToHex(palette.ema100) || "#FF8C00",
    detectedColor: rgbToHex(ema100Sample.colorSample),
    region: "main_chart",
    sample: ema100Sample.points.length ? ema100Sample : null,
    extraNotes: ["Cor alvo EMA100 + linha cont\xC3\xADnua no gr\xC3\xA1fico principal."],
    legendMatch: legendMatchFor("EMA100", legend),
    inExpectedPanel: true
  }));
  const ema200Legend = legendMatchFor("EMA200", legend);
  const ema200ForceStatus = ema200Sample.points.length ? ema200Ambiguous && !ema200Legend.matched ? ema200Candidate ? "PARCIAL" : "NAO_IDENTIFICADO" : void 0 : "NAO_IDENTIFICADO";
  indicators.push(buildIndicatorLine({
    name: "EMA 200",
    indicator: "EMA200",
    expectedColor: rgbToHex(palette.ema200) || "#FFFFFF",
    detectedColor: rgbToHex(ema200Sample.colorSample),
    region: "main_chart",
    sample: ema200Sample.points.length ? ema200Sample : null,
    extraNotes: [
      "Linha branca/clara \xC3\xA9 amb\xC3\xADgua (pode confundir com grade/eixo).",
      ema200Single.reason,
      grid.reason,
      ema200Legend.matched ? "Legenda confirmou EMA200." : "Sem confirma\xC3\xA7\xC3\xA3o por legenda para EMA200."
    ],
    legendMatch: ema200Legend,
    ambiguous: ema200Ambiguous,
    candidate: ema200Candidate,
    forceStatus: ema200ForceStatus,
    inExpectedPanel: true
  }));
  const bbUpperOk = !!bbUpperSample && bbUpperSample.points.length >= 10;
  const bbLowerOk = !!bbLowerSample && bbLowerSample.points.length >= 10 && lowerBand !== upperBand;
  const bbMiddleOk = !!bbMiddleSample && bbMiddleSample.points.length >= 10;
  if (bbBands.length === 1) warnings.push("Apenas uma faixa da cor de Bollinger detectada; bandas superior/inferior podem estar parciais/amb\xC3\xADguas.");
  if (bbBands.length === 0) warnings.push("Nenhuma banda de Bollinger detectada com a paleta atual.");
  const bbLegend = legendMatchFor("BB_UPPER", legend);
  indicators.push(buildIndicatorLine({ name: "Bollinger Superior", indicator: "BB_UPPER", expectedColor: rgbToHex(palette.bb) || "#00E5FF", detectedColor: rgbToHex(bbUpperSample?.colorSample ?? null), region: "main_chart", sample: bbUpperOk ? bbUpperSample : null, extraNotes: ["Linha superior da banda (cor + posi\xC3\xA7\xC3\xA3o geom\xC3\xA9trica + continuidade)."], legendMatch: bbLegend, inExpectedPanel: true }));
  indicators.push(buildIndicatorLine({ name: "Bollinger M\xC3\xA9dia", indicator: "BB_MIDDLE", expectedColor: rgbToHex(palette.bbMiddle) || "#A0A0A0", detectedColor: rgbToHex(bbMiddleSample?.colorSample ?? null), region: "main_chart", sample: bbMiddleOk ? bbMiddleSample : null, extraNotes: ["Linha m\xC3\xA9dia (posi\xC3\xA7\xC3\xA3o entre bandas quando dispon\xC3\xADvel)."], legendMatch: bbLegend, inExpectedPanel: true }));
  indicators.push(buildIndicatorLine({ name: "Bollinger Inferior", indicator: "BB_LOWER", expectedColor: rgbToHex(palette.bb) || "#00E5FF", detectedColor: rgbToHex(bbLowerSample?.colorSample ?? null), region: "main_chart", sample: bbLowerOk ? bbLowerSample : null, extraNotes: ["Linha inferior da banda (cor + posi\xC3\xA7\xC3\xA3o geom\xC3\xA9trica + continuidade)."], legendMatch: bbLegend, inExpectedPanel: true }));
  const rsiDetected = rsiSample.points.length >= 10;
  const rsiObDetected = rsiObSample.points.length >= 10;
  const rsiOsDetected = rsiOsSample.points.length >= 10;
  const rsiLegend = legendMatchFor("RSI", legend);
  indicators.push(buildIndicatorLine({ name: "RSI (linha)", indicator: "RSI", expectedColor: rgbToHex(palette.rsi) || "#C084FC", detectedColor: rgbToHex(rsiSample.colorSample), region: "rsi_panel", sample: rsiDetected ? rsiSample : null, extraNotes: ["Linha RSI detectada apenas dentro do painel RSI (painel inferior)."], legendMatch: rsiLegend, inExpectedPanel: true, panelId: "rsi_panel" }));
  indicators.push(buildIndicatorLine({ name: "RSI Sobrecompra (70)", indicator: "RSI_OB", expectedColor: rgbToHex(palette.rsiOb) || "#FF5252", detectedColor: rgbToHex(rsiObSample.colorSample), region: "rsi_panel", sample: rsiObDetected ? rsiObSample : null, extraNotes: ["Linha de refer\xC3\xAAncia 70 (painel RSI)."], legendMatch: rsiLegend, inExpectedPanel: true, panelId: "rsi_panel" }));
  indicators.push(buildIndicatorLine({ name: "RSI Sobrevenda (30)", indicator: "RSI_OS", expectedColor: rgbToHex(palette.rsiOs) || "#00C853", detectedColor: rgbToHex(rsiOsSample.colorSample), region: "rsi_panel", sample: rsiOsDetected ? rsiOsSample : null, extraNotes: ["Linha de refer\xC3\xAAncia 30 (painel RSI)."], legendMatch: rsiLegend, inExpectedPanel: true, panelId: "rsi_panel" }));
  const macdVisual = macdArea ? detectMacdVisual(width2, height2, data2, macdArea, matchers) : { detected: false, lineDetected: false, signalDetected: false, histogramDetected: false, histogramDirection: "unknown", crossover: null, status: "NAO_IDENTIFICADO", notes: ["Painel MACD n\xC3\xA3o detectado."] };
  if (macdArea) {
    const macdLegend = legendMatchFor("MACD_LINE", legend);
    const macdLineMask = makeMask(width2, height2, data2, (rgb) => matchers.macdLine(rgb), macdArea);
    const macdSigMask = makeMask(width2, height2, data2, (rgb) => matchers.macdSignal(rgb), macdArea);
    const macdLineSample = sampleLineFromMaskWithColor(data2, macdLineMask, width2, height2, macdArea, { maxJump: Math.max(8, Math.round(macdArea.height * 0.2)) });
    const macdSigSample = sampleLineFromMaskWithColor(data2, macdSigMask, width2, height2, macdArea, { maxJump: Math.max(8, Math.round(macdArea.height * 0.2)) });
    const macdCross = detectCrossWithWindow(macdLineSample.points.length ? macdLineSample : null, macdSigSample.points.length ? macdSigSample : null, 6);
    indicators.push(buildIndicatorLine({ name: "MACD Linha", indicator: "MACD_LINE", expectedColor: rgbToHex(palette.macdLine) || "#00BCD4", detectedColor: rgbToHex(macdLineSample.colorSample), region: "macd_panel", sample: macdLineSample.points.length >= 8 ? macdLineSample : null, extraNotes: ["Detectado apenas no painel MACD."], legendMatch: macdLegend, inExpectedPanel: true, panelId: "macd_panel", crossingIndex: macdCross.index }));
    indicators.push(buildIndicatorLine({ name: "MACD Sinal", indicator: "MACD_SIGNAL", expectedColor: rgbToHex(palette.macdSignal) || "#FF9800", detectedColor: rgbToHex(macdSigSample.colorSample), region: "macd_panel", sample: macdSigSample.points.length >= 8 ? macdSigSample : null, extraNotes: ["Detectado apenas no painel MACD."], legendMatch: macdLegend, inExpectedPanel: true, panelId: "macd_panel", crossingIndex: macdCross.index }));
    indicators.push({
      name: "MACD Histograma",
      indicator: "MACD_HIST",
      expectedColor: `${rgbToHex(palette.macdHistUp) || "#26A69A"}/${rgbToHex(palette.macdHistDown) || "#EF5350"}`,
      detectedColor: macdVisual.histogramDetected ? rgbToHex(palette.macdHistUp) || "#26A69A" : null,
      region: "macd_panel",
      continuity: macdVisual.histogramDetected ? 60 : 0,
      quality: macdVisual.histogramDetected ? 60 : 0,
      status: macdVisual.histogramDetected ? "PARCIAL" : "NAO_IDENTIFICADO",
      pointsCount: macdVisual.histogramDetected ? 1 : 0,
      slope: null,
      yMean: null,
      yLast: null,
      notes: macdVisual.notes,
      confidenceReasons: [
        { factor: "color", impact: macdVisual.histogramDetected ? 20 : -10, detail: macdVisual.histogramDetected ? "Barras de histograma detectadas por cor." : "Histograma n\xC3\xA3o detectado." },
        { factor: "panel", impact: 10, detail: "An\xC3\xA1lise restrita ao painel MACD." }
      ],
      legendMatch: macdLegend,
      ambiguous: false,
      candidate: macdVisual.histogramDetected,
      panelId: "macd_panel"
    });
  } else {
    indicators.push(buildIndicatorLine({ name: "MACD Linha", indicator: "MACD_LINE", expectedColor: rgbToHex(palette.macdLine) || "#00BCD4", detectedColor: null, region: "macd_panel", sample: null, extraNotes: ["Painel MACD n\xC3\xA3o detectado."], inExpectedPanel: false }));
    indicators.push(buildIndicatorLine({ name: "MACD Sinal", indicator: "MACD_SIGNAL", expectedColor: rgbToHex(palette.macdSignal) || "#FF9800", detectedColor: null, region: "macd_panel", sample: null, extraNotes: ["Painel MACD n\xC3\xA3o detectado."], inExpectedPanel: false }));
    indicators.push(buildIndicatorLine({ name: "MACD Histograma", indicator: "MACD_HIST", expectedColor: `${rgbToHex(palette.macdHistUp) || "#26A69A"}/${rgbToHex(palette.macdHistDown) || "#EF5350"}`, detectedColor: null, region: "macd_panel", sample: null, extraNotes: ["Painel MACD n\xC3\xA3o detectado."], inExpectedPanel: false }));
  }
  const stochasticVisual = stochArea ? detectStochasticVisual(width2, height2, data2, stochArea, matchers) : { detected: false, kDetected: false, dDetected: false, position: "unknown", crossover: null, status: "NAO_IDENTIFICADO", notes: ["Painel Estoc\xE1stico n\xE3o detectado."] };
  if (stochArea) {
    const stochLegend = legendMatchFor("STOCH_K", legend);
    const kMask = makeMask(width2, height2, data2, (rgb) => matchers.stochK(rgb), stochArea);
    const dMask = makeMask(width2, height2, data2, (rgb) => matchers.stochD(rgb), stochArea);
    const kSample = sampleLineFromMaskWithColor(data2, kMask, width2, height2, stochArea, { maxJump: Math.max(8, Math.round(stochArea.height * 0.25)) });
    const dSample = sampleLineFromMaskWithColor(data2, dMask, width2, height2, stochArea, { maxJump: Math.max(8, Math.round(stochArea.height * 0.25)) });
    indicators.push(buildIndicatorLine({ name: "Estoc\xC3\xA1stico %K", indicator: "STOCH_K", expectedColor: rgbToHex(palette.stochK) || "#2196F3", detectedColor: rgbToHex(kSample.colorSample), region: "stoch_panel", sample: kSample.points.length >= 8 ? kSample : null, extraNotes: ["Detectado apenas no painel estoc\xC3\xA1stico."], legendMatch: stochLegend, inExpectedPanel: true, panelId: "stoch_panel" }));
    indicators.push(buildIndicatorLine({ name: "Estoc\xC3\xA1stico %D", indicator: "STOCH_D", expectedColor: rgbToHex(palette.stochD) || "#FF9800", detectedColor: rgbToHex(dSample.colorSample), region: "stoch_panel", sample: dSample.points.length >= 8 ? dSample : null, extraNotes: ["Detectado apenas no painel estoc\xC3\xA1stico."], legendMatch: stochLegend, inExpectedPanel: true, panelId: "stoch_panel" }));
  } else {
    indicators.push(buildIndicatorLine({ name: "Estoc\xC3\xA1stico %K", indicator: "STOCH_K", expectedColor: rgbToHex(palette.stochK) || "#2196F3", detectedColor: null, region: "stoch_panel", sample: null, extraNotes: ["Painel estoc\xC3\xA1stico n\xC3\xA3o detectado."], inExpectedPanel: false }));
    indicators.push(buildIndicatorLine({ name: "Estoc\xC3\xA1stico %D", indicator: "STOCH_D", expectedColor: rgbToHex(palette.stochD) || "#FF9800", detectedColor: null, region: "stoch_panel", sample: null, extraNotes: ["Painel estoc\xC3\xA1stico n\xC3\xA3o detectado."], inExpectedPanel: false }));
  }
  const volPanel = volumeArea ?? { x: mainArea.x, y: mainArea.y + Math.floor(mainArea.height * 0.82), width: mainArea.width, height: Math.max(20, Math.floor(mainArea.height * 0.16)) };
  const volumeInfo = detectVolumeBars(width2, height2, data2, volPanel, matchers);
  indicators.push({
    name: "Volume (barras)",
    indicator: "VOLUME_BARS",
    expectedColor: `${rgbToHex(palette.volumeUp) || "#26A69A"}/${rgbToHex(palette.volumeDown) || "#EF5350"}`,
    detectedColor: volumeInfo.bars > 0 ? volumeInfo.dominant === "red" ? rgbToHex(palette.volumeDown) : rgbToHex(palette.volumeUp) : null,
    region: "volume_panel",
    continuity: clamp(Math.round(volumeInfo.bars * 5), 0, 100),
    quality: volumeInfo.bars >= 10 ? 65 : volumeInfo.bars >= 4 ? 40 : 0,
    status: volumeInfo.status,
    pointsCount: volumeInfo.bars,
    slope: null,
    yMean: null,
    yLast: null,
    notes: volumeInfo.notes,
    confidenceReasons: [
      { factor: "color", impact: volumeInfo.bars > 0 ? 20 : -10, detail: volumeInfo.bars > 0 ? "Barras coloridas de volume detectadas." : "Sem barras de volume detectadas." },
      { factor: "position", impact: volumeArea ? 10 : 0, detail: volumeArea ? "Painel/\xC3\xA1rea de volume identificado." : "Usando faixa inferior do gr\xC3\xA1fico como fallback." }
    ],
    legendMatch: { matched: false },
    ambiguous: !volumeArea,
    candidate: !volumeArea && volumeInfo.bars > 0,
    panelId: volumeArea ? "volume_panel" : null
  });
  const volumeVisual = {
    detected: volumeInfo.bars > 0,
    barsDetected: volumeInfo.bars,
    dominantColor: volumeInfo.dominant,
    increasing: volumeInfo.increasing,
    status: volumeInfo.status,
    notes: volumeInfo.notes
  };
  const vwapVisual = detectVwapVisual(width2, height2, data2, mainArea, matchers, extraction);
  const vwapMask = makeMask(width2, height2, data2, (rgb) => matchers.vwap(rgb), mainArea);
  const vwapSample = sampleLineFromMaskWithColor(data2, vwapMask, width2, height2, mainArea, { maxJump: Math.max(10, Math.round(mainArea.height * 0.05)) });
  indicators.push(buildIndicatorLine({ name: "VWAP", indicator: "VWAP", expectedColor: rgbToHex(palette.vwap) || "#9C27B0", detectedColor: rgbToHex(vwapSample.colorSample), region: "main_chart", sample: vwapSample.points.length >= 10 ? vwapSample : null, extraNotes: vwapVisual.notes, legendMatch: legendMatchFor("VWAP", legend), inExpectedPanel: true }));
  const ema20 = indicators.find((i) => i.indicator === "EMA20");
  const ema50 = indicators.find((i) => i.indicator === "EMA50");
  const ema100 = indicators.find((i) => i.indicator === "EMA100");
  const lastCandle = extraction.candles[extraction.candles.length - 1];
  const lastCandleY = lastCandle ? yFromPrice(lastCandle.close, extraction.priceMin, extraction.priceMax, mainArea) : null;
  const cross20_50 = detectCross(ema20Sample.points.length ? ema20Sample : null, ema50Sample.points.length ? ema50Sample : null);
  const cross50_100 = detectCross(ema50Sample.points.length ? ema50Sample : null, ema100Sample.points.length ? ema100Sample : null);
  if (ema20 && cross20_50.index != null) ema20.crossingIndex = cross20_50.index;
  if (ema50 && cross50_100.index != null) ema50.crossingIndex = cross50_100.index;
  const emaAlignment = {
    ema20AboveEma50: ema20?.yLast != null && ema50?.yLast != null ? ema20.yLast < ema50.yLast : null,
    ema20AboveEma100: ema20?.yLast != null && ema100?.yLast != null ? ema20.yLast < ema100.yLast : null,
    ema50AboveEma100: ema50?.yLast != null && ema100?.yLast != null ? ema50.yLast < ema100.yLast : null,
    priceAboveEma20: lastCandleY != null && ema20?.yLast != null ? lastCandleY < ema20.yLast : null,
    priceAboveEma50: lastCandleY != null && ema50?.yLast != null ? lastCandleY < ema50.yLast : null,
    ema20Slope: slopeLabel(ema20Sample.slope),
    ema50Slope: slopeLabel(ema50Sample.slope),
    ema100Slope: slopeLabel(ema100Sample.slope),
    separation: computeEmaSeparation(ema20?.yLast ?? null, ema50?.yLast ?? null, ema100?.yLast ?? null, mainArea.height),
    cross20_50: cross20_50.cross,
    cross50_100: cross50_100.cross,
    cross20_50Index: cross20_50.index,
    cross50_100Index: cross50_100.index
  };
  const bbUpperY = bbUpperSample?.lastY ?? null;
  const bbLowerY = bbLowerSample?.lastY ?? null;
  const lastHighY = lastCandle ? yFromPrice(lastCandle.high, extraction.priceMin, extraction.priceMax, mainArea) : null;
  const lastLowY = lastCandle ? yFromPrice(lastCandle.low, extraction.priceMin, extraction.priceMax, mainArea) : null;
  const lastCloseY = lastCandle ? yFromPrice(lastCandle.close, extraction.priceMin, extraction.priceMax, mainArea) : null;
  const bbRange = bbUpperY != null && bbLowerY != null ? Math.abs(bbLowerY - bbUpperY) : null;
  const nearTol = bbRange != null ? bbRange * 0.12 : mainArea.height * 0.03;
  const rejectionUpper = !!(bbUpperY != null && lastHighY != null && lastCloseY != null && lastHighY <= bbUpperY + nearTol && lastCloseY > bbUpperY + nearTol * 0.6);
  const rejectionLower = !!(bbLowerY != null && lastLowY != null && lastCloseY != null && lastLowY >= bbLowerY - nearTol && lastCloseY < bbLowerY - nearTol * 0.6);
  const priceOutsideUpper = bbUpperY != null && lastCloseY != null ? lastCloseY < bbUpperY - nearTol * 0.2 : null;
  const priceOutsideLower = bbLowerY != null && lastCloseY != null ? lastCloseY > bbLowerY + nearTol * 0.2 : null;
  const bbWidthSeries = getBandWidthSeries(bbUpperSample, bbLowerSample);
  const squeezeExpansion = classifyBandWidth(bbWidthSeries);
  const bollingerVisual = {
    upperDetected: bbUpperOk,
    middleDetected: bbMiddleOk,
    lowerDetected: bbLowerOk,
    priceNearUpper: bbUpperY != null && lastHighY != null ? lastHighY <= bbUpperY + nearTol : null,
    priceNearLower: bbLowerY != null && lastLowY != null ? lastLowY >= bbLowerY - nearTol : null,
    priceOutsideUpper,
    priceOutsideLower,
    squeeze: squeezeExpansion.squeeze,
    expansion: squeezeExpansion.expansion,
    rejectionUpper,
    rejectionLower,
    walkingUpper: bbUpperY != null && lastCloseY != null ? Math.abs(lastCloseY - bbUpperY) < nearTol && !rejectionUpper : null,
    walkingLower: bbLowerY != null && lastCloseY != null ? Math.abs(lastCloseY - bbLowerY) < nearTol && !rejectionLower : null
  };
  const rsiVisual = computeRsiVisual(rsiSample, rsiObSample, rsiOsSample, rsiArea);
  const recognizedCount = indicators.filter((i) => i.status === "IDENTIFICADO").length;
  const partialCount = indicators.filter((i) => i.status === "PARCIAL").length;
  const overallQuality = clamp(Math.round(indicators.reduce((s, i) => s + i.quality, 0) / Math.max(1, indicators.length)), 0, 100);
  if (recognizedCount === 0) warnings.push("Nenhum indicador visual foi identificado com seguran\xC3\xA7a nesta imagem.");
  if (ema20?.status === "NAO_IDENTIFICADO" && ema50?.status === "NAO_IDENTIFICADO") warnings.push("EMAs principais (20/50) n\xC3\xA3o identificadas visualmente; tend\xC3\xAAncia visual por EMA pode ficar indispon\xC3\xADvel.");
  if (!rsiDetected) warnings.push("Linha RSI n\xC3\xA3o identificada no painel RSI; leitura visual de RSI ficar\xC3\xA1 indispon\xC3\xADvel.");
  const status = recognizedCount > 0 ? partialCount > 0 || recognizedCount < 3 ? "partial" : "ok" : "unavailable";
  return {
    engine: "NEXUS COLOR RECOGNITION ENGINE",
    status,
    overallQuality,
    notes,
    warnings,
    indicators,
    emaAlignment,
    bollingerVisual,
    rsiVisual,
    macdVisual,
    stochasticVisual,
    volumeVisual,
    vwapVisual,
    platformUsed,
    platformDetected: auto.detected,
    platformAutoDetected,
    legend,
    panels,
    recognitionMode: mode
  };
}
function computeEmaSeparation(ema20Y, ema50Y, ema100Y, chartHeight) {
  const vals = [ema20Y, ema50Y, ema100Y].filter((v) => typeof v === "number");
  if (vals.length < 2) return null;
  const spread = Math.max(...vals) - Math.min(...vals);
  const ratio = spread / Math.max(1, chartHeight);
  if (ratio < 0.02) return "tight";
  if (ratio < 0.06) return "moderate";
  return "wide";
}
function getBandWidthSeries(upper, lower) {
  if (!upper || !lower) return [];
  const lowerMap = /* @__PURE__ */ new Map();
  for (const p of lower.points) lowerMap.set(p.x, p.y);
  const widths = [];
  for (const p of upper.points) {
    const yl = lowerMap.get(p.x);
    if (yl != null) widths.push(Math.abs(yl - p.y));
  }
  return widths;
}
function classifyBandWidth(widths) {
  if (widths.length < 10) return { squeeze: null, expansion: null };
  const recent = widths.slice(-10);
  const prev = widths.slice(-30, -10);
  if (prev.length < 5) return { squeeze: null, expansion: null };
  const avgRecent = recent.reduce((a, b) => a + b, 0) / recent.length;
  const avgPrev = prev.reduce((a, b) => a + b, 0) / prev.length;
  if (avgPrev === 0) return { squeeze: null, expansion: null };
  return {
    squeeze: avgRecent < avgPrev * 0.8,
    expansion: avgRecent > avgPrev * 1.2
  };
}
function computeRsiVisual(rsi, ob, os, _panel) {
  const rsiDetected = rsi.points.length >= 10;
  const obDetected = ob.points.length >= 10;
  const osDetected = os.points.length >= 10;
  if (!rsiDetected) {
    return {
      rsiLineDetected: false,
      overboughtLineDetected: obDetected,
      oversoldLineDetected: osDetected,
      position: "unknown",
      direction: "unknown",
      leavingOverbought: null,
      leavingOversold: null,
      valueEstimateAllowed: false
    };
  }
  const yLast = rsi.points[rsi.points.length - 1]?.y;
  const yPrev = rsi.points[Math.max(0, rsi.points.length - 4)]?.y;
  const obY = obDetected ? ob.meanY : null;
  const osY = osDetected ? os.meanY : null;
  let position = "unknown";
  if (yLast != null && obY != null && osY != null) {
    const range = Math.max(1, osY - obY);
    const near = range * 0.12;
    if (yLast < obY - near) position = "above_70";
    else if (Math.abs(yLast - obY) <= near) position = "near_70";
    else if (yLast > osY + near) position = "below_30";
    else if (Math.abs(yLast - osY) <= near) position = "near_30";
    else position = "between";
  } else if (yLast != null && obY != null) {
    const near = Math.max(4, Math.abs((osY ?? obY + 40) - obY) * 0.12);
    if (yLast < obY - near) position = "above_70";
    else if (Math.abs(yLast - obY) <= near) position = "near_70";
    else position = "between";
  } else if (yLast != null && osY != null) {
    const near = Math.max(4, Math.abs(osY - (obY ?? osY - 40)) * 0.12);
    if (yLast > osY + near) position = "below_30";
    else if (Math.abs(yLast - osY) <= near) position = "near_30";
    else position = "between";
  }
  let direction = "unknown";
  if (yLast != null && yPrev != null) {
    const delta = yPrev - yLast;
    if (delta > 1.5) direction = "up";
    else if (delta < -1.5) direction = "down";
    else direction = "flat";
  }
  let leavingOverbought = null;
  let leavingOversold = null;
  if (yLast != null && yPrev != null && obY != null) {
    leavingOverbought = yPrev <= obY && yLast > obY || position === "near_70" && direction === "down";
  }
  if (yLast != null && yPrev != null && osY != null) {
    leavingOversold = yPrev >= osY && yLast < osY || position === "near_30" && direction === "up";
  }
  return {
    rsiLineDetected: rsiDetected,
    overboughtLineDetected: obDetected,
    oversoldLineDetected: osDetected,
    position,
    direction,
    leavingOverbought,
    leavingOversold,
    valueEstimateAllowed: false
  };
}

// src/__dbg_visual__.ts
function setPx(buf, w, h, x, y, c) {
  const xi = Math.round(x), yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= w || yi >= h) return;
  const i = (yi * w + xi) * 4;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
  buf[i + 3] = c[3];
}
function drawLine(buf, w, h, x0, y0, x1, y1, c, thickness = 2) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    for (let dx = -thickness; dx <= thickness; dx++) {
      for (let dy = -thickness; dy <= thickness; dy++) {
        if (Math.abs(dx) + Math.abs(dy) <= thickness) setPx(buf, w, h, x + dx, y + dy, c);
      }
    }
  }
}
function drawRect(buf, w, h, x, y, rw, rh, c) {
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(h, Math.ceil(y + rh)); yy++) {
    for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(w, Math.ceil(x + rw)); xx++) {
      setPx(buf, w, h, xx, yy, c);
    }
  }
}
function makeSyntheticChart() {
  const width2 = 1200;
  const height2 = 800;
  const data2 = new Uint8ClampedArray(width2 * height2 * 4);
  for (let i = 0; i < width2 * height2; i++) {
    data2[i * 4] = 14;
    data2[i * 4 + 1] = 16;
    data2[i * 4 + 2] = 24;
    data2[i * 4 + 3] = 255;
  }
  const chart = { x: 60, y: 60, w: 980, h: 460 };
  const rsiPanel = { x: 60, y: 570, w: 980, h: 150 };
  const candleW = 12;
  for (let gx = chart.x; gx < chart.x + chart.w; gx += 60) for (let gy = chart.y; gy < chart.y + chart.h; gy += 4) setPx(data2, width2, height2, gx, gy, [40, 45, 55, 255]);
  for (let gy = chart.y; gy < chart.y + chart.h; gy += 50) for (let gx = chart.x; gx < chart.x + chart.w; gx += 4) setPx(data2, width2, height2, gx, gy, [40, 45, 55, 255]);
  const closes = [];
  let price = 260;
  const yOf = (p) => chart.y + (340 - p) * (chart.h / 180);
  for (let i = 0; i < 70; i++) {
    const open = price;
    const drift = i < 45 ? 3 : -1.5;
    const close = open + drift + Math.sin(i / 3) * 1.2;
    const high = Math.max(open, close) + 4;
    const low = Math.min(open, close) - 4;
    closes.push(close);
    const x = chart.x + 30 + i * 13;
    const oY = yOf(open), cY = yOf(close), hY = yOf(high), lY = yOf(low);
    const color = close >= open ? [0, 200, 120, 255] : [255, 70, 70, 255];
    drawLine(data2, width2, height2, x + candleW / 2, hY, x + candleW / 2, lY, color, 2);
    const top = Math.min(oY, cY);
    const bot = Math.max(oY, cY);
    drawRect(data2, width2, height2, x, top, candleW, Math.max(6, bot - top), color);
    price = close;
  }
  for (let i = 1; i < closes.length; i++) {
    const x0 = chart.x + 30 + (i - 1) * 13 + candleW / 2;
    const x1 = chart.x + 30 + i * 13 + candleW / 2;
    const ema = (period, idx) => {
      const slice = closes.slice(Math.max(0, idx - period + 1), idx + 1);
      return slice.reduce((a, b) => a + b, 0) / slice.length;
    };
    drawLine(data2, width2, height2, x0, yOf(ema(100, i - 1)), x1, yOf(ema(100, i)), [255, 140, 0, 255], 2);
    drawLine(data2, width2, height2, x0, yOf(ema(50, i - 1)), x1, yOf(ema(50, i)), [0, 191, 255, 255], 2);
    drawLine(data2, width2, height2, x0, yOf(ema(20, i - 1)), x1, yOf(ema(20, i)), [255, 215, 0, 255], 2);
  }
  for (let i = 20; i < closes.length; i++) {
    const x0 = chart.x + 30 + (i - 1) * 13 + candleW / 2;
    const x1 = chart.x + 30 + i * 13 + candleW / 2;
    const s0 = closes.slice(i - 20, i);
    const s1 = closes.slice(i - 19, i + 1);
    const m0 = s0.reduce((a, b) => a + b, 0) / s0.length;
    const m1 = s1.reduce((a, b) => a + b, 0) / s1.length;
    const sd0 = Math.sqrt(s0.reduce((a, b) => a + (b - m0) ** 2, 0) / s0.length);
    const sd1 = Math.sqrt(s1.reduce((a, b) => a + (b - m1) ** 2, 0) / s1.length);
    drawLine(data2, width2, height2, x0, yOf(m0 + 2.8 * sd0), x1, yOf(m1 + 2.8 * sd1), [0, 229, 255, 255], 2);
    drawLine(data2, width2, height2, x0, yOf(m0), x1, yOf(m1), [160, 160, 160, 255], 2);
    drawLine(data2, width2, height2, x0, yOf(m0 - 2.8 * sd0), x1, yOf(m1 - 2.8 * sd1), [0, 229, 255, 255], 2);
  }
  drawRect(data2, width2, height2, rsiPanel.x, rsiPanel.y, rsiPanel.w, rsiPanel.h, [18, 20, 30, 255]);
  const rsiY = (v) => rsiPanel.y + (1 - v / 100) * rsiPanel.h;
  drawLine(data2, width2, height2, rsiPanel.x, rsiY(70), rsiPanel.x + rsiPanel.w, rsiY(70), [255, 82, 82, 255], 2);
  drawLine(data2, width2, height2, rsiPanel.x, rsiY(30), rsiPanel.x + rsiPanel.w, rsiY(30), [0, 200, 83, 255], 2);
  for (let i = 1; i < closes.length; i++) {
    const x0 = rsiPanel.x + 30 + (i - 1) * 13 + candleW / 2;
    const x1 = rsiPanel.x + 30 + i * 13 + candleW / 2;
    const v0 = 48 + 20 * Math.sin(i / 6) + (i > 45 ? -12 : 8);
    const v1 = 48 + 20 * Math.sin((i + 1) / 6) + (i + 1 > 45 ? -12 : 8);
    drawLine(data2, width2, height2, x0, rsiY(v0), x1, rsiY(v1), [192, 132, 252, 255], 2);
  }
  return { width: width2, height: height2, data: data2 };
}
var { width, height, data } = makeSyntheticChart();
var ex = extractChartFromImageData(width, height, data);
console.log("extraction", ex.candles.length, ex.chartArea, "price", ex.priceMin, ex.priceMax);
var count = 0;
for (const x of [0, 30, 40, 54, 60, 80, 100]) {
  for (const y of [0, 20, 40, 60, 80, 100]) {
    for (const w of [900, 950, 980, 1e3, 1050, 1100, 1160]) {
      for (const h of [300, 340, 380, 420, 460, 500, 540, 580, 620, 660]) {
        const area = { x, y, width: w, height: h };
        const rec = recognizeVisualIndicatorsFromPixels(width, height, data, { ...ex, chartArea: area });
        const st = (id) => rec.indicators.find((i) => i.indicator === id)?.status ?? "-";
        const ok = ["EMA20", "EMA50", "EMA100"].every((id) => ["IDENTIFICADO", "PARCIAL"].includes(st(id))) && ["BB_UPPER", "BB_MIDDLE", "BB_LOWER"].every((id) => ["IDENTIFICADO", "PARCIAL"].includes(st(id))) && ["RSI", "RSI_OB", "RSI_OS"].every((id) => ["IDENTIFICADO", "PARCIAL"].includes(st(id)));
        if (ok) {
          count++;
          if (count <= 25) console.log("ALL OK", JSON.stringify(area), "BB", st("BB_UPPER"), st("BB_MIDDLE"), st("BB_LOWER"), "RSI", st("RSI"), st("RSI_OB"), st("RSI_OS"));
        }
      }
    }
  }
}
console.log("total ok areas", count);
