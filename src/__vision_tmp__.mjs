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
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Falha ao carregar imagem para an\xE1lise visual."));
    img.src = dataUrl;
  });
}
function detectIqOptionLayout(classified, width, height) {
  const startX = Math.floor(width * 0.7);
  const minRun = Math.floor(height * 0.085);
  const cols = [];
  for (let x = startX; x < width; x++) {
    let run = 0;
    let best2 = 0;
    for (let y = 0; y < height; y++) {
      if (classified[y * width + x]) {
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
  const minCount = Math.max(18, Math.round(width * 0.012));
  const minSpan = Math.round(width * 0.035);
  if (best.count < minCount || best.x1 - best.x0 < minSpan) return null;
  const rightCut = Math.max(Math.round(width * 0.5), best.x0 - 4);
  const leftCut = Math.max(0, Math.round(width * 0.088));
  const topCut = Math.max(0, Math.round(height * 0.16));
  const bottomCut = Math.min(height, Math.round(height * 0.845));
  if (rightCut - leftCut < 80 || bottomCut - topCut < 80) return null;
  return { x: leftCut, y: topCut, width: rightCut - leftCut, height: bottomCut - topCut };
}
function fallbackChartArea(width, height) {
  const left = Math.round(width * 0.03);
  const top = Math.round(height * 0.05);
  const right = Math.round(width * 0.97);
  const bottom = Math.round(height * 0.9);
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
function detectMainBandArea(fullData, width, height) {
  const step = 2;
  const rowCount = Math.ceil(height / step);
  const rowCounts = new Array(rowCount).fill(0);
  const rowMinX = new Array(rowCount).fill(width);
  const rowMaxX = new Array(rowCount).fill(0);
  let found = 0;
  for (let y2 = 0; y2 < height; y2 += step) {
    const ri = Math.floor(y2 / step);
    for (let x2 = 0; x2 < width; x2 += step) {
      const i = (y2 * width + x2) * 4;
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
      const y2 = Math.min(height - 1, ri * step);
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
    if (last && b.y0 - last.y1 <= Math.max(12, height * 0.025)) {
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
    const scoreB = b.total + areaB * 0.02 + (b.y0 < height * 0.55 ? b.total * 0.25 : 0);
    const scoreC = chosen.total + areaC * 0.02 + (chosen.y0 < height * 0.55 ? chosen.total * 0.25 : 0);
    if (scoreB > scoreC) chosen = b;
  }
  if (!chosen || chosen.maxX - chosen.minX < 40 || chosen.y1 - chosen.y0 < 30) return null;
  const padX = Math.round(width * 0.03);
  const padY = Math.round(height * 0.04);
  const x = clamp(chosen.minX - padX, 0, width - 1);
  const y = clamp(chosen.y0 - padY, 0, height - 1);
  const right = clamp(chosen.maxX + padX, 0, width - 1);
  const bottom = clamp(chosen.y1 + padY, y + 40, height - 1);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}
function detectChartArea(fullData, classified, width, height) {
  const iq = detectIqOptionLayout(classified, width, height);
  if (iq) return iq;
  return detectMainBandArea(fullData, width, height) ?? fallbackChartArea(width, height);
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
function extractChartFromImageData(width, height, fullData) {
  const classified = new Uint8Array(width * height);
  for (let p = 0, i = 0; p < width * height; p++, i += 4) {
    if (fullData[i + 3] < 10) continue;
    classified[p] = classifyCandlePixel(fullData[i], fullData[i + 1], fullData[i + 2]);
  }
  const area = detectChartArea(fullData, classified, width, height);
  const areaW = area.width;
  const areaH = area.height;
  const mask = new Uint8Array(areaW * areaH);
  for (let y = 0; y < areaH; y++) {
    const srcRow = (area.y + y) * width + area.x;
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
  const timeframeInfo = detectTimeframeHint(width, height);
  const marketType = detectMarketTypeFromPixels(fullData, width, height, area);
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
    imageWidth: width,
    imageHeight: height,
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
async function extractChartFromImage(dataUrl) {
  const img = await loadImage(dataUrl);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      ok: false,
      imageWidth: width,
      imageHeight: height,
      chartArea: null,
      candles: [],
      priceMin: 0,
      priceMax: 1,
      scale: "pixel-normalized",
      timeframe: "UNKNOWN",
      timeframeReason: "Canvas 2D indispon\xEDvel para an\xE1lise visual.",
      asset: null,
      marketType: "unknown",
      qualityScore: 0,
      qualityIssues: ["Canvas 2D indispon\xEDvel."],
      notes: []
    };
  }
  ctx.drawImage(img, 0, 0, width, height);
  const full = ctx.getImageData(0, 0, width, height);
  return extractChartFromImageData(width, height, full.data);
}
function foundColoredPixelRatioFromMask(mask) {
  let colored = 0;
  for (let i = 0; i < mask.length; i += 4) {
    if (mask[i]) colored++;
  }
  return mask.length === 0 ? 0 : colored / (mask.length / 4);
}
function summarizeExtraction(extraction) {
  const lines = [];
  lines.push(`Candles detectados: ${extraction.candles.length}`);
  lines.push(`\xC1rea do gr\xE1fico: ${extraction.chartArea ? `${extraction.chartArea.width}x${extraction.chartArea.height}px` : "n\xE3o identificada"}`);
  lines.push(`Escala: ${extraction.scale === "pixel-normalized" ? "normalizada por pixels (estimativa visual)" : "estimada por eixo"}`);
  lines.push(`Qualidade da imagem: ${extraction.qualityScore}%`);
  if (extraction.timeframe !== "UNKNOWN") lines.push(`Timeframe: ${extraction.timeframe}`);
  lines.push(...extraction.notes);
  lines.push(...extraction.qualityIssues);
  return lines;
}
function buildVisualSpecialist(extraction, recognition) {
  const candles = extraction.candles;
  const last = candles[candles.length - 1];
  const green = candles.filter((c) => c.color === "green").length;
  const red = candles.filter((c) => c.color === "red").length;
  const doji = candles.filter((c) => c.color === "doji").length;
  const recent = candles.slice(-5);
  const recentGreen = recent.filter((c) => c.color === "green").length;
  const recentRed = recent.filter((c) => c.color === "red").length;
  let direction = "WAIT";
  if (recentGreen >= 4 && recentRed <= 1) direction = "CALL";
  else if (recentRed >= 4 && recentGreen <= 1) direction = "PUT";
  else if (last?.color === "green" && recentGreen > recentRed + 1) direction = "CALL";
  else if (last?.color === "red" && recentRed > recentGreen + 1) direction = "PUT";
  const evidences = [
    { label: "Candles detectados", value: String(candles.length) },
    { label: "Verdes / Vermelhos / Doji", value: `${green} / ${red} / ${doji}` },
    { label: "\xDAltimos 5 candles", value: `${recentGreen} verdes, ${recentRed} vermelhos` },
    { label: "Escala", value: extraction.scale === "pixel-normalized" ? "Normalizada por pixels (estimativa visual)" : "Estimada por eixo" },
    { label: "\xC1rea do gr\xE1fico", value: extraction.chartArea ? `${extraction.chartArea.width}x${extraction.chartArea.height}px` : "N\xE3o identificada" }
  ];
  if (last) {
    evidences.push({ label: "\xDAltimo candle", value: `${last.color.toUpperCase()} (O:${last.open.toFixed(4)} H:${last.high.toFixed(4)} L:${last.low.toFixed(4)} C:${last.close.toFixed(4)})` });
    evidences.push({ label: "\xDAltimo candle em forma\xE7\xE3o", value: last.possiblyForming ? "Poss\xEDvel" : "N\xE3o aparente" });
  }
  const missing = [];
  if (candles.length < 10) missing.push("Poucos candles detectados para leitura visual confi\xE1vel.");
  if (extraction.scale === "pixel-normalized") missing.push("Escala de pre\xE7o real n\xE3o confirmada por OCR/eixo (usando normaliza\xE7\xE3o visual).");
  if (extraction.timeframe === "UNKNOWN") missing.push("Timeframe n\xE3o identificado automaticamente na imagem.");
  if (extraction.marketType === "unknown") missing.push("Tipo de mercado (OTC/standard) n\xE3o identificado automaticamente.");
  if (recognition) {
    const identified = recognition.indicators.filter((i) => i.status === "IDENTIFICADO");
    const partial = recognition.indicators.filter((i) => i.status === "PARCIAL");
    evidences.push({ label: "Reconhecimento de indicadores (cores)", value: `${identified.length} identificado(s), ${partial.length} parcial(is)` });
    evidences.push({ label: "Plataforma (paleta)", value: `${recognition.platformUsed}${recognition.platformAutoDetected ? " (auto)" : " (manual)"}` });
    if (recognition.platformDetected && recognition.platformDetected !== "unknown") {
      evidences.push({ label: "Plataforma detectada", value: recognition.platformDetected });
    }
    evidences.push({ label: "Legenda detectada", value: recognition.legend.detected ? `Sim (${recognition.legend.entries.length} entrada(s))` : "N\xE3o" });
    if (recognition.panels.length > 0) {
      evidences.push({ label: "Pain\xE9is detectados", value: recognition.panels.map((p) => p.kind).join(", ") });
    }
    for (const ind of recognition.indicators) {
      const conf = ind.confidenceReasons?.length ? ` | motivos: ${ind.confidenceReasons.filter((r) => r.impact !== 0).slice(0, 3).map((r) => `${r.factor}:${r.impact > 0 ? "+" : ""}${r.impact}`).join(", ")}` : "";
      const legend = ind.legendMatch?.matched ? ` | legenda:${ind.legendMatch.text ?? "ok"}` : "";
      const amb = ind.ambiguous ? " | amb\xEDguo/candidato" : "";
      evidences.push({ label: `${ind.name}`, value: `${ind.status}${ind.detectedColor ? ` (${ind.detectedColor})` : ""}${legend}${amb}${conf}` });
    }
    if (recognition.warnings.length > 0) {
      missing.push(...recognition.warnings.slice(0, 4));
    }
  }
  return {
    id: "visual",
    name: "IA 01 - Vis\xE3o do Gr\xE1fico",
    role: "Extra\xE7\xE3o visual de candles, OHLC aproximado e reconhecimento de indicadores por cor/posi\xE7\xE3o/geometria/legenda",
    status: extraction.ok ? "ok" : "blocked",
    direction,
    technicalConfidence: clamp(Math.round(extraction.qualityScore * 0.55 + (recognition?.overallQuality ?? 0) * 0.2), 0, 85),
    dataQuality: clamp(Math.round(extraction.qualityScore * 0.75 + (recognition?.overallQuality ?? 0) * 0.25), 0, 100),
    evidences,
    missing,
    justification: [
      `Extra\xE7\xE3o visual concluiu com ${candles.length} candles detectados.`,
      recognition ? `Reconhecimento de indicadores por cor: ${recognition.indicators.filter((i) => i.status === "IDENTIFICADO").length} identificado(s), ${recognition.indicators.filter((i) => i.status === "PARCIAL").length} parcial(is).` : "",
      recognition ? `Plataforma: ${recognition.platformUsed}${recognition.platformAutoDetected ? " (auto)" : " (manual)"}; legenda: ${recognition.legend.detected ? "detectada" : "n\xE3o detectada"}.` : "",
      extraction.notes[0] ?? "",
      extraction.qualityIssues[0] ?? "",
      "A dire\xE7\xE3o visual isolada n\xE3o \xE9 confirma\xE7\xE3o de entrada; serve como base para os demais especialistas."
    ].filter(Boolean).join(" "),
    meta: {
      imageWidth: extraction.imageWidth,
      imageHeight: extraction.imageHeight,
      candlesDetected: candles.length,
      qualityScore: extraction.qualityScore,
      colorRecognition: recognition ?? null
    }
  };
}
export {
  buildVisualSpecialist,
  extractChartFromImage,
  extractChartFromImageData,
  summarizeExtraction
};
