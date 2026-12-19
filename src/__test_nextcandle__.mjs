// src/lib/engine/utils.ts
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function avg(values) {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}
function formatNum(value, digits = 2) {
  if (value === null || value === void 0 || !Number.isFinite(value)) return "N/D";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// src/lib/engine/ta.ts
function trueRange(highs, lows, closes) {
  const out = [];
  for (let i = 0; i < highs.length; i++) {
    if (i === 0) {
      out.push(highs[i] - lows[i]);
      continue;
    }
    const hl = highs[i] - lows[i];
    const hc = Math.abs(highs[i] - closes[i - 1]);
    const lc = Math.abs(lows[i] - closes[i - 1]);
    out.push(Math.max(hl, hc, lc));
  }
  return out;
}
function atr(highs, lows, closes, period = 14) {
  const tr = trueRange(highs, lows, closes);
  const out = Array(tr.length).fill(null);
  if (tr.length < period) return out;
  let prev = avg(tr.slice(0, period));
  out[period - 1] = prev;
  for (let i = period; i < tr.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}
function adx(highs, lows, closes, period = 14) {
  const len = highs.length;
  const out = Array(len).fill(null);
  if (len < period * 2) return out;
  const plusDM = [0];
  const minusDM = [0];
  for (let i = 1; i < len; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  const tr = trueRange(highs, lows, closes);
  let trSmooth = sum(tr.slice(1, period + 1));
  let plusSmooth = sum(plusDM.slice(1, period + 1));
  let minusSmooth = sum(minusDM.slice(1, period + 1));
  const dxValues = [];
  for (let i = period + 1; i < len; i++) {
    trSmooth = trSmooth - trSmooth / period + tr[i];
    plusSmooth = plusSmooth - plusSmooth / period + plusDM[i];
    minusSmooth = minusSmooth - minusSmooth / period + minusDM[i];
    const plusDI = trSmooth === 0 ? 0 : 100 * plusSmooth / trSmooth;
    const minusDI = trSmooth === 0 ? 0 : 100 * minusSmooth / trSmooth;
    const denom = plusDI + minusDI;
    const dx = denom === 0 ? 0 : 100 * Math.abs(plusDI - minusDI) / denom;
    dxValues.push(dx);
    if (dxValues.length >= period) {
      const slice = dxValues.slice(-period);
      out[i] = avg(slice);
    }
  }
  return out;
}
function lastValue(values) {
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) return v;
  }
  return null;
}
function linearRegressionSlope(values, period) {
  if (values.length < period || period < 2) return null;
  const slice = values.slice(-period);
  const n = slice.length;
  const meanX = (n - 1) / 2;
  const meanY = avg(slice);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (slice[i] - meanY);
    den += (i - meanX) ** 2;
  }
  if (den === 0) return 0;
  return num / den;
}

