// =============================================================
//  token → 美元的「估算」：依模型名稱比對單價（USD / 百萬 tokens）
//  這只是參考值：各家會調價、訂閱方案也不是照 token 計費，所以畫面一律寫「約」「估算」。
//  單價可以在 settings.json 的 prices 欄位覆寫：{ "模型名稱的一段文字": [輸入, 輸出, 快取讀, 快取寫] }
//  不認得的模型不計價（會列在 unpriced，免得默默少算）。
// =============================================================
// [比對, 輸入, 輸出, 快取讀, 快取寫]；由上往下，第一個符合的算數
const PRICES = [
  [/opus[-_ ]?(4[-._]?[5-9]|[5-9])/i, 5, 25, 0.5, 6.25],
  [/opus/i, 15, 75, 1.5, 18.75],
  [/sonnet/i, 3, 15, 0.3, 3.75],
  [/haiku[-_ ]?(4|5)/i, 1, 5, 0.1, 1.25],
  [/haiku/i, 0.8, 4, 0.08, 1],
  [/codex/i, 1.25, 10, 0.125, 0],
  [/gpt[-_ ]?5/i, 1.25, 10, 0.125, 0],
  [/gemini.*(pro|neon|carbon)|orchestrator/i, 1.25, 10, 0.31, 0],
  [/gemini.*(hydrogen|lite)/i, 0.1, 0.4, 0.025, 0],
  [/gemini.*(flash|helium)/i, 0.3, 2.5, 0.075, 0]
];

// 單價查表快取：預設表用 Map、自訂 overrides 用 WeakMap（overrides 物件換新時自動失效），避免每次彙整重複跑正規式
const defaultPriceCache = new Map();
const overridePriceCache = new WeakMap();

function compiledOverrides(overrides) {
  let entry = overridePriceCache.get(overrides);
  if (!entry) {
    const pairs = [];
    for (const [k, v] of Object.entries(overrides)) {
      if (k && Array.isArray(v) && v.length >= 2 && v.every(n => Number.isFinite(Number(n)) && Number(n) >= 0)) {
        pairs.push([String(k).toLowerCase(), [Number(v[0]), Number(v[1]), Number(v[2] || 0), Number(v[3] || 0)]]);
      }
    }
    entry = { pairs, map: new Map() };
    overridePriceCache.set(overrides, entry);
  }
  return entry;
}

// overrides：{ 文字: [in, out, cr, cw] }（來自設定）
function priceFor(model, overrides = null) {
  const name = String(model || '');
  if (overrides && typeof overrides === 'object') {
    const { pairs, map } = compiledOverrides(overrides);
    if (pairs.length) {
      if (map.has(name)) return map.get(name);
      const lower = name.toLowerCase();
      let res = null;
      for (let i = 0; i < pairs.length; i++) {
        if (lower.includes(pairs[i][0])) { res = pairs[i][1]; break; }
      }
      if (res === null) {
        const hit = PRICES.find(p => p[0].test(name));
        res = hit ? hit.slice(1) : null;
      }
      if (map.size < 2048) map.set(name, res);
      return res;
    }
  }
  if (defaultPriceCache.has(name)) return defaultPriceCache.get(name);
  const hit = PRICES.find(p => p[0].test(name));
  const res = hit ? hit.slice(1) : null;
  if (defaultPriceCache.size < 2048) defaultPriceCache.set(name, res);
  return res;
}

// bucket：[input, output, cache_read, cache_write, 次數]；回傳美元，沒有單價回 null
function costOf(model, bucket, overrides = null) {
  const p = priceFor(model, overrides);
  if (!p || !bucket) return null;
  return (bucket[0] * p[0] + bucket[1] * p[1] + bucket[2] * p[2] + bucket[3] * p[3]) / 1e6;
}

// 快取讀取相比一般輸入省下的估算美元（cache_read × (input單價 − cache_read單價)）
function savedByCache(model, bucket, overrides = null) {
  const p = priceFor(model, overrides);
  if (!p || !bucket || !(bucket[2] > 0)) return 0;
  return Math.max(0, bucket[2] * (p[0] - p[2])) / 1e6;
}

const fmtUsd = v => v == null || !Number.isFinite(v) ? '—' : v >= 100 ? '$' + Math.round(v) : v >= 1 ? '$' + v.toFixed(2) : '$' + v.toFixed(3);

module.exports = { PRICES, priceFor, costOf, savedByCache, fmtUsd };
