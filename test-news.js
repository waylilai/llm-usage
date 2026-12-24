// 新聞看板後端：RSS／Atom 解析、合併、快取、失敗處理、大小限制
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };
const createNews = require('./news');
const { parseFeed, merge } = createNews;
const SRC = { id: 'ithome', name: 'iThome' };
const rss = items => `<?xml version="1.0"?><rss><channel><title>x</title>${items.map(i => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${i.date}</pubDate></item>`).join('')}</channel></rss>`;
const resp = text => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => text });

(async () => {
  await check('parseFeed RSS：CDATA 與實體解碼、120 字截斷、pubDate 轉毫秒', () => {
    const long = '長'.repeat(150), d = 'Tue, 22 Dec 2026 08:00:00 GMT';
    const out = parseFeed(rss([
      { title: '<![CDATA[AI &amp; 晶片]]>', link: 'https://a.test/1', date: d },
      { title: 'It&#8217;s here', link: 'https://a.test/2', date: d },
      { title: long, link: 'https://a.test/3', date: d }]), SRC);
    assert.equal(out[0].title, 'AI & 晶片');
    assert.equal(out[1].title, 'It’s here');
    assert(out[2].title.length <= 120);
    assert.equal(out[0].t, Date.parse(d));
    assert.equal(out[0].source, 'iThome');
  });
  await check('parseFeed Atom：link href 與 updated', () => {
    const out = parseFeed('<feed><entry><title type="html">Hello</title><link rel="alternate" href="https://x.test/a"/><updated>2026-12-22T08:00:00Z</updated></entry></feed>', SRC);
    assert.equal(out[0].link, 'https://x.test/a');
    assert(out[0].t > 0);
  });
  await check('parseFeed：javascript: 連結清成空字串', () => {
    const out = parseFeed(rss([{ title: 'x', link: 'javascript:alert(1)', date: '' }]), SRC);
    assert.equal(out[0].link, '');
  });
  await check('merge：新到舊、去重、最多 8 則', () => {
    const a = Array.from({ length: 6 }, (_, i) => ({ title: 'a' + i, link: 'https://a/' + i, t: i }));
    const b = Array.from({ length: 6 }, (_, i) => ({ title: 'b' + i, link: i < 2 ? 'https://a/' + i : 'https://b/' + i, t: 100 + i }));
    const out = merge([a, b]);
    assert.equal(out.length, 8);
    assert.equal(out[0].t, 105);
    assert.equal(new Set(out.map(x => x.link)).size, out.length);
  });

  const TWO = [{ id: 'a', name: 'A', url: 'https://a.test/rss' }, { id: 'b', name: 'B', url: 'https://b.test/rss' }];
  const okFeed = rss([{ title: 'iThome 新聞', link: 'https://www.ithome.com.tw/n/1', date: 'Tue, 22 Dec 2026 08:00:00 GMT' }]);
  await check('list：一個來源失敗仍回傳另一個', async () => {
    const news = createNews({ sources: TWO, fetchImpl: async u => { if (u.includes('b.test')) throw new Error('down'); return resp(okFeed); } });
    const r = await news.list();
    assert(r.items.length > 0);
    assert(r.items.every(x => x.source === 'A'));
  });
  await check('list：約 6 分鐘內不重抓；同時兩次呼叫只抓一次', async () => {
    let t = 1e12, calls = 0;
    const news = createNews({ sources: TWO, now: () => t, fetchImpl: async () => { calls++; return resp(okFeed); } });
    await Promise.all([news.list(), news.list()]);
    assert.equal(calls, 2);
    await news.list(); assert.equal(calls, 2);
    assert.equal(createNews.TTL, 6 * 60e3 - 15e3);
    t += 6 * 60e3; await news.list(); assert.equal(calls, 4);
  });
  await check('list：全部失敗時保留舊資料 2 小時，之後回傳空清單並帶 error', async () => {
    let t = 1e12, fail = false;
    const news = createNews({ now: () => t, fetchImpl: async () => { if (fail) throw new Error('down'); return resp(okFeed); } });
    const first = await news.list(); assert(first.items.length > 0);
    fail = true;
    t += 60 * 60e3; const mid = await news.list(); assert.deepEqual(mid.items, first.items);
    t += 61 * 60e3; const late = await news.list(); assert.deepEqual(late.items, []); assert(late.error);
  });
  await check('list：超過 2 MB 的回應不採用', async () => {
    const big = okFeed + ' '.repeat(2 * 1024 * 1024 + 1);
    const news = createNews({ sources: TWO, fetchImpl: async u => resp(u.includes('a.test') ? big : rss([{ title: 'Verge', link: 'https://v.test/1', date: '' }])) });
    const r = await news.list();
    assert(r.items.length && r.items.every(x => x.source !== 'A'));
  });
  await check('list：請求帶通用 User-Agent 與 10 秒逾時', async () => {
    const seen = [];
    const news = createNews({ fetchImpl: async (u, init) => { seen.push(init); return resp(okFeed); } });
    await news.list();
    assert(seen.length && seen.every(i => i.headers['User-Agent'] === 'AI-Monitor-Center RSS reader' && i.signal));
  });
  await check('來源：Yahoo 奇摩、ETtoday 即時、自由時報即時（全類別熱門）', () => {
    assert.deepEqual(createNews.SOURCES.map(x => x.id), ['yahoo', 'ettoday', 'ltn']);
    assert(createNews.SOURCES.every(x => /^https:\/\//.test(x.url)));
  });
  await check('merge：每個來源先各取一份，最新的來源不會洗掉其他來源', () => {
    const mk = (src, base, n) => Array.from({ length: n }, (_, i) => ({ title: src + i, link: 'https://' + src + '/' + i, source: src, t: base - i }));
    const out = merge([mk('E', 1000, 20), mk('Y', 500, 20), mk('L', 100, 20)]);
    assert.equal(out.length, 8);
    for (const src of ['E', 'Y', 'L']) assert(out.filter(x => x.source === src).length >= 2, src + ' 太少');
    assert.deepEqual(out.map(x => x.t), out.map(x => x.t).slice().sort((a, b) => b - a), '仍依時間新到舊');
  });
  await check('main.js 接上 /api/news', () => {
    const m = read('main.js');
    assert(m.includes("'/api/news'") && m.includes("require('./news')"));
  });
  console.log(`\n新聞看板後端：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exit(1); });