// src/lib/engine/patterns.ts
var bodyPct = (c) => c.range > 0 ? c.body / c.range : 0;
var upperPct = (c) => c.range > 0 ? c.upperWick / c.range : 0;
var lowerPct = (c) => c.range > 0 ? c.lowerWick / c.range : 0;
var isGreen = (c) => c.color === "green" || c.color !== "red" && c.close > c.open;
var isRed = (c) => c.color === "red" || c.color !== "green" && c.close < c.open;
var isDoji = (c) => bodyPct(c) <= 0.1;
var mid = (c) => (c.open + c.close) / 2;
var tolOf = (a, b) => Math.max(a.range, b.range, 1e-4) * 0.12;
function zoneSuffix(ctx, side) {
  if (side === "PUT") {
    if (ctx.inSupplyZone) return " em Zona de Supply";
    if (ctx.nearResistance) return " em Resist\xEAncia";
    if (ctx.trendUp) return " no Topo (Revers\xE3o)";
    return "";
  }
  if (ctx.inDemandZone) return " em Zona de Demand";
  if (ctx.nearSupport) return " em Suporte";
  if (ctx.trendDown) return " no Fundo (Revers\xE3o)";
  return "";
}
function detectAllPatterns(candles, ctx = {}) {
  const hits = [];
  if (candles.length < 2) return hits;
  const n = candles.length;
  const last = candles[n - 1];
  const prev = candles[n - 2];
  const prev2 = n >= 3 ? candles[n - 3] : void 0;
  const prev3 = n >= 4 ? candles[n - 4] : void 0;
  const prev4 = n >= 5 ? candles[n - 5] : void 0;
  const trendUp = !!ctx.trendUp;
  const trendDown = !!ctx.trendDown;
  const nearSup = !!(ctx.nearSupport || ctx.inDemandZone);
  const nearRes = !!(ctx.nearResistance || ctx.inSupplyZone);
  const bLast = bodyPct(last);
  const uLast = upperPct(last);
  const lLast = lowerPct(last);
  const bPrev = bodyPct(prev);
  const uPrev = upperPct(prev);
  const lPrev = lowerPct(prev);
  const rng = (c) => Math.max(c.range, 1e-4);
  const add = (name, direction, score, category, confirmed, quality, confidence, detail, confirmation, invalidation, why, triggerLabel) => {
    const baseLabel = triggerLabel ?? name;
    const withZone = direction === "WAIT" ? baseLabel : `${baseLabel}${zoneSuffix(ctx, direction)}`;
    hits.push({
      name,
      direction,
      score,
      category,
      confirmed,
      quality,
      confidence: clamp(Math.round(confidence), 20, 95),
      detail,
      confirmation,
      invalidation,
      why,
      triggerLabel: withZone
    });
  };
  if (isDoji(last)) {
    add(
      "Doji",
      "WAIT",
      0.55,
      "indecision",
      false,
      "C",
      bLast < 0.03 ? 52 : 56,
      `Corpo ${formatNum(bLast * 100, 1)}% do range (abertura e fechamento praticamente iguais).`,
      "Aguardar rompimento confirmado da m\xE1xima/m\xEDnima do Doji com corpo.",
      "Operar dentro do range do Doji sem confirma\xE7\xE3o.",
      "Equil\xEDbrio entre compradores e vendedores; pr\xF3ximo candle define dire\xE7\xE3o.",
      "Doji (Indecis\xE3o)"
    );
  }
  if (!isDoji(last) && bLast <= 0.26 && uLast >= 0.28 && lLast >= 0.28) {
    add(
      "Spinning Top",
      "WAIT",
      0.45,
      "indecision",
      false,
      "C",
      52,
      `Corpo pequeno (${formatNum(bLast * 100, 1)}%) com pavios relevante em ambos os lados.`,
      "Aguardar candle de confirma\xE7\xE3o com corpo dominante.",
      "Operar sem rompimento do range do Spinning Top.",
      "Indecis\xE3o/compress\xE3o de volatilidade.",
      "Spinning Top (Indecis\xE3o)"
    );
  }
  if (uLast >= 0.45 && bLast <= 0.35 && lLast <= 0.25 && (trendUp || nearRes || last.color === "red")) {
    const strength = 1.35 + (nearRes ? 0.45 : 0) + (trendUp ? 0.15 : 0);
    add(
      "Shooting Star",
      "PUT",
      strength,
      "reversal",
      true,
      nearRes ? "A" : "B",
      (nearRes ? 82 : 70) + (trendUp ? 4 : 0),
      `Pavio superior longo (${formatNum(uLast * 100, 1)}% do range), corpo pequeno (${formatNum(bLast * 100, 1)}%) e fechamento fr\xE1gil.`,
      `Pr\xF3ximo candle fechar abaixo da m\xEDnima (${formatNum(last.low, 5)}) com corpo vermelho.`,
      `Rompimento acima da m\xE1xima (${formatNum(last.high, 5)}) invalida a rejei\xE7\xE3o.`,
      "Vendedores rejeitaram pre\xE7os elevados; pavio superior longo sinaliza press\xE3o vendedora.",
      "Shooting Star"
    );
  } else if (uLast >= 0.5 && bLast <= 0.4 && lLast <= 0.2 && bLast > 0.1) {
    add(
      "Long Upper Shadow",
      "PUT",
      0.75 + (nearRes ? 0.25 : 0),
      "reversal",
      false,
      "C",
      nearRes ? 64 : 56,
      `Sombra superior muito longa (${formatNum(uLast * 100, 1)}%) com corpo reduzido.`,
      "Confirma\xE7\xE3o com fechamento abaixo da m\xEDnima do candle.",
      "Fechamento acima da m\xE1xima do pavio.",
      "Rejei\xE7\xE3o de pre\xE7os altos (sinal fraco isolado; exige confirma\xE7\xE3o).",
      "Long Upper Shadow"
    );
  }
  if (isDoji(last) && uLast >= 0.55 && lLast <= 0.12 && last.upperWick > last.body * 3) {
    add(
      "Gravestone Doji",
      "PUT",
      1.15 + (nearRes ? 0.4 : trendUp ? 0.2 : 0),
      "reversal",
      true,
      nearRes ? "A" : "B",
      nearRes ? 80 : 68,
      `Doji com pavio superior dominante (${formatNum(uLast * 100, 1)}%) e sem pavio inferior relevante.`,
      "Pr\xF3ximo candle fechar abaixo da m\xEDnima do Gravestone.",
      "Fechamento acima da m\xE1xima do Gravestone.",
      "Tentativa de alta totalmente rejeitada; vendedores assumiram o controle.",
      "Gravestone Doji"
    );
  }
  if (lLast >= 0.45 && bLast <= 0.35 && uLast <= 0.25 && trendUp && !nearSup) {
    add(
      "Hanging Man",
      "PUT",
      1 + (nearRes ? 0.25 : 0),
      "reversal",
      false,
      "B",
      66,
      `Pavio inferior longo (${formatNum(lLast * 100, 1)}%) ap\xF3s sequ\xEAncia de alta, com corpo pequeno no topo.`,
      "Pr\xF3ximo candle fechar abaixo da m\xEDnima do Hanging Man.",
      "Fechamento acima da m\xE1xima do candle.",
      "Apesar da defesa inferior, a forma\xE7\xE3o no topo da alta sugere perda de for\xE7a compradora.",
      "Hanging Man"
    );
  }
  if (isGreen(prev) && isRed(last) && last.open >= prev.close && last.close <= prev.open && last.body > prev.body * 1.05 && bPrev >= 0.25 && bLast >= 0.35) {
    add(
      "Bearish Engulfing",
      "PUT",
      1.7 + (nearRes ? 0.4 : trendUp ? 0.2 : 0),
      "reversal",
      true,
      nearRes ? "A" : "B",
      nearRes ? 85 : 77,
      `Candle vermelho engolfou o corpo verde anterior (${formatNum(bLast * 100, 1)}% vs ${formatNum(bPrev * 100, 1)}%).`,
      `Pr\xF3ximo candle fechar abaixo de ${formatNum(last.low, 5)} confirmando a perda de controle.`,
      `Fechamento acima de ${formatNum(last.high, 5)} anula o engolfo de baixa.`,
      "Vendedores dominaram todo o corpo do candle anterior; revers\xE3o/continua\xE7\xE3o vendedora.",
      "Bearish Engulfing"
    );
  }
  if (isGreen(prev) && isRed(last) && bPrev >= 0.4 && last.open >= prev.high - rng(prev) * 0.05 && last.close < mid(prev) && last.close > prev.open + (prev.close - prev.open) * 0.05 && bLast >= 0.35) {
    add(
      "Dark Cloud Cover",
      "PUT",
      1.45 + (nearRes ? 0.35 : 0),
      "reversal",
      true,
      "A",
      nearRes ? 82 : 75,
      `Candle vermelho abriu acima do fechamento anterior e fechou abaixo da metade do candle verde (${formatNum(last.close, 5)} < ${formatNum(mid(prev), 5)}).`,
      "Pr\xF3ximo candle fechar abaixo da m\xEDnima do candle vermelho.",
      "Fechamento acima da m\xE1xima do candle vermelho.",
      "A alta foi rapidamente absorvida por vendedores (nuvem escura).",
      "Dark Cloud Cover"
    );
  }
  const sameHighs = Math.abs(last.high - prev.high) <= tolOf(last, prev);
  const sameLows = Math.abs(last.low - prev.low) <= tolOf(last, prev);
  const bothSidesTweezer = sameHighs && sameLows;
  if (!bothSidesTweezer && sameHighs && uLast >= 0.35 && uPrev >= 0.35 && bLast <= 0.5 && bPrev <= 0.5 && (trendUp || nearRes)) {
    add(
      "Tweezer Tops",
      "PUT",
      0.9 + (nearRes ? 0.3 : 0),
      "reversal",
      false,
      "B",
      nearRes ? 72 : 62,
      `Duas m\xE1ximas equivalentes (${formatNum(last.high, 5)} / ${formatNum(prev.high, 5)}) com rejei\xE7\xE3o superior.`,
      "Fechamento abaixo da m\xEDnima dos dois candles.",
      "Rompimento acima da m\xE1xima dupla.",
      "Topo duplo de pavio indica defesa vendedora na mesma regi\xE3o.",
      "Tweezer Tops"
    );
  }
  const prevBodyTop = Math.max(prev.open, prev.close);
  const prevBodyBot = Math.min(prev.open, prev.close);
  const lastBodyTop = Math.max(last.open, last.close);
  const lastBodyBot = Math.min(last.open, last.close);
  if (isGreen(prev) && bPrev >= 0.35 && lastBodyTop <= prevBodyTop + rng(prev) * 0.03 && lastBodyBot >= prevBodyBot - rng(prev) * 0.03 && last.body < prev.body * 0.8) {
    if (isDoji(last) && last.body <= prev.body * 0.2) {
      add(
        "Bearish Harami Cross",
        "PUT",
        1.05 + (nearRes ? 0.25 : 0),
        "reversal",
        false,
        "B",
        nearRes ? 74 : 64,
        "Doji contido dentro do corpo verde anterior (Harami Cross de baixa).",
        "Fechamento abaixo da m\xEDnima do candle m\xE3e.",
        "Fechamento acima da m\xE1xima do candle m\xE3e.",
        "\xCDmpeto comprador interrompido por completo; indecis\xE3o no topo.",
        "Bearish Harami Cross"
      );
    } else if (isRed(last)) {
      add(
        "Bearish Harami",
        "PUT",
        0.9 + (nearRes ? 0.25 : trendUp ? 0.15 : 0),
        "reversal",
        false,
        "B",
        nearRes ? 72 : 62,
        "Corpo vermelho menor contido no corpo verde anterior (desacelera\xE7\xE3o compradora).",
        "Fechamento abaixo da m\xEDnima do candle m\xE3e.",
        "Fechamento acima da m\xE1xima do candle m\xE3e.",
        "Compradores perderam for\xE7a dentro do corpo anterior.",
        "Bearish Harami"
      );
    }
  }
  if (isGreen(prev) && isRed(last) && bPrev >= 0.7 && uPrev <= 0.15 && lPrev <= 0.15 && bLast >= 0.7 && uLast <= 0.15 && lLast <= 0.15) {
    add(
      "Bearish Kicking",
      "PUT",
      1.2 + (nearRes ? 0.25 : 0),
      "reversal",
      true,
      "A",
      76,
      "Marubozu verde seguido de marubozu vermelho (virada brusca de controle).",
      "Continua\xE7\xE3o abaixo da m\xEDnima do marubozu vermelho.",
      "Fechamento acima da m\xE1xima do marubozu vermelho.",
      "Mudan\xE7a abrupta de controle para vendedores.",
      "Bearish Kicking"
    );
  }
  if (prev2 && isGreen(prev2) && bodyPct(prev2) >= 0.45 && bPrev <= 0.35 && isRed(last) && last.close < mid(prev2) && bLast >= 0.35) {
    const dojiStar = bPrev <= 0.1;
    const gap = prev.low > prev2.high - rng(prev2) * 0.05;
    const name = dojiStar ? "Evening Doji Star" : gap ? "Evening Window Star" : "Evening Star";
    add(
      name,
      "PUT",
      1.55 + (nearRes ? 0.35 : 0) + (dojiStar ? 0.1 : 0),
      "reversal",
      true,
      "A",
      nearRes ? 85 : 78,
      `Padr\xE3o de 3 candles: candle verde forte, ${dojiStar ? "Doji" : "candle de indecis\xE3o"} no topo e candle vermelho fechando abaixo da metade do primeiro.`,
      "Continua\xE7\xE3o abaixo da m\xEDnima do terceiro candle.",
      `Retorno acima de ${formatNum(prev2.high, 5)} invalida o padr\xE3o.`,
      "Alta perde for\xE7a no topo e vendedores confirmam a revers\xE3o.",
      dojiStar ? "Evening Doji Star" : "Evening Star"
    );
  }
  if (prev2 && isRed(prev2) && isRed(prev) && isRed(last) && prev.close < prev2.close && last.close < prev.close && bodyPct(prev2) >= 0.45 && bPrev >= 0.45 && bLast >= 0.45 && lLast >= 0.25 && prev2.close < prev2.open) {
    add(
      "Three Black Crows",
      "PUT",
      1.5 + (trendDown ? 0.2 : 0),
      "reversal",
      false,
      "A",
      78,
      "Tr\xEAs candles vermelhos consecutivos com fechamentos descendentes e corpos fortes.",
      "Pr\xF3ximo candle manter fechamento abaixo da m\xE9dia dos corpos.",
      "Candle de revers\xE3o (engolfo de alta) ou fechamento acima da m\xE1xima do \xFAltimo.",
      "Press\xE3o vendedora cont\xEDnua e estruturada.",
      "Three Black Crows"
    );
  }
  if (prev2 && isGreen(prev2) && bPrev >= 0.35 && isRed(prev) && prev.body < prev2.body * 0.8 && isRed(last) && last.close < prev2.open) {
    add(
      "Three Inside Down",
      "PUT",
      1.35 + (nearRes ? 0.3 : 0),
      "reversal",
      true,
      "A",
      79,
      "Harami de baixa seguido de candle vermelho que fechou abaixo da abertura do primeiro candle.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do terceiro candle.",
      "Fechamento acima da m\xE1xima do primeiro candle.",
      "Confirma\xE7\xE3o de revers\xE3o baixista ap\xF3s Harami.",
      "Three Inside Down"
    );
  }
  if (prev2 && isGreen(prev2) && bPrev >= 0.3 && isRed(prev) && prev.open >= prev2.close && prev.close <= prev2.open && prev.body > prev2.body * 1.05 && isRed(last) && last.close < prev.low + rng(prev) * 0.1) {
    add(
      "Three Outside Down",
      "PUT",
      1.4 + (nearRes ? 0.3 : 0),
      "reversal",
      true,
      "A",
      80,
      "Engolfo de baixa seguido de continua\xE7\xE3o vendedora.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do terceiro candle.",
      "Fechamento acima da m\xE1xima do segundo candle.",
      "Vendedores confirmaram o engolfo com novo fechamento fraco.",
      "Three Outside Down"
    );
  }
  if (prev2 && isGreen(prev2) && isGreen(prev) && isGreen(last) && prev.close > prev2.close && last.close > prev.close) {
    const shrinking = last.body < prev.body && prev.body < prev2.body;
    const risingWicks = uLast + uPrev > (uPrev + upperPct(prev2)) * 0.9 && uLast >= 0.22 && uPrev >= 0.12;
    if (shrinking && risingWicks) {
      add(
        "Advance Block",
        "PUT",
        1.1 + (nearRes ? 0.3 : 0),
        "reversal",
        true,
        "B",
        66,
        "Tr\xEAs candles verdes ascendentes com corpos decrescentes e pavios superiores crescentes.",
        "Candle vermelho de confirma\xE7\xE3o fechando abaixo da m\xEDnima do \xFAltimo candle.",
        "Novo candle verde forte acima da m\xE1xima atual.",
        "Avan\xE7o perde for\xE7a a cada candle (bloco de avan\xE7o).",
        "Advance Block"
      );
    }
  }
  if (prev2 && isGreen(prev2) && isDoji(prev) && prev.low > Math.max(prev2.high, last.high) && isRed(last) && last.close < mid(prev2) && last.high < prev.low) {
    add(
      "Bearish Abandoned Baby",
      "PUT",
      1.6 + (nearRes ? 0.3 : 0),
      "reversal",
      true,
      "A",
      86,
      "Candle verde forte, Doji isolado acima (gap) e candle vermelho com gap de queda.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do terceiro candle.",
      "Retorno acima da m\xE1xima do Doji abandonado.",
      "Padr\xE3o raro de exaust\xE3o m\xE1xima da alta; revers\xE3o forte.",
      "Bearish Abandoned Baby"
    );
  }
  if (lLast >= 0.45 && bLast <= 0.35 && uLast <= 0.25 && !trendUp) {
    const strength = 1.35 + (nearSup ? 0.55 : 0) + (trendDown ? 0.15 : 0);
    add(
      "Hammer",
      "CALL",
      strength,
      "reversal",
      true,
      nearSup ? "A" : "B",
      nearSup ? 84 : 71,
      `Pavio inferior longo (${formatNum(lLast * 100, 1)}% do range) com corpo pequeno no topo (${formatNum(bLast * 100, 1)}%).`,
      `Pr\xF3ximo candle fechar acima da m\xE1xima do Hammer (${formatNum(last.high, 5)}).`,
      `Perda da m\xEDnima (${formatNum(last.low, 5)}) invalida a rejei\xE7\xE3o.`,
      "Compradores absorveram a press\xE3o vendedora e rejeitaram pre\xE7os baixos.",
      "Hammer + Rejei\xE7\xE3o de Suporte"
    );
  } else if (lLast >= 0.5 && bLast <= 0.4 && uLast <= 0.2 && bLast > 0.1) {
    add(
      "Long Lower Shadow",
      "CALL",
      0.75 + (nearSup ? 0.25 : 0),
      "reversal",
      false,
      "C",
      nearSup ? 64 : 56,
      `Sombra inferior muito longa (${formatNum(lLast * 100, 1)}%) com corpo reduzido.`,
      "Fechamento acima da m\xE1xima do candle.",
      "Fechamento abaixo da m\xEDnima do pavio.",
      "Rejei\xE7\xE3o de pre\xE7os baixos (sinal fraco isolado; exige confirma\xE7\xE3o).",
      "Long Lower Shadow"
    );
  }
  if (uLast >= 0.45 && bLast <= 0.35 && lLast <= 0.25 && (trendDown || nearSup) && !isRed(last)) {
    add(
      "Inverted Hammer",
      "CALL",
      1 + (nearSup ? 0.3 : 0) + (trendDown ? 0.15 : 0),
      "reversal",
      false,
      "B",
      nearSup ? 72 : 62,
      `Pavio superior longo (${formatNum(uLast * 100, 1)}%) ap\xF3s queda, com corpo pequeno pr\xF3ximo \xE0 m\xEDnima.`,
      "Confirma\xE7\xE3o: pr\xF3ximo candle verde fechando acima da m\xE1xima do Inverted Hammer.",
      "Perda da m\xEDnima do candle.",
      "Tentativa de recupera\xE7\xE3o ap\xF3s queda; compradores come\xE7am a reagir.",
      "Inverted Hammer"
    );
  }
  if (isDoji(last) && lLast >= 0.55 && uLast <= 0.12 && last.lowerWick > last.body * 3) {
    add(
      "Dragonfly Doji",
      "CALL",
      1.15 + (nearSup ? 0.4 : trendDown ? 0.2 : 0),
      "reversal",
      true,
      nearSup ? "A" : "B",
      nearSup ? 80 : 68,
      `Doji com pavio inferior dominante (${formatNum(lLast * 100, 1)}%) e sem pavio superior relevante.`,
      "Pr\xF3ximo candle fechar acima da m\xE1xima do Dragonfly.",
      "Fechamento abaixo da m\xEDnima do Dragonfly.",
      "Vendedores empurraram o pre\xE7o para baixo, mas compradores recuperaram tudo.",
      "Dragonfly Doji"
    );
  }
  if (isGreen(last) && bLast >= 0.6 && uLast <= 0.2 && last.open <= last.low + rng(last) * 0.12 && (trendDown || nearSup)) {
    add(
      "Bullish Belt Hold",
      "CALL",
      1.15 + (nearSup ? 0.35 : 0),
      "reversal",
      true,
      "B",
      nearSup ? 78 : 68,
      "Candle verde abriu junto \xE0 m\xEDnima e fechou com corpo dominante, sem devolver pre\xE7o.",
      "Continua\xE7\xE3o acima da m\xE1xima do candle.",
      "Fechamento abaixo da abertura/m\xEDnima do candle.",
      "Compradores assumiram o controle desde a abertura (Belt Hold de alta).",
      "Bullish Belt Hold"
    );
  }
  if (isRed(prev) && isGreen(last) && last.open <= prev.close && last.close >= prev.open && last.body > prev.body * 1.05 && bPrev >= 0.25 && bLast >= 0.35) {
    add(
      "Bullish Engulfing",
      "CALL",
      1.7 + (nearSup ? 0.4 : trendDown ? 0.2 : 0),
      "reversal",
      true,
      nearSup ? "A" : "B",
      nearSup ? 85 : 77,
      `Candle verde engolfou o corpo vermelho anterior (${formatNum(bLast * 100, 1)}% vs ${formatNum(bPrev * 100, 1)}%).`,
      `Pr\xF3ximo candle fechar acima de ${formatNum(last.high, 5)} confirmando a retomada compradora.`,
      `Fechamento abaixo de ${formatNum(last.low, 5)} anula o engolfo de alta.`,
      "Compradores absorveram toda a press\xE3o vendedora anterior.",
      "Bullish Engulfing"
    );
  }
  if (isRed(prev) && isGreen(last) && bPrev >= 0.4 && last.open <= prev.low + rng(prev) * 0.05 && last.close > mid(prev) && last.close < prev.open && bLast >= 0.35) {
    add(
      "Piercing Line",
      "CALL",
      1.45 + (nearSup ? 0.35 : 0),
      "reversal",
      true,
      "A",
      nearSup ? 82 : 75,
      `Candle verde abriu abaixo da m\xEDnima anterior e fechou acima da metade do candle vermelho (${formatNum(last.close, 5)} > ${formatNum(mid(prev), 5)}).`,
      "Pr\xF3ximo candle fechar acima da m\xE1xima do candle verde.",
      "Fechamento abaixo da m\xEDnima do candle verde.",
      "Compradores penetraram profundamente o corpo vendedor (Piercing).",
      "Piercing Line"
    );
  }
  if (!bothSidesTweezer && sameLows && lLast >= 0.35 && lPrev >= 0.35 && bLast <= 0.5 && bPrev <= 0.5 && (isRed(prev) || isRed(last)) && (trendDown || nearSup)) {
    add(
      "Tweezer Bottoms",
      "CALL",
      0.9 + (nearSup ? 0.3 : 0),
      "reversal",
      false,
      "B",
      nearSup ? 72 : 62,
      `Duas m\xEDnimas equivalentes (${formatNum(last.low, 5)} / ${formatNum(prev.low, 5)}) com rejei\xE7\xE3o inferior.`,
      "Fechamento acima da m\xE1xima dos dois candles.",
      "Rompimento abaixo da m\xEDnima dupla.",
      "Fundo duplo de pavio indica defesa compradora na mesma regi\xE3o.",
      "Tweezer Bottoms"
    );
  }
  if (isRed(prev) && bPrev >= 0.35 && lastBodyTop <= prevBodyTop + rng(prev) * 0.03 && lastBodyBot >= prevBodyBot - rng(prev) * 0.03 && last.body < prev.body * 0.8) {
    if (isDoji(last) && last.body <= prev.body * 0.2) {
      add(
        "Bullish Harami Cross",
        "CALL",
        1.05 + (nearSup ? 0.25 : 0),
        "reversal",
        false,
        "B",
        nearSup ? 74 : 64,
        "Doji contido dentro do corpo vermelho anterior (Harami Cross de alta).",
        "Fechamento acima da m\xE1xima do candle m\xE3e.",
        "Fechamento abaixo da m\xEDnima do candle m\xE3e.",
        "\xCDmpeto vendedor interrompido por completo; indecis\xE3o no fundo.",
        "Bullish Harami Cross"
      );
    } else if (isGreen(last)) {
      add(
        "Bullish Harami",
        "CALL",
        0.9 + (nearSup ? 0.25 : trendDown ? 0.15 : 0),
        "reversal",
        false,
        "B",
        nearSup ? 72 : 62,
        "Corpo verde menor contido no corpo vermelho anterior (desacelera\xE7\xE3o vendedora).",
        "Fechamento acima da m\xE1xima do candle m\xE3e.",
        "Fechamento abaixo da m\xEDnima do candle m\xE3e.",
        "Vendedores perderam for\xE7a dentro do corpo anterior.",
        "Bullish Harami"
      );
    }
  }
  if (isRed(prev) && isGreen(last) && bPrev >= 0.7 && uPrev <= 0.15 && lPrev <= 0.15 && bLast >= 0.7 && uLast <= 0.15 && lLast <= 0.15) {
    add(
      "Bullish Kicking",
      "CALL",
      1.2 + (nearSup ? 0.25 : 0),
      "reversal",
      true,
      "A",
      76,
      "Marubozu vermelho seguido de marubozu verde (virada brusca de controle).",
      "Continua\xE7\xE3o acima da m\xE1xima do marubozu verde.",
      "Fechamento abaixo da m\xEDnima do marubozu verde.",
      "Mudan\xE7a abrupta de controle para compradores.",
      "Bullish Kicking"
    );
  }
  if (isRed(prev) && isRed(last) && bPrev >= 0.35 && Math.abs(last.close - prev.close) <= tolOf(last, prev) && (trendDown || nearSup)) {
    add(
      "Matching Low",
      "CALL",
      1 + (nearSup ? 0.35 : 0),
      "reversal",
      true,
      "B",
      nearSup ? 74 : 64,
      `Dois fechamentos vermelhos equivalentes (${formatNum(last.close, 5)}) em regi\xE3o de fundo.`,
      "Pr\xF3ximo candle verde fechando acima da m\xE1xima do \xFAltimo candle.",
      "Fechamento abaixo da m\xEDnima atual.",
      "Vendedores n\xE3o conseguiram aprofundar o fechamento; defesa compradora.",
      "Matching Low"
    );
  }
  if (prev2 && isRed(prev2) && bodyPct(prev2) >= 0.45 && bPrev <= 0.35 && isGreen(last) && last.close > mid(prev2) && bLast >= 0.35) {
    const dojiStar = bPrev <= 0.1;
    add(
      dojiStar ? "Morning Doji Star" : "Morning Star",
      "CALL",
      1.55 + (nearSup ? 0.35 : 0) + (dojiStar ? 0.1 : 0),
      "reversal",
      true,
      "A",
      nearSup ? 85 : 78,
      `Padr\xE3o de 3 candles: candle vermelho forte, ${dojiStar ? "Doji" : "candle de indecis\xE3o"} no fundo e candle verde fechando acima da metade do primeiro.`,
      "Continua\xE7\xE3o acima da m\xE1xima do terceiro candle.",
      `Perda abaixo de ${formatNum(prev2.low, 5)} invalida o padr\xE3o.`,
      "Queda perde for\xE7a no fundo e compradores confirmam a revers\xE3o.",
      dojiStar ? "Morning Doji Star" : "Morning Star"
    );
  }
  if (prev2 && isGreen(prev2) && isGreen(prev) && isGreen(last) && prev.close > prev2.close && last.close > prev.close && bodyPct(prev2) >= 0.45 && bPrev >= 0.45 && bLast >= 0.45 && uLast <= 0.35) {
    add(
      "Three White Soldiers",
      "CALL",
      1.5 + (trendUp ? 0.2 : 0),
      "reversal",
      false,
      "A",
      78,
      "Tr\xEAs candles verdes consecutivos com fechamentos ascendentes e corpos fortes.",
      "Pr\xF3ximo candle manter fechamento acima da m\xE9dia dos corpos.",
      "Candle de revers\xE3o (engolfo de baixa) ou fechamento abaixo da m\xEDnima do \xFAltimo.",
      "Press\xE3o compradora cont\xEDnua e estruturada.",
      "Three White Soldiers"
    );
  }
  if (prev2 && isRed(prev2) && bPrev >= 0.35 && isGreen(prev) && prev.body < prev2.body * 0.8 && isGreen(last) && last.close > prev2.open) {
    add(
      "Three Inside Up",
      "CALL",
      1.35 + (nearSup ? 0.3 : 0),
      "reversal",
      true,
      "A",
      79,
      "Harami de alta seguido de candle verde que fechou acima da abertura do primeiro candle.",
      "Continua\xE7\xE3o acima da m\xE1xima do terceiro candle.",
      "Fechamento abaixo da m\xEDnima do primeiro candle.",
      "Confirma\xE7\xE3o de revers\xE3o altista ap\xF3s Harami.",
      "Three Inside Up"
    );
  }
  if (prev2 && isRed(prev2) && bPrev >= 0.3 && isGreen(prev) && prev.open <= prev2.close && prev.close >= prev2.open && prev.body > prev2.body * 1.05 && isGreen(last) && last.close > prev.high - rng(prev) * 0.1) {
    add(
      "Three Outside Up",
      "CALL",
      1.4 + (nearSup ? 0.3 : 0),
      "reversal",
      true,
      "A",
      80,
      "Engolfo de alta seguido de continua\xE7\xE3o compradora.",
      "Continua\xE7\xE3o acima da m\xE1xima do terceiro candle.",
      "Fechamento abaixo da m\xEDnima do segundo candle.",
      "Compradores confirmaram o engolfo com novo fechamento forte.",
      "Three Outside Up"
    );
  }
  if (prev2 && isRed(prev2) && isDoji(prev) && prev.high < Math.min(prev2.low, last.low) && isGreen(last) && last.close > mid(prev2) && last.low > prev.high) {
    add(
      "Bullish Abandoned Baby",
      "CALL",
      1.6 + (nearSup ? 0.3 : 0),
      "reversal",
      true,
      "A",
      86,
      "Candle vermelho forte, Doji isolado abaixo (gap) e candle verde com gap de alta.",
      "Continua\xE7\xE3o acima da m\xE1xima do terceiro candle.",
      "Retorno abaixo da m\xEDnima do Doji abandonado.",
      "Padr\xE3o raro de exaust\xE3o m\xE1xima da queda; revers\xE3o forte.",
      "Bullish Abandoned Baby"
    );
  }
  if (prev4 && prev3 && prev2 && isRed(prev4) && isRed(prev3) && isRed(prev2) && prev3.close < prev4.close && prev2.close < prev3.close && isRed(prev) && uPrev >= 0.25 && isGreen(last) && last.close > prev.open) {
    add(
      "Ladder Bottom",
      "CALL",
      1.3 + (nearSup ? 0.3 : 0),
      "reversal",
      true,
      "B",
      nearSup ? 80 : 72,
      "Sequ\xEAncia de quedas com acelera\xE7\xE3o, candle vermelho com pavio superior (rejei\xE7\xE3o) e candle verde de revers\xE3o.",
      "Continua\xE7\xE3o acima da m\xE1xima do candle verde.",
      "Fechamento abaixo da m\xEDnima do candle de rejei\xE7\xE3o.",
      "Exaust\xE3o vendedora seguida de entrada compradora.",
      "Ladder Bottom"
    );
  }
  if (prev2 && isRed(prev2) && isRed(prev) && bPrev <= 0.4 && lPrev >= 0.25 && prev.low < prev2.low && isGreen(last) && last.body < prev2.body * 0.8 && last.close < prev.open && last.close > prev.close) {
    add(
      "Unique Three-River Bottom",
      "CALL",
      1.15 + (nearSup ? 0.3 : 0),
      "reversal",
      true,
      "B",
      nearSup ? 78 : 68,
      "Candle vermelho longo, segundo vermelho com m\xEDnima menor e pavio inferior, seguido de pequeno candle verde de recupera\xE7\xE3o.",
      "Confirma\xE7\xE3o com fechamento acima da m\xE1xima do segundo candle.",
      "Nova m\xEDnima abaixo do pavio inferior.",
      "Exaust\xE3o vendedora com absor\xE7\xE3o compradora no fundo.",
      "Unique Three-River Bottom"
    );
  }
  if (prev4) {
    const c1 = prev4, c2 = prev3, c3 = prev2, c4 = prev, c5 = last;
    const insideRange = (c) => c.high <= c1.high * 1.002 && c.low >= c1.low * 0.998;
    const smallBodies = [c2, c3, c4].every((c) => c.body <= c1.body * 0.95 && insideRange(c));
    const rising = isGreen(c1) && isGreen(c5) && c5.close > c1.close && smallBodies && [c2, c3, c4].some((c) => isRed(c));
    const falling = isRed(c1) && isRed(c5) && c5.close < c1.close && smallBodies && [c2, c3, c4].some((c) => isGreen(c));
    if (rising) {
      add(
        "Rising Three Methods",
        "CALL",
        1.45,
        "continuation",
        true,
        "A",
        78,
        "Candle verde forte, tr\xEAs candles menores de corre\xE7\xE3o dentro do range e novo candle verde de rompimento.",
        "Continua\xE7\xE3o acima da m\xE1xima do candle de rompimento.",
        "Fechamento abaixo da m\xEDnima do primeiro candle.",
        "Pausa corretiva absorvida antes da retomada da alta.",
        "Rising Three Methods"
      );
    }
    if (falling) {
      add(
        "Falling Three Methods",
        "PUT",
        1.45,
        "continuation",
        true,
        "A",
        78,
        "Candle vermelho forte, tr\xEAs candles menores de corre\xE7\xE3o dentro do range e novo candle vermelho de rompimento.",
        "Continua\xE7\xE3o abaixo da m\xEDnima do candle de rompimento.",
        "Fechamento acima da m\xE1xima do primeiro candle.",
        "Pausa corretiva absorvida antes da retomada da baixa.",
        "Falling Three Methods"
      );
    }
    const matHoldRising = isGreen(c1) && bodyPct(c1) >= 0.55 && [c2, c3, c4].every((c) => c.body <= c1.body * 0.65 && c.low >= mid(c1) - rng(c1) * 0.15) && isGreen(c5) && c5.close > c1.high && c2.high > c1.high;
    if (matHoldRising && !rising) {
      add(
        "Mat Hold",
        "CALL",
        1.35,
        "continuation",
        true,
        "A",
        76,
        "Candle verde forte seguido de pequena pausa (gap) que se mant\xE9m acima da metade do candle e novo rompimento.",
        "Continua\xE7\xE3o acima da m\xE1xima do candle de rompimento.",
        "Fechamento abaixo da metade do primeiro candle.",
        "Consolida\xE7\xE3o forte acima do suporte do impulso (Mat Hold).",
        "Mat Hold"
      );
    }
  }
  if (prev3) {
    const [a, b, c, d] = [prev3, prev2, prev, last];
    const threeGreen = isGreen(a) && isGreen(b) && isGreen(c) && b.close > a.close && c.close > b.close && bodyPct(b) >= 0.4 && bodyPct(c) >= 0.4;
    const strikeRed = isRed(d) && d.open >= c.close - rng(c) * 0.05 && d.close < a.open && d.body > c.body;
    if (threeGreen && strikeRed) {
      add(
        "Bullish Three Line Strike",
        "CALL",
        1.5 + (trendUp ? 0.2 : 0),
        "continuation",
        true,
        "A",
        80,
        "Tr\xEAs candles verdes fortes seguidos de um candle vermelho que engolfa os tr\xEAs corpos (strike), sem quebrar a estrutura de alta.",
        "Pr\xF3ximo candle verde fechando acima da m\xE1xima do candle strike.",
        "Fechamento abaixo da m\xEDnima do primeiro candle.",
        "A queda do strike \xE9 absorvida; tend\xEAncia de alta deve retomar.",
        "Bullish Three Line Strike"
      );
    }
    const threeRed = isRed(a) && isRed(b) && isRed(c) && b.close < a.close && c.close < b.close && bodyPct(b) >= 0.4 && bodyPct(c) >= 0.4;
    const strikeGreen = isGreen(d) && d.open <= c.close + rng(c) * 0.05 && d.close > a.open && d.body > c.body;
    if (threeRed && strikeGreen) {
      add(
        "Bearish Three Line Strike",
        "PUT",
        1.5 + (trendDown ? 0.2 : 0),
        "continuation",
        true,
        "A",
        80,
        "Tr\xEAs candles vermelhos fortes seguidos de um candle verde que engolfa os tr\xEAs corpos (strike), sem quebrar a estrutura de baixa.",
        "Pr\xF3ximo candle vermelho fechando abaixo da m\xEDnima do candle strike.",
        "Fechamento acima da m\xE1xima do primeiro candle.",
        "A recupera\xE7\xE3o do strike \xE9 absorvida; tend\xEAncia de baixa deve retomar.",
        "Bearish Three Line Strike"
      );
    }
  }
  if (prev2 && isRed(prev2) && isRed(prev) && isRed(last) && prev.close < prev2.close && last.close < prev.close && bLast <= 0.55 && trendDown) {
    add(
      "Bearish 3 Continues",
      "PUT",
      1.1,
      "continuation",
      true,
      "B",
      68,
      "Tr\xEAs candles vermelhos consecutivos em tend\xEAncia de baixa, com corpos moderados e continuidade de fechamentos menores.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do \xFAltimo candle.",
      "Fechamento acima da m\xE1xima do segundo candle.",
      "Fluxo vendedor constante sem exaust\xE3o.",
      "Bearish 3 Continues"
    );
  }
  if (isGreen(prev) && isGreen(last) && Math.abs(last.open - prev.open) <= tolOf(last, prev) && Math.abs(last.body - prev.body) <= Math.max(last.body, prev.body) * 0.5 && prev2 && isRed(prev2)) {
    add(
      "Side-by-Side White Lines",
      "CALL",
      1.05 + (trendUp ? 0.2 : 0),
      "continuation",
      true,
      "B",
      68,
      "Dois candles verdes lado a lado com aberturas e corpos equivalentes ap\xF3s candle vermelho (continua\xE7\xE3o).",
      "Continua\xE7\xE3o acima da m\xE1xima dos dois candles.",
      "Fechamento abaixo da m\xEDnima dos dois candles.",
      "Compradores sustentaram a recupera\xE7\xE3o lado a lado.",
      "Side-by-Side White Lines"
    );
  }
  if (isRed(prev) && isGreen(last) && Math.abs(last.open - prev.open) <= tolOf(last, prev) && last.close > prev.high) {
    add(
      "Separating Lines",
      "CALL",
      1.1,
      "continuation",
      true,
      "B",
      70,
      "Candle verde abriu na mesma regi\xE3o do candle vermelho anterior e fechou acima da m\xE1xima.",
      "Continua\xE7\xE3o acima da m\xE1xima do candle verde.",
      "Fechamento abaixo da abertura comum.",
      "Compradores retomaram o controle a partir do mesmo ponto de abertura (Separating Lines de alta).",
      "Separating Lines"
    );
  }
  if (isGreen(prev) && isRed(last) && Math.abs(last.open - prev.open) <= tolOf(last, prev) && last.close < prev.low) {
    add(
      "Separating Lines",
      "PUT",
      1.1,
      "continuation",
      true,
      "B",
      70,
      "Candle vermelho abriu na mesma regi\xE3o do candle verde anterior e fechou abaixo da m\xEDnima.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do candle vermelho.",
      "Fechamento acima da abertura comum.",
      "Vendedores retomaram o controle a partir do mesmo ponto de abertura (Separating Lines de baixa).",
      "Separating Lines"
    );
  }
  if (isRed(prev) && isGreen(last) && bPrev >= 0.45 && last.open < prev.low + rng(prev) * 0.05 && last.close <= prev.low + rng(prev) * 0.12 && last.close >= prev.low - rng(prev) * 0.02) {
    const onNeck = Math.abs(last.close - prev.low) <= rng(prev) * 0.04;
    add(
      onNeck ? "On Neck" : "In Neck",
      "PUT",
      0.95 + (trendDown ? 0.2 : 0),
      "continuation",
      true,
      "B",
      64,
      `${onNeck ? "On Neck" : "In Neck"}: candle verde fraco recupera apenas at\xE9 a m\xEDnima do candle vermelho anterior, sem romper a estrutura.`,
      "Continua\xE7\xE3o abaixo da m\xEDnima do candle verde.",
      "Fechamento acima da m\xE1xima do candle verde.",
      "Recupera\xE7\xE3o fraca dentro da tend\xEAncia de baixa; vendedores seguem no controle.",
      onNeck ? "On Neck" : "In Neck"
    );
  }
  if (prev2 && isGreen(prev2) && isGreen(prev) && prev.open > prev2.close && prev.close > prev2.close && isRed(last) && last.open > prev.open && last.open < prev.close && last.close > prev2.close && last.close < prev.open) {
    add(
      "Upside Tasuki Gap",
      "CALL",
      1.15 + (trendUp ? 0.2 : 0),
      "continuation",
      true,
      "B",
      72,
      "Dois candles verdes com gap de alta seguidos de candle vermelho que n\xE3o fecha o gap.",
      "Continua\xE7\xE3o acima da m\xE1xima do segundo candle.",
      "Fechamento abaixo do fechamento do primeiro candle.",
      "O gap n\xE3o foi preenchido; tend\xEAncia de alta permanece v\xE1lida.",
      "Upside Tasuki Gap"
    );
  }
  if (prev2 && isRed(prev2) && isRed(prev) && prev.open < prev2.close && prev.close < prev2.close && isGreen(last) && last.open < prev.open && last.open > prev.close && last.close < prev2.close && last.close > prev.open) {
    add(
      "Downside Tasuki Gap",
      "PUT",
      1.15 + (trendDown ? 0.2 : 0),
      "continuation",
      true,
      "B",
      72,
      "Dois candles vermelhos com gap de baixa seguidos de candle verde que n\xE3o fecha o gap.",
      "Continua\xE7\xE3o abaixo da m\xEDnima do segundo candle.",
      "Fechamento acima do fechamento do primeiro candle.",
      "O gap n\xE3o foi preenchido; tend\xEAncia de baixa permanece v\xE1lida.",
      "Downside Tasuki Gap"
    );
  }
  if (last.low > prev.high + rng(prev) * 0.05 && (isGreen(last) || trendUp)) {
    add(
      "Rising Window",
      "CALL",
      1.1 + (trendUp ? 0.2 : 0),
      "continuation",
      true,
      "B",
      70,
      `Gap de alta (window) entre ${formatNum(prev.high, 5)} e ${formatNum(last.low, 5)} n\xE3o preenchido.`,
      "Continua\xE7\xE3o acima da m\xE1xima do candle atual.",
      "Fechamento dentro do gap ou abaixo dele.",
      "Janela de alta indica desequil\xEDbrio comprador.",
      "Rising Window"
    );
  }
  if (last.high < prev.low - rng(prev) * 0.05 && (isRed(last) || trendDown)) {
    add(
      "Falling Window",
      "PUT",
      1.1 + (trendDown ? 0.2 : 0),
      "continuation",
      true,
      "B",
      70,
      `Gap de baixa (window) entre ${formatNum(last.high, 5)} e ${formatNum(prev.low, 5)} n\xE3o preenchido.`,
      "Continua\xE7\xE3o abaixo da m\xEDnima do candle atual.",
      "Fechamento dentro do gap ou acima dele.",
      "Janela de baixa indica desequil\xEDbrio vendedor.",
      "Falling Window"
    );
  }
  if (isGreen(last) && bLast >= 0.72 && uLast <= 0.12 && lLast <= 0.12) {
    add(
      "Bullish Marubozu",
      "CALL",
      1.15 + (trendUp ? 0.25 : 0),
      "continuation",
      true,
      "A",
      74,
      "Candle verde com corpo dominante e pavios m\xEDnimos (controle comprador absoluto).",
      "Continua\xE7\xE3o se o pr\xF3ximo candle n\xE3o devolver mais de 50% do corpo.",
      `Fechamento abaixo do meio do candle (${formatNum(mid(last), 5)}).`,
      "Controle comprador do in\xEDcio ao fim do candle.",
      "Bullish Marubozu"
    );
  }
  if (isRed(last) && bLast >= 0.72 && uLast <= 0.12 && lLast <= 0.12) {
    add(
      "Bearish Marubozu",
      "PUT",
      1.15 + (trendDown ? 0.25 : 0),
      "continuation",
      true,
      "A",
      74,
      "Candle vermelho com corpo dominante e pavios m\xEDnimos (controle vendedor absoluto).",
      "Continua\xE7\xE3o se o pr\xF3ximo candle n\xE3o devolver mais de 50% do corpo.",
      `Fechamento acima do meio do candle (${formatNum(mid(last), 5)}).`,
      "Controle vendedor do in\xEDcio ao fim do candle.",
      "Bearish Marubozu"
    );
  }
  return hits;
}

