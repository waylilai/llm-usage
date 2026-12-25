// =============================================================
//  自我健康與省電觀測（#37）：
//  統計主程式與渲染行程記憶體／CPU、SSE 連線、隱藏背景頁、快取大小與抓取耗時，
//  並管理省電模式與記憶體釋放紀錄。不依賴 Electron，可單獨測試。
// =============================================================
const fs = require('fs');
const path = require('path');

const DATA_FILES = [
  'usage-history.json',
  'events.json',
  'token-usage-cache.json',
  'decisions.json',
  'monitors-history.json',
  'agent-events.jsonl',
  'settings.json',
  'accounts.json'
];

function staticCacheStats(cache) {
  if (!cache || typeof cache.values !== 'function') return { files: 0, kb: 0 };
  let files = 0, bytes = 0;
  for (const entry of cache.values()) {
    files++;
    if (!entry) continue;
    bytes += (entry.buf?.length || 0) + (entry.br?.length || 0) + (entry.gz?.length || 0);
  }
  return { files, kb: Math.round(bytes / 1024) };
}

function dataCacheStats(dir) {
  if (!dir || typeof dir !== 'string') return { files: 0, kb: 0 };
  let files = 0, bytes = 0;
  for (const name of DATA_FILES) {
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile()) { files++; bytes += st.size; }
    } catch { /* 檔案尚不存在 */ }
  }
  return { files, kb: Math.round(bytes / 1024) };
}

module.exports = function createSelfHealth({ now = Date.now, startedAt = now() } = {}) {
  let ecoMode = false;
  let lastRefreshMs = 0, lastRefreshAt = 0;
  const recentRefresh = [];
  let lastCleanupAt = 0, lastCleanup = null;

  function noteRefresh(ms) {
    const v = Math.max(0, Math.round(Number(ms) || 0));
    lastRefreshMs = v;
    lastRefreshAt = now();
    recentRefresh.push(v);
    if (recentRefresh.length > 10) recentRefresh.shift();
  }

  function noteCleanup({ freedWorkers = 0, clearedCacheFiles = 0 } = {}) {
    lastCleanupAt = now();
    lastCleanup = {
      freedWorkers: Math.max(0, Number(freedWorkers) || 0),
      clearedCacheFiles: Math.max(0, Number(clearedCacheFiles) || 0)
    };
    return lastCleanup;
  }

  function setEco(on) {
    ecoMode = !!on;
    return ecoMode;
  }

  function snapshot({
    appMetrics = null,
    processMemory = null,
    sseClients = 0,
    fullSseClients = 0,
    workers = 0,
    loginWindows = 0,
    staticCache = null,
    dataDir = ''
  } = {}) {
    let processes = [];
    if (Array.isArray(appMetrics) && appMetrics.length) {
      processes = appMetrics.map(p => ({
        type: String(p.type || 'Process'),
        name: String(p.name || p.type || ''),
        cpu: Math.round((Number(p.cpu?.percentCPUUsage) || 0) * 10) / 10,
        mb: Math.round((Number(p.memory?.workingSetSize) || 0) / 1024)
      })).sort((a, b) => b.mb - a.mb);
    } else if (processMemory && typeof processMemory === 'object') {
      processes = [{
        type: 'Browser',
        name: 'Main',
        cpu: 0,
        mb: Math.round((Number(processMemory.rss) || 0) / (1024 * 1024))
      }];
    }

    const totalMB = processes.reduce((s, p) => s + p.mb, 0);
    const cpuPct = Math.round(processes.reduce((s, p) => s + p.cpu, 0) * 10) / 10;
    const sc = staticCacheStats(staticCache);
    const dc = dataCacheStats(dataDir);
    const avgRefreshMs = recentRefresh.length
      ? Math.round(recentRefresh.reduce((a, b) => a + b, 0) / recentRefresh.length)
      : 0;

    const health = (totalMB >= 900 || workers >= 4) ? 'high'
      : (totalMB >= 550 || workers >= 2 || cpuPct >= 25) ? 'warn'
      : 'ok';

    const hints = [];
    if (totalMB >= 900) hints.push('記憶體使用偏高，建議點擊「釋放記憶體與快取」或啟用省電模式');
    else if (totalMB >= 550) hints.push('記憶體略高，可清理閒置背景頁以降低常駐負擔');
    if (workers > 0) hints.push(`目前有 ${workers} 個隱藏抓取視窗常駐中，釋放記憶體可立即關閉`);
    if (ecoMode) hints.push('省電模式已啟用：用量自動更新與隱藏頁抓取已降頻');
    if (!hints.length) hints.push('常駐資源狀態良好，適合 24 小時穩定運行');

    return {
      uptimeSec: Math.max(0, Math.floor((now() - startedAt) / 1000)),
      ecoMode,
      health,
      totalMB,
      cpuPct,
      processes: processes.slice(0, 12),
      workers: Math.max(0, Number(workers) || 0),
      loginWindows: Math.max(0, Number(loginWindows) || 0),
      sseClients: Math.max(0, Number(sseClients) || 0),
      fullSseClients: Math.max(0, Number(fullSseClients) || 0),
      staticCache: sc,
      dataCache: dc,
      lastRefreshMs,
      avgRefreshMs,
      lastRefreshAt,
      lastCleanupAt,
      lastCleanup,
      hints
    };
  }

  return {
    noteRefresh,
    noteCleanup,
    setEco,
    isEco: () => ecoMode,
    snapshot
  };
};
module.exports.staticCacheStats = staticCacheStats;
module.exports.dataCacheStats = dataCacheStats;
