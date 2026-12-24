// =============================================================
//  3D 場景新聞看板的資料來源：抓台灣即時熱門新聞（全類別）的 RSS／Atom，只取標題、來源、時間、連結。
//  來源清單寫死在這裡，網頁不能指定網址（避免本機伺服器被當成任意網址的代理）。
//  不抓全文、不抓圖片。
// =============================================================
const SOURCES = [
  { id: 'yahoo', name: 'Yahoo 奇摩', url: 'https://tw.news.yahoo.com/rss' },
  { id: 'ettoday', name: 'ETtoday', url: 'https://feeds.feedburner.com/ettoday/realtime' },
  { id: 'ltn', name: '自由時報', url: 'https://news.ltn.com.tw/rss/all.xml' }
];
// 網頁每 6 分鐘來拿一次；快取稍短一點，確保每次來都是重新抓的
const TTL = 6 * 60e3 - 15e3, RETRY = 30e3, KEEP = 2 * 3600e3, TIMEOUT = 10e3, MAX_BYTES = 2 * 1024 * 1024, MAX_ITEMS = 8, MAX_TITLE = 120;
const UA = 'AI-Monitor-Center RSS reader';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
// 標籤裡面可能又有轉義的 HTML（&lt;b&gt;）：先解碼一次再去標籤、再解碼
const cleanTitle = s => {
  const t = decode(decode(s)).replace(/\s+/g, ' ').trim();
  return t.length > MAX_TITLE ? t.slice(0, MAX_TITLE - 1) + '…' : t;
};
const safeLink = s => { const v = decode(s).trim(); return /^https?:\/\//i.test(v) ? v : ''; };
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };
const toTime = s => { const t = Date.parse(decode(s).trim()); return Number.isFinite(t) ? t : 0; };

function parseFeed(xml, source) {
  const text = String(xml || ''), out = [];
  const items = text.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const it of items) {
    out.push({ title: cleanTitle(tag(it, 'title')), source: source.name, t: toTime(tag(it, 'pubDate') || tag(it, 'dc:date')), link: safeLink(tag(it, 'link')) });
  }
  const entries = text.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  for (const it of entries) {
    const links = it.match(/<link\b[^>]*>/gi) || [];
    const alt = links.find(l => /rel=["']alternate["']/i.test(l)) || links.find(l => !/rel=/i.test(l)) || links[0] || '';
    const href = (alt.match(/href=["']([^"']+)["']/i) || [])[1] || '';
    out.push({ title: cleanTitle(tag(it, 'title')), source: source.name, t: toTime(tag(it, 'published') || tag(it, 'updated')), link: safeLink(href) });
  }
  return out.filter(x => x.title);
}

// 新到舊、去重，取 n 則。每個來源最多先取 ceil(n／來源數) 則，發稿最快的來源才不會洗掉其他來源；不足再補。
function merge(lists, n = MAX_ITEMS) {
  const seen = new Set(), all = [];
  for (const x of lists.flat().sort((a, b) => (b.t || 0) - (a.t || 0))) {
    const k = x.link || x.title;
    if (seen.has(k)) continue;
    seen.add(k); all.push(x);
  }
  const cap = Math.ceil(n / Math.max(1, lists.filter(l => l && l.length).length)), per = new Map(), pick = new Set();
  for (const x of all) {
    if (pick.size >= n) break;
    const c = per.get(x.source) || 0;
    if (c < cap) { per.set(x.source, c + 1); pick.add(x); }
  }
  for (const x of all) { if (pick.size >= n) break; pick.add(x); }
  return all.filter(x => pick.has(x));
}

function createNews({ fetchImpl, now = Date.now, sources = SOURCES } = {}) {
  let cache = null, lastGood = null, pending = null;

  async function fetchOne(src) {
    const r = await fetchImpl(src.url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) throw new Error(src.name + ' HTTP ' + r.status);
    const len = Number(r.headers && r.headers.get && r.headers.get('content-length'));
    if (len > MAX_BYTES) throw new Error(src.name + ' 回應太大');
    const text = await r.text();
    if (text.length > MAX_BYTES) throw new Error(src.name + ' 回應太大');
    return parseFeed(text, src);
  }

  async function refresh() {
    const results = await Promise.allSettled(sources.map(fetchOne));
    const lists = results.filter(r => r.status === 'fulfilled').map(r => r.value);
    const errors = results.filter(r => r.status === 'rejected').map(r => String(r.reason && r.reason.message || r.reason));
    const items = merge(lists);
    const t = now();
    if (items.length) {
      lastGood = { updated: t, items };
      cache = { at: t, value: errors.length ? { ...lastGood, error: errors.join('；') } : lastGood };
    } else if (lastGood && t - lastGood.updated <= KEEP) {
      cache = { at: t - TTL + RETRY,   // 全部來源都失敗：30 秒後就能重試，不必等滿一輪
        value: { ...lastGood, error: errors.join('；') || '沒有新聞' } };
    } else {
      cache = { at: t - TTL + RETRY, value: { updated: t, items: [], error: errors.join('；') || '沒有新聞' } };
    }
    return cache.value;
  }

  return {
    list() {
      if (cache && now() - cache.at < TTL) return Promise.resolve(cache.value);
      if (!pending) pending = refresh().finally(() => { pending = null; });
      return pending;
    }
  };
}

createNews.parseFeed = parseFeed;
createNews.merge = merge;
createNews.SOURCES = SOURCES;
createNews.TTL = TTL;
module.exports = createNews;
