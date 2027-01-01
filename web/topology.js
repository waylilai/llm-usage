// =============================================================
//  系統關聯拓撲：依賴關係設定、分層座標與故障影響推算
//  關聯方向：from 依賴 to。to 異常時，from 會受影響。
//  兩種檢視各自保存關聯：system 以系統別為節點，api 以主機（網域）為節點並列出其下 API。
//  同時支援瀏覽器（window.Topology）與 Node 測試（module.exports）。
// =============================================================
(function (root) {
  const STORAGE_KEY = 'llm-wall-topology-v1';
  const KINDS = { strong: '強依賴', weak: '弱依賴' };
  const MAX_LINKS = 200, MAX_NAME = 120, MAX_IMPORT = 12 * 1024 * 1024;
  const TOO_LARGE = '設定檔超過 12 MiB，請分檔匯入';
  const fits = text => text.length <= MAX_IMPORT && new TextEncoder().encode(text).length <= MAX_IMPORT;
  const FIELD = { system: 'links', api: 'hostLinks' };
  const NOUN = { system: '系統', api: '主機' };
  const DEFAULTS = Object.freeze({ view: 'system', focus: '', onlyIssues: false, showIsolated: true, links: Object.freeze([]), hostLinks: Object.freeze([]) });
  const DEMO = Object.freeze({
    view: 'system', showIsolated: true,
    links: Object.freeze([
      { from: 'ROG', to: 'OneCMS', kind: 'strong' },
      { from: 'ENW', to: 'OneCMS', kind: 'strong' },
      { from: 'ROG', to: 'BrainHub', kind: 'weak' },
      { from: 'BrainHub', to: 'AI Agent', kind: 'strong' }
    ]),
    hostLinks: Object.freeze([
      { from: 'rog.example.com', to: 'cms.example.com', kind: 'strong' },
      { from: 'enw.example.com', to: 'cms.example.com', kind: 'strong' },
      { from: 'brainhub.example.com', to: 'agent.example.com', kind: 'strong' },
      { from: 'agent.example.com', to: 'api.anthropic.com', kind: 'strong' },
      { from: 'agent.example.com', to: 'api.openai.com', kind: 'weak' }
    ])
  });

  const cleanName = v => typeof v === 'string' ? v.trim() : '';
  const keyOf = (from, to) => JSON.stringify([from, to]);

  // 監控摘要的 host 是「主機[:連接埠]/路徑」。同網域不同路徑或連接埠都算同一台主機。
  function hostOf(value) {
    const authority = String(value || '').trim().replace(/^[a-z][a-z\d+.-]*:\/\//i, '').split(/[/?#]/)[0];
    return authority.replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase() || '未知主機';
  }
  // items 已依嚴重程度排序，每台主機的第一筆就是最嚴重的狀態。
  function groupHosts(items) {
    const hosts = new Map();
    for (const item of items) {
      const name = hostOf(item.m.host);
      if (!hosts.has(name)) hosts.set(name, { name, level: item.level, rows: [] });
      hosts.get(name).rows.push(item);
    }
    return [...hosts.values()];
  }

  function cleanLinks(list) {
    const seen = new Set(), links = [];
    for (const l of Array.isArray(list) ? list : []) {
      if (links.length >= MAX_LINKS) break;
      const from = cleanName(l?.from), to = cleanName(l?.to);
      if (!from || !to || from === to || from.length > MAX_NAME || to.length > MAX_NAME) continue;
      const key = keyOf(from, to);
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ from, to, kind: l.kind === 'weak' ? 'weak' : 'strong' });
    }
    return links;
  }
  function normalize(input) {
    const src = input && typeof input === 'object' ? input : {};
    const focus = cleanName(src.focus);
    // focus：單獨查閱的系統或主機名稱，空字串為全圖
    return {
      view: src.view === 'api' ? 'api' : 'system', focus: focus.length > MAX_NAME ? '' : focus, onlyIssues: src.onlyIssues === true, showIsolated: src.showIsolated !== false,
      links: cleanLinks(src.links), hostLinks: cleanLinks(src.hostLinks)
    };
  }

  // 所有畫面共用的部分；分類方式、查閱範圍與篩選各畫面自己決定
  function shared(config) {
    const { links, hostLinks, showIsolated } = normalize(config);
    return { links, hostLinks, showIsolated };
  }
  // 兩份都改過、無法判斷新舊時取聯集，不丟掉任何一邊的關聯；強度不同時以 a 為準
  function union(a, b) {
    const x = normalize(a), y = normalize(b);
    return { links: cleanLinks([...x.links, ...y.links]), hostLinks: cleanLinks([...x.hostLinks, ...y.hostLinks]), showIsolated: x.showIsolated };
  }

  // 從歷史找出常常同時異常的項目。rows：[{ name, seen: 有檢查的小時, failed: 有失敗的小時 }]
  // 同時異常不代表有依賴，也看不出方向，只能當作建議。
  function suggest(rows, links = []) {
    const nodes = new Map();
    for (const r of rows) {
      if (!nodes.has(r.name)) nodes.set(r.name, { seen: new Set(), failed: new Set() });
      const n = nodes.get(r.name);
      for (const h of r.seen) n.seen.add(h);
      for (const h of r.failed) n.failed.add(h);
    }
    // 一直都壞的項目會和誰都對得上，先排除
    for (const [name, n] of nodes) if (n.failed.size / n.seen.size > 0.5) nodes.delete(name);
    // 多數項目同一小時都失敗，通常是這台電腦斷網，不列入
    const seenAt = new Map(), failedAt = new Map();
    for (const n of nodes.values()) {
      for (const h of n.seen) seenAt.set(h, (seenAt.get(h) || 0) + 1);
      for (const h of n.failed) failedAt.set(h, (failedAt.get(h) || 0) + 1);
    }
    const outage = h => seenAt.get(h) >= 4 && failedAt.get(h) / seenAt.get(h) >= 0.6;
    const list = [...nodes].map(([name, n]) => ({ name, failed: new Set([...n.failed].filter(h => !outage(h))) }))
      .filter(n => n.failed.size >= 3);
    const known = new Set(links.flatMap(l => [keyOf(l.from, l.to), keyOf(l.to, l.from)]));
    const out = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (known.has(keyOf(a.name, b.name))) continue;
        let together = 0;
        for (const h of a.failed) if (b.failed.has(h)) together++;
        const ratio = together / (a.failed.size + b.failed.size - together);
        if (together >= 3 && ratio >= 0.5) out.push({ a: a.name, b: b.name, together, ratio: Math.round(ratio * 100) });
      }
    }
    return out.sort((x, y) => y.ratio - x.ratio || y.together - x.together).slice(0, 8);
  }

  function addLink(config, link, scope = 'system') {
    const cur = normalize(config), field = FIELD[scope], links = cur[field], noun = NOUN[scope];
    const from = cleanName(link?.from), to = cleanName(link?.to);
    const fail = error => ({ ok: false, error, config: cur });
    if (!from || !to) return fail(`請選擇兩個${noun}`);
    if (from === to) return fail(`${noun}不能依賴自己`);
    if (from.length > MAX_NAME || to.length > MAX_NAME) return fail(`${noun}名稱不可超過 ${MAX_NAME} 字`);
    if (links.some(l => l.from === from && l.to === to)) return fail('這條關聯已存在，可在下方清單調整');
    if (links.length >= MAX_LINKS) return fail(`最多可設定 ${MAX_LINKS} 條關聯`);
    return { ok: true, config: normalize({ ...cur, [field]: [...links, { from, to, kind: link.kind }] }) };
  }
  function removeLink(config, from, to, scope = 'system') {
    const cur = normalize(config), field = FIELD[scope];
    return { ...cur, [field]: cur[field].filter(l => l.from !== from || l.to !== to) };
  }
  function setKind(config, from, to, kind, scope = 'system') {
    const cur = normalize(config), field = FIELD[scope];
    return normalize({ ...cur, [field]: cur[field].map(l => l.from === from && l.to === to ? { ...l, kind } : l) });
  }

  function exportJSON(config) {
    const { focus, onlyIssues, ...rest } = normalize(config);
    return JSON.stringify({ version: 2, ...rest }, null, 2);
  }
  // 設定檔：拓撲與 API 可以各自匯出，也可以放在同一個檔案
  const FILE_FORMAT = 'ai-monitor-config';
  function buildFile({ topology, monitors }, now = new Date(), indent = 2) {
    return JSON.stringify({
      format: FILE_FORMAT, version: 1, exportedAt: now.toISOString(),
      ...(topology ? { topology: shared(topology) } : {}), ...(monitors ? { monitors } : {})
    }, null, indent);
  }
  // 優先保留易讀格式。超限時先移除縮排，再按 API 分檔，拓撲只在第一份。
  function buildFiles(input, now = new Date()) {
    const text = buildFile(input, now);
    if (fits(text)) return [text];
    const files = [];
    function split(topology, monitors) {
      const part = buildFile({ topology, monitors }, now, 0);
      if (fits(part)) { files.push(part); return; }
      if (monitors.length <= 1 && !topology) throw new Error('單支 API 的設定超過 12 MiB，無法匯出');
      const mid = Math.floor(monitors.length / 2);
      split(topology, monitors.slice(0, mid));
      split(null, monitors.slice(mid));
    }
    split(input.topology, input.monitors);
    return files;
  }
  // 也接受只有拓撲的舊版 JSON、單一系統的監控包，以及桌面設定視窗匯出的備份
  function readFile(text) {
    text = String(text || '');
    if (!fits(text)) return { ok: false, error: TOO_LARGE };
    const raw = text.replace(/^\uFEFF/, '');
    let data;
    try { data = JSON.parse(raw); }
    catch { return { ok: false, error: 'JSON 格式不正確，請檢查括號與引號' }; }
    const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
    const topology = isObj(data) ? isObj(data.topology) ? data.topology : data : {};
    const count = Object.values(FIELD).reduce((n, f) => n + (Array.isArray(topology[f]) ? topology[f].length : 0), 0);
    return { ok: true, topology, hasTopology: Object.values(FIELD).some(f => Array.isArray(topology[f])), links: count, monitors: isObj(data) && Array.isArray(data.monitors) ? data.monitors : [] };
  }
  // 檔案沒帶到的檢視保留目前的關聯，匯入舊版設定不會清掉主機關聯。
  function importJSON(text, current) {
    const file = readFile(text);
    if (!file.ok) return file;
    const parsed = file.topology;
    const fields = Object.values(FIELD).filter(f => Array.isArray(parsed?.[f]));
    if (!fields.length) return { ok: false, error: '這不是拓撲設定：缺少 links 或 hostLinks 清單' };
    const config = normalize({ ...normalize(current), ...parsed, focus: '', onlyIssues: false });
    const count = src => fields.reduce((n, f) => n + src[f].length, 0);
    const total = count(parsed), imported = count(config);
    if (total && !imported) return { ok: false, error: '清單內沒有可用的關聯，未變更設定' };
    return { ok: true, config, imported, skipped: total - imported };
  }

  // 強依賴逐層傳遞；弱依賴只影響直接相連的一層，不再往外擴散。
  function blast(links, name) {
    const callers = new Map();
    for (const l of links) {
      if (!callers.has(l.to)) callers.set(l.to, []);
      callers.get(l.to).push(l);
    }
    const strong = new Set([name]), weak = new Set();
    for (const cur of strong) {
      for (const l of callers.get(cur) || []) (l.kind === 'strong' ? strong : weak).add(l.from);
    }
    strong.delete(name);
    weak.delete(name);
    for (const n of strong) weak.delete(n);
    return { strong: [...strong], weak: [...weak] };
  }

  // 單獨查閱：保留它依賴的所有上游，以及依賴它的所有下游；不帶入只是共用同一上游的其他節點。
  function related(links, name) {
    const kept = new Set();
    for (const [here, next] of [['from', 'to'], ['to', 'from']]) {
      const by = new Map();
      for (const l of links) {
        if (!by.has(l[here])) by.set(l[here], []);
        by.get(l[here]).push(l);
      }
      const seen = new Set([name]);
      for (const cur of seen) for (const l of by.get(cur) || []) { kept.add(l); seen.add(l[next]); }
    }
    return links.filter(l => kept.has(l));
  }

  // 層級只看設定，不看健康狀態，狀態變動時節點不會跳位。有循環時忽略回頭的那條線。
  function ranks(links) {
    const out = new Map();
    for (const l of links) {
      if (!out.has(l.from)) out.set(l.from, []);
      if (!out.has(l.to)) out.set(l.to, []);
      out.get(l.from).push(l.to);
    }
    const mark = new Map(), order = [], back = new Set();
    const visit = n => {
      mark.set(n, 1);
      for (const t of out.get(n)) {
        if (mark.get(t) === 1) back.add(keyOf(n, t));
        else if (!mark.has(t)) visit(t);
      }
      mark.set(n, 2);
      order.push(n);
    };
    for (const n of out.keys()) if (!mark.has(n)) visit(n);
    const rank = new Map([...out.keys()].map(n => [n, 0]));
    for (const n of order.reverse()) {
      for (const t of out.get(n)) {
        if (!back.has(keyOf(n, t))) rank.set(t, Math.max(rank.get(t), rank.get(n) + 1));
      }
    }
    return rank;
  }

  // 每支 API 佔一格固定大小，區塊寬高由格數決定：API 越多區塊越大，單支只佔一小格。
  const CELL_W = 62, CELL_H = 10.5, HEAD_H = 23, MAX_CELLS = 24;
  const PAD = 8, GAP = 10, COL_GAP = 40, MIN_W = 360, MIN_H = 176;
  // label：名稱長度（半形字數），長主機名稱會把區塊加寬到上限
  function blockSize(count, label = 0) {
    const cells = Math.min(count, MAX_CELLS);
    const cols = cells <= 6 ? 1 : cells <= 16 ? 2 : 3;
    const rows = Math.ceil(cells / cols);
    return { cols, w: Math.max(cols * CELL_W + 10, Math.min(132, Math.ceil(label * 4.7 + 12))), h: HEAD_H + (rows ? rows * CELL_H + 3 : 2) };
  }
  // aspect：畫面的寬高比，畫面較寬時把圖往橫向展開，字才不會縮得太小
  function layout(links, solo, counts, aspect = 0) {
    const sizes = new Map();
    const size = n => {
      if (!sizes.has(n)) sizes.set(n, blockSize(counts.get(n) || 0, aspect ? [...n].reduce((s, c) => s + (c.charCodeAt(0) > 0xff ? 2 : 1), 0) : 0));
      return sizes.get(n);
    };
    const h = n => size(n).h;
    const rank = ranks(links), layers = [];
    for (const [n, r] of rank) (layers[r] ||= []).push(n);
    // 依相鄰層的平均位置排序，減少連線交叉
    const near = new Map([...rank.keys()].map(n => [n, []]));
    for (const l of links) { near.get(l.from).push(l.to); near.get(l.to).push(l.from); }
    for (let pass = 0; pass < 4; pass++) {
      const pos = new Map();
      for (const layer of layers) layer.forEach((n, i) => pos.set(n, (i + 0.5) / layer.length));
      for (const layer of layers) {
        const score = new Map(layer.map(n => [n, near.get(n).reduce((s, x) => s + pos.get(x), 0) / near.get(n).length]));
        layer.sort((a, b) => score.get(a) - score.get(b));
      }
    }
    const isolated = solo.filter(n => !rank.has(n)).sort((a, b) => a.localeCompare(b, 'zh-TW'));
    const colW = layers.map(layer => Math.max(...layer.map(n => size(n).w)));
    const used = colW.reduce((a, b) => a + b, 0);
    const stack = layer => layer.reduce((s, n) => s + h(n), 0);
    const tallest = Math.max(0, ...layers.map(l => stack(l) + GAP * l.length));
    let width = Math.max(MIN_W, used + layers.length * COL_GAP), isoRows, rowH, isoH, height;
    for (;;) {
      ({ isoRows, rowH, isoH } = place(width));
      height = Math.max(MIN_H, tallest + PAD * 2 + isoH);
      if (width / height >= aspect || width > 4000) break;
      width = Math.max(width + 20, Math.min(height * aspect, width * 1.12));
    }
    function place(width) {
    const isoRows = [];
    let room = 0;
    for (const n of isolated) {
      const need = size(n).w + PAD;
      if (need > room) { isoRows.push([]); room = width - PAD; }
      isoRows[isoRows.length - 1].push(n);
      room -= need;
    }
    const rowH = isoRows.map(row => Math.max(...row.map(h)));
    const isoH = isoRows.length ? 14 + rowH.reduce((s, x) => s + x + 6, 0) : 0;
    return { isoRows, rowH, isoH };
    }
    const at = new Map(), linkedH = height - isoH;
    const colGap = (width - used) / (layers.length || 1);
    let left = colGap / 2;
    layers.forEach((layer, c) => {
      const gap = (linkedH - stack(layer)) / layer.length;
      let y = gap / 2;
      for (const n of layer) {
        at.set(n, { ...size(n), x: left + colW[c] / 2, y: y + h(n) / 2 });
        y += h(n) + gap;
      }
      left += colW[c] + colGap;
    });
    let top = linkedH + 14;
    isoRows.forEach((row, r) => {
      const gap = (width - row.reduce((sum, n) => sum + size(n).w, 0)) / row.length;
      let x = gap / 2;
      for (const n of row) {
        at.set(n, { ...size(n), x: x + size(n).w / 2, y: top + h(n) / 2 });
        x += size(n).w + gap;
      }
      top += rowH[r] + 6;
    });
    return { width, height, at, isolated, isolatedTop: linkedH };
  }

  // systems：[{ name, level, rows }]，依 API 檢視時傳入 groupHosts 的結果。只有「異常」視為故障來源；注意、待確認、恢復中不推算影響。
  function analyze(config, systems, scope = 'system', aspect = 0) {
    const cfg = normalize(config);
    if (!cfg.onlyIssues) return build(cfg, systems, scope, null, aspect);
    const full = build({ ...cfg, showIsolated: true }, systems, scope);
    return build(cfg, systems, scope, new Set(full.nodes.filter(n => ['red', 'impacted', 'degraded'].includes(n.state)).map(n => n.name)), aspect);
  }
  // only：只保留這些節點（只看異常與受影響）
  function build(cfg, systems, scope, only = null, aspect = 0) {
    const all = cfg[FIELD[scope]], focus = cfg.focus;
    // 單獨查閱只縮小顯示範圍，影響仍以全部關聯推算，狀態與全圖一致
    const within = focus ? related(all, focus) : all;
    const links0 = only ? within.filter(l => only.has(l.from) && only.has(l.to)) : within;
    const level = new Map(systems.map(s => [s.name, s.level]));
    const linked = new Set(within.flatMap(l => [l.from, l.to]));
    const solo = [...level.keys()].filter(n => only ? only.has(n) && (focus ? n === focus || linked.has(n) : true)
      : focus ? n === focus : cfg.showIsolated);
    const plan = layout(links0, solo, new Map(systems.map(s => [s.name, s.rows?.length || 0])), aspect);
    const reach = new Map([...plan.at.keys()].map(n => [n, blast(all, n)]));
    const hit = new Map();
    const failed = [...level].filter(([, lv]) => lv === 'red').map(([n]) => n);
    for (const src of failed) {
      const b = reach.get(src) || blast(all, src);
      for (const kind of ['strong', 'weak']) {
        for (const n of b[kind]) {
          if (!hit.has(n)) hit.set(n, { strong: [], weak: [] });
          hit.get(n)[kind].push(src);
        }
      }
    }
    const nodes = [...plan.at].map(([name, p]) => {
      const own = level.get(name), h = hit.get(name);
      const state = own === undefined ? 'missing' : own === 'red' ? 'red'
        : h?.strong.length ? 'impacted' : h?.weak.length ? 'degraded' : own;
      return { name, ...p, state, missing: own === undefined, causes: h ? [...h.strong, ...h.weak] : [], strongCauses: h?.strong || [], blast: reach.get(name) };
    });
    const byName = new Map(nodes.map(n => [n.name, n]));
    // 異常會沿著這條線傳過來才標紅：被依賴方自己異常，或已被強依賴牽連
    const links = links0.map(l => {
      const to = byName.get(l.to);
      return { ...l, hot: to.state === 'red' || to.strongCauses.length > 0 };
    });
    return { ...plan, nodes, links, failed: focus || only ? failed.filter(n => byName.has(n)) : failed, affected: nodes.filter(n => ['impacted', 'degraded'].includes(n.state)) };
  }

  const api = {
    MAX_IMPORT, TOO_LARGE, fits, buildFiles,
    STORAGE_KEY, KINDS, FIELD, NOUN, MAX_LINKS, MAX_CELLS, CELL_W, CELL_H, HEAD_H, DEFAULTS, DEMO, hostOf, groupHosts, blockSize, related, shared, union, suggest, buildFile, readFile,
    normalize, addLink, removeLink, setKind, exportJSON, importJSON, blast, analyze
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Topology = api;
})(typeof window !== 'undefined' ? window : null);