// src/lib/engine/nextCandle.ts
function avg2(values) {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
function bodyPct2(c) {
  return c.range > 0 ? c.body / c.range : 0;
}
function upperPct2(c) {
  return c.range > 0 ? c.upperWick / c.range : 0;
}
function lowerPct2(c) {
  return c.range > 0 ? c.lowerWick / c.range : 0;
}
function signedStrength(c) {
  const dir = c.color === "green" ? 1 : c.color === "red" ? -1 : 0;
  const dominance = clamp(bodyPct2(c) * 1.2 + (c.range > 0 ? Math.max(c.upperWick, c.lowerWick) / c.range * -0.1 : 0), 0, 1);
  return dir * dominance;
}
function momentumLabel(score) {
  if (score >= 68) return "FORTE";
  if (score >= 48) return "MODERADA";
  return "FRACA";
}
function isBull(c) {
  return c.color === "green";
}
function isBear(c) {
  return c.color === "red";
}
function isDoji2(c) {
  return c.range > 0 && bodyPct2(c) <= 0.15 && Math.abs(upperPct2(c) - lowerPct2(c)) < 0.2;
}
function makeUnavailableProjection(reason) {
  return {
    direction: "WAIT",
    bias: "WAIT",
    biasConfidence: 0,
    confidenceRange: { min: 0, max: 20 },
    triggerConfirmed: false,
    outputLabel: "SCORE_HEURISTICO",
    confidence: 0,
    projectedClose: null,
    projectedHigh: null,
    projectedLow: null,
    projectedColor: "doji",
    magnitude: "FRACA",
    reasoning: [reason],
    scenarios: {
      bull: {
        probability: 33.3,
        heuristicScore: 33.3,
        target: null,
        description: "Continuidade/recupera\xE7\xE3o compradora s\xF3 pode ser avaliada com dados v\xE1lidos.",
        confirmation: "Fechamento acima da m\xE1xima do \xFAltimo candle com corpo comprador e sem rejei\xE7\xE3o superior forte.",
        invalidation: "Perda da m\xEDnima de refer\xEAncia ou rejei\xE7\xE3o superior clara."
      },
      bear: {
        probability: 33.3,
        heuristicScore: 33.3,
        target: null,
        description: "Continuidade/press\xE3o vendedora s\xF3 pode ser avaliada com dados v\xE1lidos.",
        confirmation: "Fechamento abaixo da m\xEDnima do \xFAltimo candle com corpo vendedor e sem rejei\xE7\xE3o inferior forte.",
        invalidation: "Rejei\xE7\xE3o inferior clara ou recupera\xE7\xE3o acima da m\xE1xima de refer\xEAncia."
      },
      neutral: {
        probability: 33.4,
        heuristicScore: 33.4,
        description: "Aguardar mais dados/confirma\xE7\xE3o; sem base confi\xE1vel para projetar.",
        confirmation: "Novo candle fechar com range pequeno e pavios em ambos os lados.",
        invalidation: "Rompimento com corpo forte e fechamento fora da faixa de consolida\xE7\xE3o."
      }
    },
    candles: [],
    basis: ["Insufici\xEAncia de dados"],
    observed: ["Dados insuficientes ou qualidade baixa para leitura confi\xE1vel do \xFAltimo candle."],
    interpretation: ["Sem interpreta\xE7\xE3o t\xE9cnica confi\xE1vel no estado atual."],
    hypothesis: ["Hip\xF3tese suspensa at\xE9 haver candles/dados v\xE1lidos."],
    whatConfirms: ["Aguardar novo candle fechado com leitura v\xE1lida."],
    whatInvalidates: ["Qualquer conclus\xE3o for\xE7ada sem dados v\xE1lidos (deve permanecer WAIT)."]
  };
}
function detectPlaybook(last, prev, prev2, ctx) {
  const hits = [];
  const lastBody = bodyPct2(last);
  const prevBody = prev ? bodyPct2(prev) : 0;
  const lastUp = upperPct2(last);
  const lastLow = lowerPct2(last);
  const refHigh = Math.max(last.high, prev?.high ?? last.high);
  const refLow = Math.min(last.low, prev?.low ?? last.low);
  if (prev && isBear(prev) && isBull(last) && last.close >= prev.open && last.open <= prev.close && last.body > prev.body * 1.05) {
    hits.push({
      name: "Engolfo de Alta",
      direction: "CALL",
      score: 1.6 + (ctx.nearSupport || ctx.trendUp ? 0.4 : 0),
      confirmation: `Pr\xF3ximo candle abrir/segurar acima de ${formatNum(refHigh, 5)} ou romper a m\xE1xima com corpo verde.`,
      invalidation: `Fechar abaixo de ${formatNum(refLow, 5)} anulando a revers\xE3o.`,
      why: "Candle atual verde engolfou o corpo do candle anterior vermelho (revers\xE3o/continua\xE7\xE3o compradora)."
    });
  }
  if (prev && isBull(prev) && isBear(last) && last.close <= prev.open && last.open >= prev.close && last.body > prev.body * 1.05) {
    hits.push({
      name: "Engolfo de Baixa",
      direction: "PUT",
      score: 1.6 + (ctx.nearResistance || ctx.trendDown ? 0.4 : 0),
      confirmation: `Pr\xF3ximo candle romper/fechar abaixo de ${formatNum(refLow, 5)} com corpo vermelho.`,
      invalidation: `Fechar acima de ${formatNum(refHigh, 5)} anulando a revers\xE3o.`,
      why: "Candle atual vermelho engolfou o corpo do candle anterior verde (revers\xE3o/continua\xE7\xE3o vendedora)."
    });
  }
  const hammerLike = lastLow >= 0.45 && lastBody <= 0.35 && lastUp <= 0.25 && last.close >= last.open - last.range * 0.1;
  if (hammerLike) {
    hits.push({
      name: ctx.nearSupport ? "Martelo (Hammer) em suporte" : "Pin Bar comprador (rejei\xE7\xE3o inferior)",
      direction: "CALL",
      score: 1.2 + (ctx.nearSupport ? 0.6 : 0) + (ctx.trendDown ? 0.1 : 0),
      confirmation: `Pr\xF3ximo candle fechar acima da m\xE1xima do martelo (${formatNum(last.high, 5)}).`,
      invalidation: `Perda da m\xEDnima ${formatNum(last.low, 5)} (rejei\xE7\xE3o falhou).`,
      why: "Pavio inferior longo mostra rejei\xE7\xE3o de pre\xE7os baixos; compradores defenderam a regi\xE3o."
    });
  }
  const shootingLike = lastUp >= 0.45 && lastBody <= 0.35 && lastLow <= 0.25 && last.close <= last.open + last.range * 0.1;
  if (shootingLike) {
    hits.push({
      name: ctx.nearResistance ? "Shooting Star em resist\xEAncia" : "Pin Bar vendedor (rejei\xE7\xE3o superior)",
      direction: "PUT",
      score: 1.2 + (ctx.nearResistance ? 0.6 : 0) + (ctx.trendUp ? 0.1 : 0),
      confirmation: `Pr\xF3ximo candle fechar abaixo da m\xEDnima da estrela (${formatNum(last.low, 5)}).`,
      invalidation: `Rompimento acima de ${formatNum(last.high, 5)} (rejei\xE7\xE3o falhou).`,
      why: "Pavio superior longo mostra rejei\xE7\xE3o de pre\xE7os altos; vendedores defenderam a regi\xE3o."
    });
  }
  if (isBull(last) && lastBody >= 0.72 && lastUp <= 0.12 && lastLow <= 0.12) {
    hits.push({
      name: "Marubozu de Alta (for\xE7a compradora)",
      direction: "CALL",
      score: 1.1 + (ctx.trendUp ? 0.3 : 0),
      confirmation: "Continua\xE7\xE3o se o pr\xF3ximo candle n\xE3o devolver mais de 50% do corpo.",
      invalidation: `Fechamento abaixo do meio do candle (${formatNum((last.open + last.close) / 2, 5)}).`,
      why: "Corpo dominante verde com pavios m\xEDnimos indica controle comprador."
    });
  }
  if (isBear(last) && lastBody >= 0.72 && lastUp <= 0.12 && lastLow <= 0.12) {
    hits.push({
      name: "Marubozu de Baixa (for\xE7a vendedora)",
      direction: "PUT",
      score: 1.1 + (ctx.trendDown ? 0.3 : 0),
      confirmation: "Continua\xE7\xE3o se o pr\xF3ximo candle n\xE3o devolver mais de 50% do corpo.",
      invalidation: `Fechamento acima do meio do candle (${formatNum((last.open + last.close) / 2, 5)}).`,
      why: "Corpo dominante vermelho com pavios m\xEDnimos indica controle vendedor."
    });
  }
  if (isDoji2(last)) {
    hits.push({
      name: "Doji (indecis\xE3o)",
      direction: "WAIT",
      score: 0.8,
      confirmation: "S\xF3 operar ap\xF3s rompimento confirmado da m\xE1xima/m\xEDnima do doji.",
      invalidation: "Entrar no meio do range do doji sem confirma\xE7\xE3o.",
      why: "Abertura e fechamento pr\xF3ximos indicam equil\xEDbrio; pr\xF3ximo candle precisa romper."
    });
  }
  if (prev && isBear(prev) && isBull(last) && last.open > prev.close && last.close < prev.open && last.body < prev.body * 0.7) {
    hits.push({
      name: "Harami de Alta",
      direction: "CALL",
      score: 0.85 + (ctx.nearSupport ? 0.25 : 0),
      confirmation: `Rompimento da m\xE1xima do candle m\xE3e (${formatNum(prev.high, 5)}).`,
      invalidation: `Perda da m\xEDnima ${formatNum(prev.low, 5)}.`,
      why: "Corpo comprador pequeno dentro do corpo vendedor anterior (desacelera\xE7\xE3o da queda)."
    });
  }
  if (prev && isBull(prev) && isBear(last) && last.open < prev.close && last.close > prev.open && last.body < prev.body * 0.7) {
    hits.push({
      name: "Harami de Baixa",
      direction: "PUT",
      score: 0.85 + (ctx.nearResistance ? 0.25 : 0),
      confirmation: `Rompimento da m\xEDnima do candle m\xE3e (${formatNum(prev.low, 5)}).`,
      invalidation: `Rompimento da m\xE1xima ${formatNum(prev.high, 5)}.`,
      why: "Corpo vendedor pequeno dentro do corpo comprador anterior (desacelera\xE7\xE3o da alta)."
    });
  }
  if (prev) {
    const tol = Math.max(last.range, prev.range) * 0.1;
    if (Math.abs(last.low - prev.low) <= tol && lastLow > 0.35 && prev.range > 0 && (prev.low - Math.min(prev.open, prev.close)) / prev.range > 0.25) {
      hits.push({
        name: "Tweezer Bottom (fundo duplo de pavio)",
        direction: "CALL",
        score: 0.9 + (ctx.nearSupport ? 0.3 : 0),
        confirmation: `Fechamento acima de ${formatNum(Math.max(last.high, prev.high), 5)}.`,
        invalidation: `Nova m\xEDnima abaixo de ${formatNum(Math.min(last.low, prev.low), 5)}.`,
        why: "Duas m\xEDnimas pr\xF3ximas com rejei\xE7\xE3o inferior indicam defesa de pre\xE7o."
      });
    }
    if (Math.abs(last.high - prev.high) <= tol && lastUp > 0.35 && prev.range > 0 && (prev.high - Math.max(prev.open, prev.close)) / prev.range > 0.25) {
      hits.push({
        name: "Tweezer Top (topo duplo de pavio)",
        direction: "PUT",
        score: 0.9 + (ctx.nearResistance ? 0.3 : 0),
        confirmation: `Fechamento abaixo de ${formatNum(Math.min(last.low, prev.low), 5)}.`,
        invalidation: `Nova m\xE1xima acima de ${formatNum(Math.max(last.high, prev.high), 5)}.`,
        why: "Duas m\xE1ximas pr\xF3ximas com rejei\xE7\xE3o superior indicam press\xE3o vendedora."
      });
    }
  }
  if (prev && prev2) {
    const smallMid = prev.range > 0 && bodyPct2(prev) <= 0.35;
    const strongFirstBear = isBear(prev2) && prev2.range > 0 && bodyPct2(prev2) >= 0.45;
    const strongFirstBull = isBull(prev2) && prev2.range > 0 && bodyPct2(prev2) >= 0.45;
    if (strongFirstBear && smallMid && isBull(last) && lastBody >= 0.35 && last.close > (prev2.open + prev2.close) / 2) {
      hits.push({
        name: "Morning Star (estrela da manh\xE3)",
        direction: "CALL",
        score: 1.45,
        confirmation: "Continua\xE7\xE3o acima da m\xE1xima do \xFAltimo candle.",
        invalidation: `Retorno abaixo de ${formatNum(prev2.low, 5)}.`,
        why: "Padr\xE3o de 3 candles: candle vermelho forte, indecis\xE3o no fundo e recupera\xE7\xE3o compradora com corpo."
      });
    }
    if (strongFirstBull && smallMid && isBear(last) && lastBody >= 0.35 && last.close < (prev2.open + prev2.close) / 2) {
      hits.push({
        name: "Evening Star (estrela da noite)",
        direction: "PUT",
        score: 1.45,
        confirmation: "Continua\xE7\xE3o abaixo da m\xEDnima do \xFAltimo candle.",
        invalidation: `Retorno acima de ${formatNum(prev2.high, 5)}.`,
        why: "Padr\xE3o de 3 candles: candle verde forte, indecis\xE3o no topo e perda compradora com corpo."
      });
    }
  }
  if (prev && prev2) {
    if (isBull(prev2) && isBull(prev) && isBull(last) && prev.close > prev2.close && last.close > prev.close && bodyPct2(prev2) >= 0.45 && prevBody >= 0.45 && lastBody >= 0.45 && lastUp <= 0.3) {
      hits.push({
        name: "Tr\xEAs Soldados Brancos (continua\xE7\xE3o de alta)",
        direction: "CALL",
        score: 1.35,
        confirmation: "Pr\xF3ximo candle manter fechamento acima da m\xE9dia dos corpos.",
        invalidation: "Candle de revers\xE3o (engolfo de baixa) ou fechamento abaixo da m\xEDnima do \xFAltimo.",
        why: "Sequ\xEAncia de 3 candles verdes fortes com fechamentos ascendentes e pouco pavio superior."
      });
    }
    if (isBear(prev2) && isBear(prev) && isBear(last) && prev.close < prev2.close && last.close < prev.close && bodyPct2(prev2) >= 0.45 && prevBody >= 0.45 && lastBody >= 0.45 && lastLow <= 0.3) {
      hits.push({
        name: "Tr\xEAs Corvos Negros (continua\xE7\xE3o de baixa)",
        direction: "PUT",
        score: 1.35,
        confirmation: "Pr\xF3ximo candle manter fechamento abaixo da m\xE9dia dos corpos.",
        invalidation: "Candle de revers\xE3o (engolfo de alta) ou fechamento acima da m\xE1xima do \xFAltimo.",
        why: "Sequ\xEAncia de 3 candles vermelhos fortes com fechamentos descendentes e pouco pavio inferior."
      });
    }
  }
  if (prev && isBull(prev) && isBear(last) && prev.high > (prev2?.high ?? prev.high) && last.close < prev.open && lastUp > 0.3) {
    hits.push({
      name: "Falso rompimento de alta (fakeout)",
      direction: "PUT",
      score: 1 + (ctx.nearResistance ? 0.3 : 0),
      confirmation: `Perda da m\xEDnima ${formatNum(last.low, 5)}.`,
      invalidation: `Recupera\xE7\xE3o acima de ${formatNum(prev.high, 5)}.`,
      why: "Rompimento para cima falhou e o candle atual fechou contra o rompimento."
    });
  }
  if (prev && isBear(prev) && isBull(last) && prev.low < (prev2?.low ?? prev.low) && last.close > prev.open && lastLow > 0.3) {
    hits.push({
      name: "Falso rompimento de baixa (fakeout)",
      direction: "CALL",
      score: 1 + (ctx.nearSupport ? 0.3 : 0),
      confirmation: `Rompimento da m\xE1xima ${formatNum(last.high, 5)}.`,
      invalidation: `Perda da m\xEDnima ${formatNum(prev.low, 5)}.`,
      why: "Rompimento para baixo falhou e o candle atual fechou contra o rompimento."
    });
  }
  if (ctx.trendUp && isBull(last) && lastBody >= 0.45 && last.close > (prev?.close ?? last.open)) {
    hits.push({
      name: "Continua\xE7\xE3o de Alta (tend\xEAncia + candle comprador)",
      direction: "CALL",
      score: 0.7,
      confirmation: "Pr\xF3ximo candle n\xE3o devolver a m\xE1xima/m\xEDnima do atual e fechar acima.",
      invalidation: `Fechamento abaixo de ${formatNum(last.low, 5)}.`,
      why: "Tend\xEAncia de alta e candle atual fechou comprador com corpo relevante."
    });
  }
  if (ctx.trendDown && isBear(last) && lastBody >= 0.45 && last.close < (prev?.close ?? last.open)) {
    hits.push({
      name: "Continua\xE7\xE3o de Baixa (tend\xEAncia + candle vendedor)",
      direction: "PUT",
      score: 0.7,
      confirmation: "Pr\xF3ximo candle n\xE3o devolver a m\xE1xima/m\xEDnima do atual e fechar abaixo.",
      invalidation: `Fechamento acima de ${formatNum(last.high, 5)}.`,
      why: "Tend\xEAncia de baixa e candle atual fechou vendedor com corpo relevante."
    });
  }
  if (prev && last.high <= prev.high && last.low >= prev.low) {
    hits.push({
      name: "Inside Bar (compress\xE3o)",
      direction: "WAIT",
      score: 0.7,
      confirmation: `Rompimento da m\xE1xima ${formatNum(prev.high, 5)} (compra) ou m\xEDnima ${formatNum(prev.low, 5)} (venda).`,
      invalidation: "Operar antes do rompimento do candle m\xE3e.",
      why: "Candle atual dentro do range do anterior; mercado comprimido, aguardar dire\xE7\xE3o."
    });
  }
  return hits;
}
function analyzeNextCandle(candles, context = {}) {
  const evidences = [];
  const missing = [];
  const reasons = [];
  const basis = [];
  const qualityScore = typeof context.qualityScore === "number" ? context.qualityScore : null;
  const lastCandleForming = context.lastCandleForming === true || !!candles[candles.length - 1]?.possiblyForming;
  const dataBlocked = context.dataIntegrityAction === "NO_TRADE";
  const secondsLeft = typeof context.secondsLeft === "number" ? context.secondsLeft : null;
  if (candles.length < 5 || dataBlocked || qualityScore !== null && qualityScore < 25) {
    const reason = dataBlocked ? "Integridade dos dados bloqueou proje\xE7\xE3o (NO_TRADE)." : qualityScore !== null && qualityScore < 25 ? `Qualidade visual insuficiente (${qualityScore}%) para proje\xE7\xE3o confi\xE1vel.` : "Poucos candles para projetar o pr\xF3ximo candle com seguran\xE7a.";
    const projection2 = makeUnavailableProjection(reason);
    return {
      projection: projection2,
      result: {
        id: "nextCandle",
        name: "IA 15 \u2014 Pr\xF3ximo Candle (Proje\xE7\xE3o)",
        role: "Projeta o pr\xF3ximo candle com base em Price Action (padr\xF5es, estrutura e zonas S/D) \u2014 score heur\xEDstico, n\xE3o probabilidade real calibrada",
        status: "blocked",
        direction: "WAIT",
        technicalConfidence: 0,
        dataQuality: Math.round(Math.min(candles.length, 12) / 12 * 100),
        evidences,
        missing: ["Dados insuficientes/baixa qualidade para proje\xE7\xE3o."],
        justification: reason,
        meta: { projection: projection2, outputLabel: "SCORE_HEURISTICO" }
      }
    };
  }
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const prev2 = candles[candles.length - 3];
  const last5 = candles.slice(-5);
  const last3 = candles.slice(-3);
  const lastBody = bodyPct2(last);
  const lastUp = upperPct2(last);
  const lastLow = lowerPct2(last);
  const prevBody = prev ? bodyPct2(prev) : 0;
  const lastClosed = !lastCandleForming && !(secondsLeft !== null && secondsLeft > 20);
  const closingSoon = secondsLeft !== null ? secondsLeft <= 15 : !lastCandleForming;
  const formingProvisional = lastCandleForming || secondsLeft !== null && secondsLeft > 20;
  evidences.push({ label: "Candle atual (cor)", value: last.color === "green" ? "Verde (alta)" : last.color === "red" ? "Vermelho (baixa)" : "Doji" });
  evidences.push({ label: "Corpo do candle atual", value: `${formatNum(lastBody * 100, 1)}% do range` });
  evidences.push({ label: "Pavio sup/inf (atual)", value: `${formatNum(lastUp * 100, 1)}% / ${formatNum(lastLow * 100, 1)}%` });
  if (prev) evidences.push({ label: "Candle anterior (cor)", value: prev.color === "green" ? "Verde" : prev.color === "red" ? "Vermelho" : "Doji" });
  if (secondsLeft !== null) evidences.push({ label: "Tempo p/ fechar (M1)", value: `${secondsLeft}s ${secondsLeft <= 15 ? "(quase fechando - leitura mais confi\xE1vel)" : "(ainda formando)"}` });
  else evidences.push({ label: "Status do candle atual", value: lastCandleForming ? "Possivelmente em forma\xE7\xE3o (leitura provis\xF3ria)" : "Considerado fechado/est\xE1vel para leitura" });
  evidences.push({ label: "Abordagem", value: "100% Price Action (padr\xF5es + estrutura + zonas S/D); indicadores externos ausentes n\xE3o bloqueiam" });
  basis.push("An\xE1lise 100% Price Action: candle atual + anterior + biblioteca de padr\xF5es + estrutura + zonas S/D");
  if (formingProvisional) {
    reasons.push("Candle atual em forma\xE7\xE3o/leitura provis\xF3ria: vi\xE9s projetado com confirma\xE7\xE3o pendente no fechamento.");
    basis.push("Candle em forma\xE7\xE3o (leitura provis\xF3ria)");
  } else if (closingSoon) {
    basis.push("Candle atual quase fechando (<=15s) / leitura est\xE1vel");
  }
  const recentHigh = Math.max(...last5.map((c) => c.high));
  const recentLow = Math.min(...last5.map((c) => c.low));
  const range5 = Math.max(recentHigh - recentLow, 1e-4);
  const rangeAll = Math.max(Math.max(...highs) - Math.min(...lows), 1e-4);
  const avgRange5 = avg2(last5.map((c) => c.range));
  const rangeTight = avgRange5 > 0 && range5 / (avgRange5 * 3) < 0.6;
  const supportCtx = typeof context.support === "number" && Number.isFinite(context.support) ? context.support : null;
  const resistanceCtx = typeof context.resistance === "number" && Number.isFinite(context.resistance) ? context.resistance : null;
  const nearSupportLocal = (last.low - recentLow) / range5 <= 0.28 || (last.close - recentLow) / range5 <= 0.25;
  const nearResistanceLocal = (recentHigh - last.high) / range5 <= 0.28 || (recentHigh - last.close) / range5 <= 0.25;
  const nearSupportStruct = supportCtx !== null && Math.abs(last.low - supportCtx) <= Math.max(range5 * 0.22, rangeAll * 0.02) || supportCtx !== null && Math.abs(last.close - supportCtx) <= Math.max(range5 * 0.25, rangeAll * 0.025);
  const nearResistanceStruct = resistanceCtx !== null && Math.abs(last.high - resistanceCtx) <= Math.max(range5 * 0.22, rangeAll * 0.02) || resistanceCtx !== null && Math.abs(last.close - resistanceCtx) <= Math.max(range5 * 0.25, rangeAll * 0.025);
  const rawStructTrend = String(context.structureTrend ?? "").toUpperCase();
  const isAltaForte = /ALTA_FORTE|CONTINUAÇÃO DE ALTA|CONTINUACAO DE ALTA/.test(rawStructTrend);
  const isBaixaForte = /BAIXA_FORTE|CONTINUAÇÃO DE BAIXA|CONTINUACAO DE BAIXA/.test(rawStructTrend);
  const isRevTopo = /REVERSAO_TOPO|REVERSÃO DE BAIXA|REVERSAO DE BAIXA/.test(rawStructTrend);
  const isRevFundo = /REVERSAO_FUNDO|REVERSÃO DE ALTA|REVERSAO DE ALTA/.test(rawStructTrend);
  const isPullAlta = /PULLBACK_ALTA|PULLBACK EM TENDÊNCIA DE ALTA/.test(rawStructTrend);
  const isPullBaixa = /PULLBACK_BAIXA|PULLBACK EM TENDÊNCIA DE BAIXA/.test(rawStructTrend);
  const isLateralStruct = /LATERAL|RANGE|INDEFINIDO/.test(rawStructTrend);
  const trendUpLocal = closes[closes.length - 1] - closes[Math.max(0, closes.length - 8)] > range5 * 0.08;
  const trendDownLocal = closes[Math.max(0, closes.length - 8)] - closes[closes.length - 1] > range5 * 0.08;
  const closeShift8 = closes[closes.length - 1] - closes[Math.max(0, closes.length - 8)];
  const avgRangeTypical = Math.max(avg2(last5.map((c) => c.range)), 1e-4);
  const strongTrendUpLocal = closeShift8 > avgRangeTypical * 0.75;
  const strongTrendDownLocal = closeShift8 < -avgRangeTypical * 0.75;
  const structureUp = isAltaForte || isPullAlta || isRevFundo || context.structureDirection === "CALL";
  const structureDown = isBaixaForte || isPullBaixa || isRevTopo || context.structureDirection === "PUT";
  const trendUp = trendUpLocal || structureUp && !isLateralStruct;
  const trendDown = trendDownLocal || structureDown && !isLateralStruct;
  const supplyZones = Array.isArray(context.supplyZones) ? context.supplyZones : [];
  const demandZones = Array.isArray(context.demandZones) ? context.demandZones : [];
  const pickTouched = (zones) => {
    for (const z of zones) {
      if (!z || !Number.isFinite(z.top) || !Number.isFinite(z.bottom)) continue;
      const tolZ = Math.max((z.top - z.bottom) * 0.25, rangeAll * 4e-3);
      if (last.low <= z.top + tolZ && last.high >= z.bottom - tolZ) return z;
    }
    return null;
  };
  const touchedSupplyZone = pickTouched(supplyZones);
  const touchedDemandZone = pickTouched(demandZones);
  let zoneTouched = context.zoneTouched ?? null;
  if (!zoneTouched) {
    if (context.zoneSignal?.direction === "PUT" || touchedSupplyZone) zoneTouched = "supply";
    else if (context.zoneSignal?.direction === "CALL" || touchedDemandZone) zoneTouched = "demand";
  }
  const zoneSignal = context.zoneSignal && (context.zoneSignal.direction === "CALL" || context.zoneSignal.direction === "PUT") ? context.zoneSignal : null;
  const nearSupport = nearSupportLocal || nearSupportStruct || zoneTouched === "demand";
  const nearResistance = nearResistanceLocal || nearResistanceStruct || zoneTouched === "supply";
  const inDemandZone = zoneTouched === "demand" || zoneSignal?.direction === "CALL";
  const inSupplyZone = zoneTouched === "supply" || zoneSignal?.direction === "PUT";
  const demandZoneLabel = touchedDemandZone?.label ?? (zoneSignal?.direction === "CALL" ? zoneSignal.zoneLabel ?? null : null);
  const supplyZoneLabel = touchedSupplyZone?.label ?? (zoneSignal?.direction === "PUT" ? zoneSignal.zoneLabel ?? null : null);
  evidences.push({ label: "Zona no range recente", value: nearSupport ? "Perto do suporte/demanda" : nearResistance ? "Perto da resist\xEAncia/supply" : "Meio do range" });
  evidences.push({ label: "Contexto local", value: trendUp ? "Tend\xEAncia/press\xE3o de alta" : trendDown ? "Tend\xEAncia/press\xE3o de baixa" : "Lateral/indefinido" });
  if (rawStructTrend) evidences.push({ label: "Tend\xEAncia estrutural (contexto)", value: rawStructTrend });
  let bull = 0;
  let bear = 0;
  const lastSigned = signedStrength(last);
  if (lastSigned > 0.15) {
    bull += 1.35 * lastSigned;
    reasons.push("Candle atual comprador (corpo verde com for\xE7a).");
  }
  if (lastSigned < -0.15) {
    bear += 1.35 * Math.abs(lastSigned);
    reasons.push("Candle atual vendedor (corpo vermelho com for\xE7a).");
  }
  if (lastLow >= 0.42 && last.close >= last.open - last.range * 0.05) {
    bull += 1.1 + (nearSupport ? 0.35 : 0);
    reasons.push("Rejei\xE7\xE3o inferior forte no candle atual (pavio de compra) \u2014 favorece pr\xF3xima vela de alta.");
  }
  if (lastUp >= 0.42 && last.close <= last.open + last.range * 0.05) {
    bear += 1.1 + (nearResistance ? 0.35 : 0);
    reasons.push("Rejei\xE7\xE3o superior forte no candle atual (pavio de venda) \u2014 favorece pr\xF3xima vela de baixa.");
  }
  const closePos = last.range > 0 ? (last.close - last.low) / last.range : 0.5;
  if (closePos >= 0.72) {
    bull += 0.5;
    reasons.push("Fechamento do candle atual pr\xF3ximo da m\xE1xima (press\xE3o compradora).");
  }
  if (closePos <= 0.28 && !(lastLow >= 0.42)) {
    bear += 0.5;
    reasons.push("Fechamento do candle atual pr\xF3ximo da m\xEDnima (press\xE3o vendedora).");
  }
  if (prev) {
    if (isBull(last) && isBear(prev) && last.close > prev.open) {
      bull += 0.85;
      reasons.push("Candle atual reverteu e superou o candle anterior (mudan\xE7a de controle para compradores).");
    }
    if (isBear(last) && isBull(prev) && last.close < prev.open) {
      bear += 0.85;
      reasons.push("Candle atual reverteu e perdeu o candle anterior (mudan\xE7a de controle para vendedores).");
    }
    if (isBull(last) && isBull(prev) && last.close > prev.close) {
      bull += 0.5;
      reasons.push("Continuidade compradora: atual verde fechando acima do anterior.");
    }
    if (isBear(last) && isBear(prev) && last.close < prev.close) {
      bear += 0.5;
      reasons.push("Continuidade vendedora: atual vermelho fechando abaixo do anterior.");
    }
    if (isBull(prev) && prevBody >= 0.5 && isBear(last) && last.close < (prev.open + prev.close) / 2) {
      bear += 0.55;
      reasons.push("Candle atual devolveu grande parte da alta anterior (fraqueza compradora).");
    }
    if (isBear(prev) && prevBody >= 0.5 && isBull(last) && last.close > (prev.open + prev.close) / 2) {
      bull += 0.55;
      reasons.push("Candle atual devolveu grande parte da queda anterior (fraqueza vendedora).");
    }
  }
  const legacyPlaybook = detectPlaybook(last, prev, prev2, { nearSupport, nearResistance, trendUp, trendDown, rangeTight });
  const patternCtx = {
    nearSupport,
    nearResistance,
    inSupplyZone,
    inDemandZone,
    trendUp: trendUpLocal || isAltaForte || isPullAlta,
    trendDown: trendDownLocal || isBaixaForte || isPullBaixa,
    supplyZoneLabel,
    demandZoneLabel
  };
  const patternMatches = detectAllPatterns(candles, patternCtx);
  const guideHits = [];
  const legacyLabel = (h) => {
    const n = h.name;
    if (/Engolfo de Alta/i.test(n)) return `Bullish Engulfing${inDemandZone ? " em Zona de Demand" : nearSupport ? " em Suporte" : ""}`;
    if (/Engolfo de Baixa/i.test(n)) return `Bearish Engulfing${inSupplyZone ? " em Zona de Supply" : nearResistance ? " em Resist\xEAncia" : ""}`;
    if (/Martelo/i.test(n)) return "Hammer + Rejei\xE7\xE3o de Suporte";
    if (/Pin Bar comprador/i.test(n)) return "Pin Bar Comprador (Rejei\xE7\xE3o Inferior)";
    if (/Shooting Star/i.test(n)) return "Shooting Star em Resist\xEAncia";
    if (/Pin Bar vendedor/i.test(n)) return "Pin Bar Vendedor (Rejei\xE7\xE3o Superior)";
    if (/Marubozu de Alta/i.test(n)) return "Bullish Marubozu";
    if (/Marubozu de Baixa/i.test(n)) return "Bearish Marubozu";
    if (/Doji/i.test(n)) return "Doji (Indecis\xE3o)";
    if (/Harami de Alta/i.test(n)) return "Bullish Harami";
    if (/Harami de Baixa/i.test(n)) return "Bearish Harami";
    if (/Tweezer Bottom/i.test(n)) return "Tweezer Bottoms";
    if (/Tweezer Top/i.test(n)) return "Tweezer Tops";
    if (/Morning Star/i.test(n)) return "Morning Star";
    if (/Evening Star/i.test(n)) return "Evening Star";
    if (/Três Soldados Brancos/i.test(n)) return "Three White Soldiers (Continua\xE7\xE3o de Alta)";
    if (/Três Corvos Negros/i.test(n)) return "Three Black Crows (Continua\xE7\xE3o de Baixa)";
    if (/Falso rompimento de alta/i.test(n)) return "Falha de Rompimento (Fakeout de Alta)";
    if (/Falso rompimento de baixa/i.test(n)) return "Falha de Rompimento (Fakeout de Baixa)";
    if (/Continuação de Alta/i.test(n)) return "Continua\xE7\xE3o de Fluxo de Alta";
    if (/Continuação de Baixa/i.test(n)) return "Continua\xE7\xE3o de Fluxo de Baixa";
    if (/Inside Bar/i.test(n)) return "Inside Bar (Compress\xE3o)";
    return n;
  };
  const isDuplicatePattern = (m) => {
    return legacyPlaybook.some((h) => {
      if (h.direction !== m.direction && !(h.direction === "WAIT" && m.direction === "WAIT")) return false;
      const hn = h.name.toLowerCase();
      const mn = m.name.toLowerCase();
      if (/engolf/.test(hn) && /engulf/.test(mn)) return true;
      if (/martelo|pin bar comprador/.test(hn) && /^(hammer|long lower shadow|dragonfly doji|inverted hammer)$/.test(mn)) return true;
      if (/shooting star|pin bar vendedor/.test(hn) && /^(shooting star|long upper shadow|gravestone doji|hanging man)$/.test(mn)) return true;
      if (/doji/.test(hn) && /doji|spinning top/.test(mn)) return true;
      if (/harami/.test(hn) && /harami/.test(mn)) return true;
      if (/tweezer/.test(hn) && /tweezer/.test(mn)) return true;
      if (/morning star|evening star/.test(hn) && /morning star|morning doji|evening star|evening doji/.test(mn)) return true;
      if (/três soldados/.test(hn) && /three white soldiers/.test(mn)) return true;
      if (/três corvos/.test(hn) && /three black crows|bearish 3 continues/.test(mn)) return true;
      if (/marubozu/.test(hn) && /marubozu/.test(mn)) return true;
      return false;
    });
  };
  let playbookBull = 0;
  let playbookBear = 0;
  const patternScoreByDir = { CALL: 0, PUT: 0, WAIT: 0 };
  for (const h of legacyPlaybook) {
    const label = legacyLabel(h);
    const score = h.score + (h.direction === "CALL" && inDemandZone ? 0.25 : h.direction === "PUT" && inSupplyZone ? 0.25 : 0);
    if (h.direction === "CALL") {
      playbookBull += score;
      patternScoreByDir.CALL = Math.max(patternScoreByDir.CALL, score);
    } else if (h.direction === "PUT") {
      playbookBear += score;
      patternScoreByDir.PUT = Math.max(patternScoreByDir.PUT, score);
    } else {
      bull *= 0.94;
      bear *= 0.94;
      patternScoreByDir.WAIT = Math.max(patternScoreByDir.WAIT, score);
    }
    reasons.push(`Padr\xE3o: ${h.name} \u2014 ${h.why}`);
    evidences.push({ label: `Playbook: ${h.name}`, value: `${h.direction} (score ${formatNum(score, 2)})` });
    const legacyCategory = /inside bar|doji/i.test(h.name) ? "indecision" : /três soldados|três corvos|continuação/i.test(h.name) ? "continuation" : "reversal";
    const legacyConfirmed = !/harami|tweezer|inside bar/i.test(h.name);
    guideHits.push({ name: h.name, direction: h.direction, score, confirmation: h.confirmation, invalidation: h.invalidation, why: h.why, triggerLabel: label, source: "legacy", confirmed: legacyConfirmed, category: legacyCategory });
  }
  for (const m of patternMatches) {
    if (isDuplicatePattern(m)) continue;
    if (m.direction === "WAIT") {
      if (!guideHits.some((g) => g.name.toLowerCase() === m.name.toLowerCase())) {
        guideHits.push({ name: m.name, direction: m.direction, score: m.score, confirmation: m.confirmation, invalidation: m.invalidation, why: m.why, triggerLabel: m.triggerLabel, source: "library", confirmed: m.confirmed, category: m.category });
      }
      continue;
    }
    const weakUnconfirmed = !m.confirmed && /harami|long lower shadow|long upper shadow|tweezer|hanging man|inverted hammer/i.test(m.name.toLowerCase());
    const score = m.score * 0.9 * (weakUnconfirmed ? 0.55 : 1);
    if (m.direction === "CALL") {
      bull += score;
      patternScoreByDir.CALL = Math.max(patternScoreByDir.CALL, score);
    } else {
      bear += score;
      patternScoreByDir.PUT = Math.max(patternScoreByDir.PUT, score);
    }
    reasons.push(`Padr\xE3o (biblioteca): ${m.name} \u2014 ${m.why}`);
    evidences.push({ label: `Padr\xE3o: ${m.name}`, value: `${m.direction} (${m.category}, score ${formatNum(m.score, 2)}${weakUnconfirmed ? ", n\xE3o confirmado" : ""})` });
    guideHits.push({ name: m.name, direction: m.direction, score, confirmation: m.confirmation, invalidation: m.invalidation, why: m.why, triggerLabel: m.triggerLabel, source: "library", confirmed: m.confirmed, category: m.category });
  }
  bull += playbookBull;
  bear += playbookBear;
  if (zoneSignal) {
    const zScore = Math.max(1.5, zoneSignal.score ?? 1.5);
    if (zoneSignal.direction === "CALL") bull += zScore;
    else bear += zScore;
    patternScoreByDir[zoneSignal.direction] = Math.max(patternScoreByDir[zoneSignal.direction], zScore + 0.3);
    reasons.push(`Gatilho em zona S/D: ${zoneSignal.patternLabel ?? zoneSignal.label ?? "revers\xE3o confirmada"} \u2014 ${zoneSignal.explanation ?? "rejei\xE7\xE3o confirmada na zona"}`);
    evidences.push({ label: "Gatilho em zona Supply/Demand", value: `${zoneSignal.patternLabel ?? zoneSignal.label ?? "Confirma\xE7\xE3o"} \u2192 ${zoneSignal.direction}` });
  }
  if (guideHits.length > 0) basis.push(`Price Action aplicado (${guideHits.length} padr\xE3o(\xF5es) detectado(s) na biblioteca/playbook)`);
  else {
    missing.push("Nenhum padr\xE3o cl\xE1ssico forte detectado no candle atual/anterior (decis\xE3o por estrutura/fluxo).");
    basis.push("Sem padr\xE3o cl\xE1ssico forte; decis\xE3o por estrutura + fluxo de candles");
  }
  if (isAltaForte) {
    bull += 0.95;
    reasons.push("Estrutura de ALTA FORTE (topos e fundos ascendentes + inclina\xE7\xE3o positiva).");
  } else if (isBaixaForte) {
    bear += 0.95;
    reasons.push("Estrutura de BAIXA FORTE (topos e fundos descendentes + inclina\xE7\xE3o negativa).");
  } else if (isPullAlta) {
    bull += 0.55;
    reasons.push("Pullback em tend\xEAncia de alta: corre\xE7\xE3o dentro da estrutura compradora.");
  } else if (isPullBaixa) {
    bear += 0.55;
    reasons.push("Pullback em tend\xEAncia de baixa: corre\xE7\xE3o dentro da estrutura vendedora.");
  } else if (isRevFundo) {
    bull += 1;
    reasons.push("Revers\xE3o de fundo detectada na estrutura (perda de for\xE7a vendedora).");
  } else if (isRevTopo) {
    bear += 1;
    reasons.push("Revers\xE3o de topo detectada na estrutura (perda de for\xE7a compradora).");
  } else if (isLateralStruct) {
    bull *= 0.96;
    bear *= 0.96;
  }
  const strongReversalFor = (dir) => {
    if (zoneSignal && zoneSignal.direction === dir) return true;
    return guideHits.some((g) => {
      if (g.direction !== dir || !g.confirmed || g.score < 1.2) return false;
      if (g.source === "legacy") return /engolfo|martelo|morning star|evening star|estrela|shooting|pin bar|falso rompimento/i.test(g.name);
      return g.category === "reversal";
    });
  };
  const leadSide = bull > bear ? "CALL" : bear > bull ? "PUT" : "WAIT";
  const counterToStrong = leadSide === "CALL" && isBaixaForte && !isRevFundo && !strongReversalFor("CALL") || leadSide === "PUT" && isAltaForte && !isRevTopo && !strongReversalFor("PUT");
  if (counterToStrong) {
    if (leadSide === "CALL") bull *= 0.35;
    else bear *= 0.35;
    reasons.push(`Sinal ${leadSide} contra estrutura forte oposta sem padr\xE3o de revers\xE3o confirmado/gatilho em zona: peso reduzido (corre\xE7\xE3o fraca).`);
    basis.push("Contra-tend\xEAncia estrutural sem confirma\xE7\xE3o de revers\xE3o");
  }
  const microSlope5 = linearRegressionSlope(closes, Math.min(5, closes.length));
  const microSlope8 = linearRegressionSlope(closes, Math.min(8, closes.length));
  const last6 = candles.slice(-6);
  let alternations = 0;
  for (let i = 1; i < last6.length; i++) {
    const a = last6[i - 1].color;
    const b = last6[i].color;
    if (a === "green" && b === "red" || a === "red" && b === "green") alternations++;
  }
  const erWindow = closes.slice(-10);
  let pathSum = 0;
  for (let i = 1; i < erWindow.length; i++) pathSum += Math.abs(erWindow[i] - erWindow[i - 1]);
  const netMove = erWindow.length > 1 ? Math.abs(erWindow[erWindow.length - 1] - erWindow[0]) : 0;
  const efficiency = pathSum > 0 ? netMove / pathSum : 0;
  evidences.push({ label: "Efici\xEAncia direcional (10)", value: `${formatNum(efficiency * 100, 1)}%` });
  evidences.push({ label: "Altern\xE2ncias (6 candles)", value: String(alternations) });
  if (alternations >= 4) {
    bull *= 0.82;
    bear *= 0.82;
    reasons.push(`Mercado com altern\xE2ncia/indecis\xE3o (${alternations} altern\xE2ncias recentes) \u2014 confian\xE7a reduzida.`);
    basis.push("Penalidade por chop/altern\xE2ncia");
  } else if (alternations >= 3) {
    bull *= 0.9;
    bear *= 0.9;
    reasons.push(`Altern\xE2ncia moderada (${alternations} altern\xE2ncias recentes).`);
  }
  if (efficiency < 0.2) {
    bull *= 0.84;
    bear *= 0.84;
    reasons.push(`Baixa efici\xEAncia direcional (${formatNum(efficiency * 100, 1)}%) \u2014 ru\xEDdo alto.`);
    basis.push("Efici\xEAncia direcional baixa");
  } else if (efficiency < 0.35) {
    bull *= 0.93;
    bear *= 0.93;
    reasons.push(`Efici\xEAncia direcional moderada (${formatNum(efficiency * 100, 1)}%).`);
  }
  const adxSeries = adx(highs, lows, closes, 14);
  const adx14v = lastValue(adxSeries);
  if (adx14v !== null) evidences.push({ label: "ADX 14 [diagn\xF3stico]", value: formatNum(adx14v, 2) });
  const contradiction = bull > 1 && bear > 1 ? Math.min(bull, bear) / Math.max(bull, bear) : 0;
  if (contradiction > 0.75) {
    bull *= 0.92;
    bear *= 0.92;
    reasons.push("Sinais mistos entre alta e baixa: proje\xE7\xE3o menos confi\xE1vel.");
  }
  const isIndecisionCandle = (c) => {
    if (c.range <= 0) return false;
    const b = bodyPct2(c);
    if (b <= 0.15) return true;
    return b <= 0.28 && upperPct2(c) >= 0.22 && lowerPct2(c) >= 0.22;
  };
  const last3Indecision = last3.length >= 3 && last3.every((c) => isIndecisionCandle(c) && bodyPct2(c) <= 0.28);
  const noBodyLast3 = last3.length >= 3 && last3.every((c) => bodyPct2(c) <= 0.24);
  const touchingKeyLevel = zoneSignal !== null || zoneTouched !== null || nearSupportStruct || nearResistanceStruct || (last.low - recentLow) / range5 <= 0.1 || (recentHigh - last.high) / range5 <= 0.1;
  const stagnation = last3Indecision && noBodyLast3 && !touchingKeyLevel;
  if (stagnation) {
    reasons.push("Estagna\xE7\xE3o extrema: 3+ candles de indecis\xE3o (Doji/Spinning Top) sem corpo relevante e sem toque em zona relevante \u2014 aguardar rompimento.");
    basis.push("Estagna\xE7\xE3o extrema (3+ Doji/Spinning Top sem corpo)");
  }
  const diff = Math.abs(bull - bear);
  const total = bull + bear;
  const dominance = total > 0 ? diff / total : 0;
  const side = bull > bear ? "CALL" : bear > bull ? "PUT" : "WAIT";
  const isolatedDoji = lastBody <= 0.15 && Math.abs(lastUp - lastLow) < 0.35 && !zoneSignal && patternScoreByDir.CALL < 1.25 && patternScoreByDir.PUT < 1.25 && !strongTrendUpLocal && !strongTrendDownLocal && !isAltaForte && !isBaixaForte && !isRevFundo && !isRevTopo && !isPullAlta && !isPullBaixa;
  const strongChop = alternations >= 4 && efficiency < 0.2;
  const chopBlocked = strongChop && !zoneSignal && patternScoreByDir.CALL < 1.25 && patternScoreByDir.PUT < 1.25;
  const mixedStructure = context.structureConflict === true || isLateralStruct && /estrutura mista|topos ascendentes.*fundos descendentes|topos descendentes.*fundos ascendentes/i.test(String(context.structureExplanation ?? ""));
  const confirmedSideTrigger = side !== "WAIT" && strongReversalFor(side);
  const lastInsideBar = !!prev && last.high <= prev.high && last.low >= prev.low;
  const insideBarWait = lastInsideBar && !zoneSignal && !confirmedSideTrigger;
  const volatileMixedWait = mixedStructure && !confirmedSideTrigger;
  const contextWait = insideBarWait || volatileMixedWait;
  let bias = stagnation || isolatedDoji || chopBlocked || contextWait || diff < 0.3 ? "WAIT" : side;
  let direction = "WAIT";
  if (!stagnation && !isolatedDoji && !chopBlocked && !contextWait && diff >= 0.85 && side !== "WAIT") direction = side;
  if (isolatedDoji) reasons.push("Doji isolado sem contexto de zona/tend\xEAncia: abertura e fechamento equivalentes, sem gatilho direcional.");
  if (chopBlocked) reasons.push("Chop forte (altern\xE2ncia alta + efici\xEAncia direcional baixa) sem padr\xE3o/gatilho de zona dominante \u2014 aguardar rompimento com corpo.");
  if (insideBarWait) reasons.push("Inside Bar / Harami sem confirma\xE7\xE3o de rompimento (candle atual dentro do range anterior) \u2014 aguardar rompimento do candle m\xE3e.");
  if (volatileMixedWait) reasons.push("Estrutura mista/vol\xE1til (topos e fundos em expans\xE3o contradit\xF3ria) sem gatilho confirmado \u2014 aguardar defini\xE7\xE3o direcional.");
  const qualityLow = qualityScore !== null ? qualityScore < 40 : false;
  if (qualityLow) {
    reasons.push(`Qualidade visual baixa (${qualityScore}%) reduz confiabilidade do gatilho.`);
    basis.push("Qualidade visual baixa");
    direction = "WAIT";
  }
  const winningDir = direction !== "WAIT" ? direction : bias;
  const winningPatternScore = winningDir === "CALL" ? patternScoreByDir.CALL : winningDir === "PUT" ? patternScoreByDir.PUT : 0;
  const strongPattern = winningDir !== "WAIT" && winningPatternScore >= 1.2;
  const zoneAligned = !!zoneSignal && zoneSignal.direction === winningDir;
  const structureAligned = winningDir === "CALL" && (isAltaForte || isPullAlta || isRevFundo || context.structureDirection === "CALL" && !isLateralStruct) || winningDir === "PUT" && (isBaixaForte || isPullBaixa || isRevTopo || context.structureDirection === "PUT" && !isLateralStruct) || winningDir === "CALL" && (trendUpLocal || !trendDownLocal && nearSupport) || winningDir === "PUT" && (trendDownLocal || !trendUpLocal && nearResistance);
  let confidence = Math.round(
    40 + diff * 8.2 + dominance * 23 + Math.min(candles.length, 80) * 0.08 + (strongPattern ? 6 : 0) + (zoneAligned ? 7 : 0) + (structureAligned ? 4 : 0) + (winningDir !== "WAIT" && guideHits.some((g) => g.direction === winningDir && g.score >= 1.3) && strongPattern ? 2 : 0)
  );
  if (alternations >= 4) confidence -= 7;
  else if (alternations >= 3) confidence -= 3;
  if (efficiency < 0.2) confidence -= 7;
  else if (efficiency < 0.35) confidence -= 3;
  if (contradiction > 0.75) confidence -= 5;
  if (formingProvisional) confidence -= 4;
  if (qualityLow) confidence -= 8;
  confidence = clamp(confidence, 15, 88);
  if (stagnation || chopBlocked || insideBarWait) confidence = Math.min(confidence, 50);
  if (volatileMixedWait) confidence = Math.min(confidence, 45);
  if (direction === "WAIT") confidence = Math.min(confidence, 55);
  const triggerConfirmed = direction !== "WAIT" && !qualityLow && !stagnation && confidence >= 55 && diff >= 0.85;
  if (!triggerConfirmed && direction !== "WAIT") {
    reasons.push(`Vi\xE9s ${direction} detectado, mas sem gatilho confirmado (filtro de qualidade) \u2014 aguardar.`);
    direction = "WAIT";
  }
  let bullProb = 50 + (bull - bear) * 6.2;
  bullProb = clamp(bullProb, 10, 90);
  const indecision = stagnation ? 26 : lastBody < 0.2 ? 12 : lastBody < 0.35 ? 7 : 4;
  const neutralProbRaw = clamp(indecision + (direction === "WAIT" ? 10 : 0) + (alternations >= 4 ? 5 : 0), 4, 46);
  const rem = 100 - neutralProbRaw;
  bullProb = clamp(bullProb / 100 * rem, 4, 96);
  let bearProb = clamp(rem - bullProb, 4, 96);
  const sumP = bullProb + bearProb + neutralProbRaw;
  const nBull = bullProb / sumP * 100;
  const nBear = bearProb / sumP * 100;
  const nNeutral = neutralProbRaw / sumP * 100;
  const baseDir = direction !== "WAIT" ? direction : bias !== "WAIT" ? bias : "WAIT";
  const projectedColor = direction === "CALL" ? "green" : direction === "PUT" ? "red" : "doji";
  const magnitude = momentumLabel(confidence);
  const uncertainty = clamp(
    5 + (alternations >= 4 ? 6 : alternations >= 3 ? 3 : 0) + (contradiction > 0.75 ? 4 : 0) + (formingProvisional ? 6 : 0) + (qualityLow ? 5 : 0) + (efficiency < 0.35 ? 4 : 0) + (stagnation ? 6 : 0),
    4,
    18
  );
  const confidenceRange = { min: clamp(confidence - uncertainty, 5, 95), max: clamp(confidence + uncertainty, 5, 99) };
  const lastClose = last.close;
  const directionSign = baseDir === "CALL" ? 1 : baseDir === "PUT" ? -1 : 0;
  const move = projRangeOf(last5) * (0.35 + dominance * 0.45) * directionSign;
  const projectedClose = clamp(lastClose + move, 0, 1);
  const projectedOpen = lastClose;
  const projRange = projRangeOf(last5);
  const wickExtraUp = projRange * (baseDir === "PUT" ? 0.28 : 0.18);
  const wickExtraDn = projRange * (baseDir === "CALL" ? 0.28 : 0.18);
  const projectedHigh = clamp(Math.max(projectedOpen, projectedClose) + wickExtraUp, 0, 1);
  const projectedLow = clamp(Math.min(projectedOpen, projectedClose) - wickExtraDn, 0, 1);
  const candlesProjection = buildNextCandles({
    baseClose: projectedClose,
    baseRange: projRange,
    direction: baseDir,
    confidence,
    bullProb: nBull,
    bearProb: nBear,
    slope: microSlope5 ?? 0
  });
  const horizons = buildHorizons({
    direction: baseDir,
    confidence,
    bullProb: nBull,
    bearProb: nBear,
    neutralProb: nNeutral,
    baseRange: projRange,
    dominance,
    contradiction,
    isChoppy: alternations >= 4,
    efficiency,
    macroConflict: false,
    reasons
  });
  const deriveLocalTrend = (dir) => {
    if (!dir || dir === "WAIT") return "LATERAL";
    if (trendUp) return dir === "CALL" ? "CONTINUA\xC7\xC3O DE ALTA" : "PULLBACK EM TEND\xCANCIA DE ALTA";
    if (trendDown) return dir === "PUT" ? "CONTINUA\xC7\xC3O DE BAIXA" : "REVERS\xC3O DE ALTA";
    if (dir === "CALL") return nearSupport || isRevFundo ? "REVERS\xC3O DE ALTA" : "CONTINUA\xC7\xC3O DE ALTA";
    return nearResistance || isRevTopo ? "REVERS\xC3O DE BAIXA" : "CONTINUA\xC7\xC3O DE BAIXA";
  };
  let trendProbable;
  if (isAltaForte) trendProbable = "CONTINUA\xC7\xC3O DE ALTA";
  else if (isBaixaForte) trendProbable = "CONTINUA\xC7\xC3O DE BAIXA";
  else if (isRevTopo) trendProbable = "REVERS\xC3O DE BAIXA";
  else if (isRevFundo) trendProbable = "REVERS\xC3O DE ALTA";
  else if (isPullAlta) trendProbable = "PULLBACK EM TEND\xCANCIA DE ALTA";
  else if (isPullBaixa) trendProbable = "PULLBACK EM TEND\xCANCIA DE BAIXA";
  else if (isLateralStruct) trendProbable = deriveLocalTrend(direction !== "WAIT" ? direction : bias);
  else trendProbable = deriveLocalTrend(direction !== "WAIT" ? direction : bias);
  const zoneType = zoneSignal ? zoneSignal.direction === "PUT" ? "supply" : "demand" : zoneTouched ? zoneTouched : nearSupportStruct || nearSupportLocal ? "support" : nearResistanceStruct || nearResistanceLocal ? "resistance" : "none";
  const zoneLabel = zoneType === "supply" ? supplyZoneLabel ?? "Zona de Supply" : zoneType === "demand" ? demandZoneLabel ?? "Zona de Demanda" : zoneType === "support" ? supportCtx !== null ? `Suporte ${formatNum(supportCtx, 4)}` : "Suporte local (m\xEDnima recente)" : zoneType === "resistance" ? resistanceCtx !== null ? `Resist\xEAncia ${formatNum(resistanceCtx, 4)}` : "Resist\xEAncia local (m\xE1xima recente)" : "Sem zona relevante";
  const zone = {
    type: zoneType,
    label: zoneLabel,
    touched: zoneTouched !== null || !!zoneSignal || touchingKeyLevel,
    signal: zoneSignal ? zoneSignal.patternLabel ?? zoneSignal.label ?? "Revers\xE3o confirmada na zona" : null
  };
  const winningGuide = guideHits.filter((g) => g.direction === winningDir && g.direction !== "WAIT").sort((a, b) => b.score - a.score)[0];
  let triggerLabel;
  if (direction === "WAIT" && stagnation) triggerLabel = "Estagna\xE7\xE3o: Dojis/Spinning Tops sem corpo (aguardar rompimento)";
  else if (direction === "WAIT" && volatileMixedWait) triggerLabel = "Estrutura mista/vol\xE1til sem gatilho confirmado (aguardar)";
  else if (direction === "WAIT" && insideBarWait) triggerLabel = "Inside Bar / Harami sem confirma\xE7\xE3o (aguardar rompimento)";
  else if (direction === "WAIT") triggerLabel = bias !== "WAIT" ? `Vi\xE9s ${bias === "CALL" ? "de Alta" : "de Baixa"} sem confirma\xE7\xE3o` : "Sem gatilho confirmado";
  else if (zoneAligned && zoneSignal) triggerLabel = zoneSignal.patternLabel ?? zoneSignal.label ?? "Revers\xE3o confirmada em zona S/D";
  else if (winningGuide) triggerLabel = winningGuide.triggerLabel || winningGuide.name;
  else if (direction === "CALL") triggerLabel = trendUp ? "Continua\xE7\xE3o de Fluxo de Alta" : "Fluxo Comprador (Price Action)";
  else triggerLabel = trendDown ? "Continua\xE7\xE3o de Fluxo de Baixa" : "Fluxo Vendedor (Price Action)";
  const trendExplanation = (() => {
    const ctxExpl = typeof context.structureExplanation === "string" && context.structureExplanation.trim().length > 0;
    const parts = [];
    if (ctxExpl && !isLateralStruct) parts.push(context.structureExplanation.trim());
    else {
      const topo = trendUp ? "topos e fundos ascendentes" : trendDown ? "topos e fundos descendentes" : "topos/fundos laterais sem sequ\xEAncia dominante";
      parts.push(`Leitura Price Action: ${topo}; movimento recente ${trendUp ? "comprador" : trendDown ? "vendedor" : "lateral"} nos \xFAltimos candles.`);
    }
    if (zoneSignal) parts.push(`Gatilho confirmado: ${zoneSignal.patternLabel ?? "padr\xE3o de revers\xE3o"} (${zoneSignal.zoneLabel ?? zoneLabel}).`);
    else if (zoneTouched) parts.push(`Pre\xE7o em ${zoneType === "supply" ? "Zona de Supply" : "Zona de Demanda"} (${zoneLabel})${zone.signal ? "" : " aguardando candle de confirma\xE7\xE3o"}.`);
    else if (zoneType === "support") parts.push(`Pre\xE7o testando suporte (${zoneLabel}).`);
    else if (zoneType === "resistance") parts.push(`Pre\xE7o testando resist\xEAncia (${zoneLabel}).`);
    if (trendProbable.includes("PULLBACK")) parts.push("Corre\xE7\xE3o curta dentro da tend\xEAncia principal; retomada esperada se o suporte/resist\xEAncia da estrutura segurar.");
    if (stagnation) parts.push("Mercado sem corpo direcional (3+ Dojis/Spinning Tops) \u2014 aguardar rompimento com corpo.");
    return parts.join(" ");
  })();
  const entryTiming = direction === "WAIT" ? "AGUARDAR" : formingProvisional ? "AP\xD3S FECHAMENTO DO CANDLE" : secondsLeft !== null && secondsLeft <= 15 ? "NO PR\xD3XIMO CANDLE" : lastClosed ? "IMEDIATA" : "AP\xD3S FECHAMENTO DO CANDLE";
  const refClose = last.close;
  const refHigh = last.high;
  const refLow = last.low;
  const observed = [
    `Candle ATUAL (${last.color === "green" ? "verde" : last.color === "red" ? "vermelho" : "doji"}): corpo ${formatNum(lastBody * 100, 1)}%, pavio sup ${formatNum(lastUp * 100, 1)}%, pavio inf ${formatNum(lastLow * 100, 1)}%, fechamento relativo ${formatNum(closePos * 100, 0)}% do range.`,
    prev ? `Candle ANTERIOR (${prev.color === "green" ? "verde" : prev.color === "red" ? "vermelho" : "doji"}): corpo ${formatNum(prevBody * 100, 1)}%. Rela\xE7\xE3o atual x anterior: ${isBull(last) && isBear(prev) ? "revers\xE3o compradora" : isBear(last) && isBull(prev) ? "revers\xE3o vendedora" : isBull(last) && isBull(prev) ? "continua\xE7\xE3o compradora" : isBear(last) && isBear(prev) ? "continua\xE7\xE3o vendedora" : "indefinida"}.` : "Candle anterior indispon\xEDvel.",
    `Contexto: ${trendUp ? "tend\xEAncia/press\xE3o de alta" : trendDown ? "tend\xEAncia/press\xE3o de baixa" : "lateral"} | zona: ${zoneType === "none" ? "meio do range" : zoneLabel} | efici\xEAncia ${formatNum(efficiency * 100, 1)}% | altern\xE2ncias ${alternations}.`,
    `Padr\xF5es/estrutura: ${guideHits.slice(0, 4).map((g) => `${g.name} (${g.direction})`).join(", ") || "nenhum padr\xE3o cl\xE1ssico forte"} | tend\xEAncia prov\xE1vel: ${trendProbable}.`
  ];
  const interpretation = [
    `Vi\xE9s heur\xEDstico: ${bias}${triggerConfirmed ? " (gatilho confirmado)" : " (sem gatilho \u2014 aguardar confirma\xE7\xE3o)"}. Dire\xE7\xE3o acion\xE1vel: ${direction}.`,
    `Gatilho principal: ${triggerLabel}.`,
    stagnation ? "Estagna\xE7\xE3o extrema detectada: 3+ Dojis/Spinning Tops sem corpo e sem toque em zona relevante." : "Sem estagna\xE7\xE3o extrema: h\xE1 corpo/fluxo ou toque em zona relevante.",
    formingProvisional ? "Candle atual em forma\xE7\xE3o/leitura provis\xF3ria: confirma\xE7\xE3o depende do fechamento." : "Candle atual considerado est\xE1vel para leitura.",
    formingProvisional ? "Candle em forma\xE7\xE3o: vi\xE9s projetado de forma provis\xF3ria; priorizar entrada ap\xF3s fechamento." : `Momento de entrada sugerido: ${entryTiming}.`
  ];
  if (guideHits.length > 0) {
    interpretation.push(`Padr\xF5es detectados (candle atual/anterior): ${guideHits.slice(0, 4).map((p) => p.name).join(", ")}.`);
  }
  const hypothesis = [
    `Cen\xE1rio 1 (continua\xE7\xE3o ${baseDir === "CALL" ? "de alta" : baseDir === "PUT" ? "de baixa" : "neutra"}): pr\xF3ximo candle rompe a refer\xEAncia com corpo e fecha fora dela.`,
    "Cen\xE1rio 2 (corre\xE7\xE3o/pullback): o pre\xE7o devolve parte do movimento e busca a zona de origem.",
    "Cen\xE1rio 3 (revers\xE3o): falha no rompimento + pavio de rejei\xE7\xE3o + fechamento contra o candle atual."
  ];
  const whatConfirms = [];
  const whatInvalidates = [];
  if (bias === "CALL" || direction === "WAIT" && trendProbable.includes("ALTA")) {
    whatConfirms.push(`Fechamento do pr\xF3ximo candle acima de ${formatNum(refHigh, 5)} com corpo verde e pavio superior pequeno.`);
    whatInvalidates.push(`Fechamento abaixo de ${formatNum(refLow, 5)} ou pavio superior forte rejeitando a m\xE1xima.`);
  } else if (bias === "PUT" || direction === "WAIT" && trendProbable.includes("BAIXA")) {
    whatConfirms.push(`Fechamento do pr\xF3ximo candle abaixo de ${formatNum(refLow, 5)} com corpo vermelho e pavio inferior pequeno.`);
    whatInvalidates.push(`Fechamento acima de ${formatNum(refHigh, 5)} ou pavio inferior forte rejeitando a m\xEDnima.`);
  } else {
    whatConfirms.push("Aguardar rompimento confirmado de um lado do range com corpo (sem pavio de rejei\xE7\xE3o).");
    whatInvalidates.push("Entrar sem rompimento confirmado em contexto neutro/lateral.");
  }
  whatInvalidates.push("Se o candle atual ainda estiver formando, a leitura \xE9 provis\xF3ria: confirmar no fechamento.");
  const bullScenario = {
    probability: Number(nBull.toFixed(1)),
    heuristicScore: Number(nBull.toFixed(1)),
    target: clamp(refClose + projRange * (0.4 + dominance * 0.4), 0, 1),
    description: bias === "CALL" ? "Continuidade compradora: pr\xF3ximo candle expande acima da m\xE1xima de refer\xEAncia com corpo verde." : "Corre\xE7\xE3o/revers\xE3o compradora: rejei\xE7\xE3o da m\xEDnima e recupera\xE7\xE3o acima da refer\xEAncia.",
    confirmation: `Fechamento acima de ${formatNum(refHigh, 5)} com corpo comprador.`,
    invalidation: `Perda de ${formatNum(refLow, 5)} ou pavio superior forte com fechamento fraco.`
  };
  const bearScenario = {
    probability: Number(nBear.toFixed(1)),
    heuristicScore: Number(nBear.toFixed(1)),
    target: clamp(refClose - projRange * (0.4 + dominance * 0.4), 0, 1),
    description: bias === "PUT" ? "Continuidade vendedora: pr\xF3ximo candle expande abaixo da m\xEDnima de refer\xEAncia com corpo vermelho." : "Corre\xE7\xE3o/revers\xE3o vendedora: rejei\xE7\xE3o da m\xE1xima e perda da refer\xEAncia.",
    confirmation: `Fechamento abaixo de ${formatNum(refLow, 5)} com corpo vendedor.`,
    invalidation: `Recupera\xE7\xE3o acima de ${formatNum(refHigh, 5)} ou pavio inferior forte.`
  };
  const neutralScenario = {
    probability: Number(nNeutral.toFixed(1)),
    heuristicScore: Number(nNeutral.toFixed(1)),
    description: "Consolida\xE7\xE3o/indecis\xE3o: candle pequeno, pavios nos dois lados ou perman\xEAncia no range.",
    confirmation: "Candle fechar dentro do range anterior com corpo reduzido.",
    invalidation: "Rompimento com corpo forte e fechamento fora do range."
  };
  const playbookGuide = guideHits.slice(0, 8).map((p) => ({
    name: p.name,
    direction: p.direction,
    confirmation: p.confirmation,
    invalidation: p.invalidation,
    why: p.why
  }));
  const projection = {
    direction,
    bias,
    biasConfidence: clamp(Math.round(38 + diff * 9 + dominance * 26), 15, 92),
    confidenceRange,
    triggerConfirmed,
    outputLabel: "SCORE_HEURISTICO",
    confidence,
    projectedClose,
    projectedHigh,
    projectedLow,
    projectedColor,
    magnitude,
    reasoning: reasons.slice(0, 16),
    scenarios: { bull: bullScenario, bear: bearScenario, neutral: neutralScenario },
    candles: candlesProjection,
    horizons,
    basis: (basis.length ? basis : ["Candle atual/anterior + Price Action + estrutura + zonas S/D"]).concat(["Sa\xEDda heur\xEDstica (n\xE3o calibrada como probabilidade real)"]),
    observed,
    interpretation,
    hypothesis,
    whatConfirms,
    whatInvalidates,
    triggerLabel,
    trendProbable,
    trendExplanation,
    zone,
    stagnation,
    entryTiming,
    projectedOHLC: { open: projectedOpen, high: projectedHigh, low: projectedLow, close: projectedClose },
    patternMatches: guideHits.map((g) => ({ name: g.name, direction: g.direction, score: Number(g.score.toFixed(2)), triggerLabel: g.triggerLabel, source: g.source }))
  };
  evidences.push({ label: "Vi\xE9s heur\xEDstico", value: bias });
  evidences.push({ label: "Dire\xE7\xE3o acion\xE1vel (gatilho)", value: direction });
  evidences.push({ label: "Gatilho / padr\xE3o principal", value: triggerLabel });
  evidences.push({ label: "Tend\xEAncia prov\xE1vel", value: trendProbable });
  evidences.push({ label: "Zona acionada", value: `${zone.label}${zone.touched ? " (tocada)" : ""}${zone.signal ? ` \u2014 ${zone.signal}` : ""}` });
  evidences.push({ label: "Score heur\xEDstico da proje\xE7\xE3o", value: `${confidence}% (faixa ${confidenceRange.min}-${confidenceRange.max}%)` });
  evidences.push({ label: "For\xE7a", value: magnitude });
  evidences.push({ label: "Momento de entrada", value: entryTiming });
  evidences.push({ label: "Score Alta/Baixa/Neutra", value: `${nBull.toFixed(1)}% / ${nBear.toFixed(1)}% / ${nNeutral.toFixed(1)}%` });
  evidences.push({ label: "Confirma cen\xE1rio principal", value: whatConfirms[0] || "N/D" });
  evidences.push({ label: "Invalida cen\xE1rio principal", value: whatInvalidates[0] || "N/D" });
  const result = {
    id: "nextCandle",
    name: "IA 15 \u2014 Pr\xF3ximo Candle (Proje\xE7\xE3o)",
    role: "Projeta o pr\xF3ximo candle com Price Action (padr\xF5es + estrutura + zonas S/D), sem depender de indicadores externos (score heur\xEDstico)",
    status: "ok",
    direction,
    technicalConfidence: confidence,
    dataQuality: clamp(Math.round(Math.min(candles.length, 80) / 80 * 100), 25, 100),
    evidences,
    missing,
    justification: [
      `Pr\xF3ximo candle (heur\xEDstico, Price Action): vi\xE9s ${bias}, dire\xE7\xE3o acion\xE1vel ${direction} (${confidence}%, faixa ${confidenceRange.min}-${confidenceRange.max}%, for\xE7a ${magnitude.toLowerCase()}).`,
      `Gatilho: ${triggerLabel}. Tend\xEAncia prov\xE1vel: ${trendProbable}.`,
      `Base principal: candle atual (${last.color}) + candle anterior (${prev?.color ?? "N/D"}) + padr\xF5es/estrutura/zonas.`,
      ...reasons.slice(0, 4)
    ].join(" "),
    meta: {
      bullScore: bull,
      bearScore: bear,
      diff,
      dominance,
      projection,
      nextCandleDirection: direction,
      nextCandleBias: bias,
      nextCandleConfidence: confidence,
      confidenceRange,
      triggerConfirmed,
      triggerLabel,
      trendProbable,
      trendExplanation,
      zone,
      stagnation,
      entryTiming,
      outputLabel: "SCORE_HEURISTICO",
      adx14: adx14v,
      efficiency,
      alternations,
      lastCandleForming,
      secondsLeft,
      playbook: playbookGuide,
      patternMatches: guideHits.map((g) => ({ name: g.name, direction: g.direction, score: Number(g.score.toFixed(2)), triggerLabel: g.triggerLabel, source: g.source })),
      projectedOHLC: { open: projectedOpen, high: projectedHigh, low: projectedLow, close: projectedClose }
    }
  };
  return { result, projection };
  function projRangeOf(cs) {
    const atr14arr = atr(highs, lows, closes, 14);
    const atrLast = lastValue(atr14arr);
    const avgR = avg2(cs.map((c) => c.range));
    return atrLast ?? avgR ?? last.range;
  }
}
function buildNextCandles(params) {
  const out = [];
  const { baseClose, baseRange: baseRange2, direction, confidence, bullProb, bearProb, slope } = params;
  for (let i = 1; i <= 3; i++) {
    const decay = i === 1 ? 1 : i === 2 ? 0.78 : 0.62;
    const localConf = clamp(Math.round(confidence * decay - (i - 1) * 4), 20, 95);
    let dir = direction;
    if (i > 1) {
      const gap = Math.abs(bullProb - bearProb);
      if (gap < 8) dir = "WAIT";
      else if (direction === "WAIT") dir = bullProb > bearProb ? "CALL" : "PUT";
      else dir = direction;
      if (i === 3 && Math.abs(slope) < baseRange2 * 0.01 && localConf < 55) dir = "WAIT";
    }
    const color = dir === "CALL" ? "green" : dir === "PUT" ? "red" : "doji";
    const estRange = baseRange2 * (i === 1 ? 1 : i === 2 ? 0.92 : 0.85);
    const note = i === 1 ? dir === "WAIT" ? "Pr\xF3ximo candle tende a indecis\xE3o/pequena oscila\xE7\xE3o." : `Pr\xF3ximo candle tende a ${dir === "CALL" ? "alta" : "baixa"} com base no candle atual/anterior.` : i === 2 ? dir === "WAIT" ? "Segundo candle pode consolidar antes de definir dire\xE7\xE3o." : `Segundo candle pode manter ${dir === "CALL" ? "press\xE3o compradora" : "press\xE3o vendedora"} se o primeiro confirmar.` : dir === "WAIT" ? "Terceiro candle com maior incerteza; use confirma\xE7\xE3o." : `Terceiro candle projeta continua\xE7\xE3o ${dir === "CALL" ? "altista" : "baixista"}, por\xE9m com incerteza maior.`;
    out.push({ index: i, direction: dir, color, confidence: localConf, estimatedRange: Number(estRange.toFixed(6)), note });
  }
  return out;
}
function buildHorizons(params) {
  const { direction, confidence, bullProb, bearProb, neutralProb, baseRange: baseRange2, dominance, contradiction, isChoppy, efficiency, macroConflict, reasons } = params;
  const horizons = [1, 2, 3, 5];
  return horizons.map((h) => {
    const decay = h === 1 ? 1 : h === 2 ? 0.84 : h === 3 ? 0.7 : 0.52;
    const uncertaintyBoost = h === 1 ? 0 : h === 2 ? 4 : h === 3 ? 8 : 14;
    let pBull = 33.34 + (bullProb - 33.34) * decay;
    let pBear = 33.34 + (bearProb - 33.34) * decay;
    let pNeutral = 100 - pBull - pBear;
    pNeutral = clamp(pNeutral + uncertaintyBoost + (isChoppy ? 4 : 0) + (contradiction > 0.72 ? 3 : 0) + (efficiency < 0.2 ? 4 : 0), 5, 60);
    const rem = 100 - pNeutral;
    const bullShare = pBull + pBear > 0 ? pBull / (pBull + pBear) : 0.5;
    pBull = clamp(rem * bullShare, 5, 90);
    pBear = clamp(rem - pBull, 5, 90);
    const sum2 = pBull + pBear + pNeutral;
    pBull = pBull / sum2 * 100;
    pBear = pBear / sum2 * 100;
    pNeutral = pNeutral / sum2 * 100;
    let dir = direction;
    const top = Math.max(pBull, pBear, pNeutral);
    const gap = Math.abs(pBull - pBear);
    if (pNeutral === top || gap < (h <= 2 ? 6 : 10)) dir = "WAIT";
    else dir = pBull > pBear ? "CALL" : "PUT";
    const conf = clamp(Math.round(confidence * decay - (isChoppy ? 8 : 0) - (macroConflict ? 4 : 0) - (contradiction > 0.72 ? 4 : 0)), 15, 95);
    const magnitude = conf >= 68 ? "FORTE" : conf >= 48 ? "MODERADA" : "FRACA";
    const rangeEstimate = Number((baseRange2 * (h === 1 ? 1 : h === 2 ? 1.25 : h === 3 ? 1.55 : 2.1)).toFixed(6));
    const rationale = [];
    if (dir === "CALL") rationale.push("Score heur\xEDstico de alta supera baixa no horizonte, com base no candle atual/anterior + contexto.");
    else if (dir === "PUT") rationale.push("Score heur\xEDstico de baixa supera alta no horizonte, com base no candle atual/anterior + contexto.");
    else rationale.push("Sem vantagem heur\xEDstica clara no horizonte (scores pr\xF3ximos ou neutralidade elevada).");
    if (h >= 3) rationale.push("Incerteza aumenta com o horizonte; usar confirma\xE7\xE3o de candles fechados.");
    if (dominance > 0.35 && dir !== "WAIT") rationale.push("Domin\xE2ncia direcional presente no curto prazo.");
    if (reasons.length > 0) rationale.push(reasons[Math.min(2, reasons.length - 1)]);
    const risks = [];
    if (isChoppy) risks.push("Mercado lateral/choppy pode invalidar a proje\xE7\xE3o.");
    if (contradiction > 0.72) risks.push("Sinais contradit\xF3rios entre indicadores.");
    if (macroConflict) risks.push("Conflito entre micro e macro tend\xEAncia.");
    if (efficiency < 0.2) risks.push("Baixa efici\xEAncia direcional (ru\xEDdo alto).");
    if (h >= 3) risks.push("Horizonte maior reduz confiabilidade da estimativa.");
    if (risks.length === 0) risks.push("Mesmo com conflu\xEAncia, ru\xEDdo/eventos podem alterar o pr\xF3ximo candle.");
    return {
      horizon: h,
      direction: dir,
      confidence: conf,
      probabilityUp: Number(pBull.toFixed(1)),
      probabilityDown: Number(pBear.toFixed(1)),
      probabilityNeutral: Number(pNeutral.toFixed(1)),
      heuristicScoreUp: Number(pBull.toFixed(1)),
      heuristicScoreDown: Number(pBear.toFixed(1)),
      heuristicScoreNeutral: Number(pNeutral.toFixed(1)),
      expectedMagnitude: magnitude,
      rangeEstimate,
      rationale: rationale.slice(0, 4),
      risks: risks.slice(0, 4)
    };
  });
}

// src/__test_nextcandle__.ts
function mk(i, open, close, high, low, forming = false) {
  const bodyTop = Math.max(open, close);
  const bodyBottom = Math.min(open, close);
  return {
    index: i,
    x: i,
    open,
    close,
    high,
    low,
    bodyTop,
    bodyBottom,
    wickTop: high,
    wickBottom: low,
    color: close > open ? "green" : close < open ? "red" : "doji",
    range: Math.max(1e-4, high - low),
    body: Math.abs(close - open),
    upperWick: Math.max(0, high - bodyTop),
    lowerWick: Math.max(0, bodyBottom - low),
    possiblyForming: forming
  };
}
function baseUptrend() {
  const arr = [];
  let p = 0.4;
  for (let i = 0; i < 20; i++) {
    const o = p;
    const c = p + 8e-3 + (i % 3 === 0 ? 2e-3 : 0);
    const h = c + 4e-3;
    const l = o - 3e-3;
    arr.push(mk(i, o, c, h, l));
    p = c - 2e-3;
  }
  return arr;
}
function baseDowntrend() {
  const arr = [];
  let p = 0.7;
  for (let i = 0; i < 20; i++) {
    const o = p;
    const c = p - 8e-3 - (i % 3 === 0 ? 2e-3 : 0);
    const h = o + 3e-3;
    const l = c - 4e-3;
    arr.push(mk(i, o, c, h, l));
    p = c + 2e-3;
  }
  return arr;
}
function baseRange() {
  const arr = [];
  let p = 0.5;
  for (let i = 0; i < 24; i++) {
    const dir = i % 2 === 0 ? 1 : -1;
    const o = p;
    const c = p + dir * 4e-3;
    const h = Math.max(o, c) + 3e-3;
    const l = Math.min(o, c) - 3e-3;
    arr.push(mk(i, o, c, h, l));
    p = 0.5 + dir * 2e-3;
  }
  return arr;
}
var cases = [];
{
  const c = baseDowntrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.52, 0.5, 0.525, 0.495));
  c.push(mk(lastIdx + 1, 0.495, 0.535, 0.54, 0.49));
  cases.push({ name: "Engolfo de alta (revers\xE3o)", candles: c, expectBias: "CALL" });
}
{
  const c = baseUptrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.6, 0.62, 0.625, 0.595));
  c.push(mk(lastIdx + 1, 0.625, 0.585, 0.63, 0.58));
  cases.push({ name: "Engolfo de baixa (revers\xE3o)", candles: c, expectBias: "PUT" });
}
{
  const c = baseDowntrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.445, 0.45, 0.452, 0.42));
  cases.push({ name: "Martelo (hammer) em suporte", candles: c, expectBias: "CALL" });
}
{
  const c = baseUptrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.7, 0.698, 0.735, 0.695));
  cases.push({ name: "Shooting star em resist\xEAncia", candles: c, expectBias: "PUT" });
}
{
  const c = baseRange();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.5, 0.501, 0.515, 0.485));
  cases.push({ name: "Doji/indecis\xE3o", candles: c, expectBias: "WAIT" });
}
{
  const c = baseUptrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.58, 0.6, 0.605, 0.577));
  c.push(mk(lastIdx + 1, 0.6, 0.62, 0.625, 0.598));
  cases.push({ name: "Tend\xEAncia forte de alta (continua\xE7\xE3o)", candles: c, expectBias: "CALL" });
}
{
  const c = baseDowntrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.46, 0.44, 0.463, 0.435));
  c.push(mk(lastIdx + 1, 0.44, 0.42, 0.443, 0.415));
  cases.push({ name: "Tend\xEAncia forte de baixa (continua\xE7\xE3o)", candles: c, expectBias: "PUT" });
}
{
  const c = baseUptrend();
  const lastIdx = c.length;
  c.push(mk(lastIdx, 0.6, 0.62, 0.625, 0.598, true));
  const r = analyzeNextCandle(c, { lastCandleForming: true, qualityScore: 80 });
  const noteMentionsForming = r.projection.interpretation.some((t) => /formação|provisória/i.test(t));
  const pass = r.projection.direction !== "WAIT" && r.projection.bias === "CALL" && r.projection.entryTiming === "AP\xD3S FECHAMENTO DO CANDLE" && noteMentionsForming;
  console.log(`${pass ? "PASS" : "FAIL"} | Candle em forma\xE7\xE3o: leitura provis\xF3ria CALL, entrada ap\xF3s fechamento | dir=${r.projection.direction} bias=${r.projection.bias} trigger=${r.projection.triggerConfirmed} timing=${r.projection.entryTiming}`);
  if (!pass) process.exitCode = 1;
}
{
  const c = baseRange();
  const r = analyzeNextCandle(c, { qualityScore: 80 });
  const pass = r.projection.direction === "WAIT" || r.projection.confidence < 70;
  console.log(`${pass ? "PASS" : "WARN"} | Lateral/altern\xE2ncia deve ser cauteloso | dir=${r.projection.direction} conf=${r.projection.confidence} reason=${r.projection.reasoning[0] ?? ""}`);
}
var fails = 0;
for (const tc of cases) {
  const r = analyzeNextCandle(tc.candles, { qualityScore: 82, lastCandleForming: false, timeframe: "M1" });
  const bias = r.projection.bias;
  const dir = r.projection.direction;
  let pass = true;
  if (tc.expectBias) pass = bias === tc.expectBias || tc.expectBias !== "WAIT" && dir === tc.expectBias;
  if (tc.expectNot) pass = pass && bias !== tc.expectNot && dir !== tc.expectNot;
  if (!pass) fails++;
  console.log(`${pass ? "PASS" : "FAIL"} | ${tc.name} | bias=${bias} dir=${dir} conf=${r.projection.confidence}% trigger=${r.projection.triggerConfirmed} color=${r.projection.projectedColor}`);
  if (!pass) {
    console.log(`  reasons: ${r.projection.reasoning.slice(0, 3).join(" || ")}`);
  }
}
if (fails > 0) {
  console.log(`
FAILURES: ${fails}`);
  process.exit(1);
} else {
  console.log(`
ALL NEXT-CANDLE TESTS PASSED (${cases.length} casos + 2 checks)`);
}
