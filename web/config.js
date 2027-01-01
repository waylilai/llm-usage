// =============================================================
//  共用設定 — 桌面小工具和網頁版都會讀這個檔案，改這裡最方便
// =============================================================
window.WIDGET_CONFIG = {
  // 剩餘百分比低於多少開始提醒（變黃 / 變紅）
  warnAt: 20,
  dangerAt: 5,

  // 顏色：充足 / 注意 / 危險
  colors: { ok: '#7ee1c5', warn: '#f5be71', danger: '#ff898a' },

  // 網頁版多久向桌面程式要一次新資料（秒）
  webPollSeconds: 30,

  // 網頁版預設風格：'overview' 額度總覽 / 'miner' 礦工挖礦 / 'canal' 運河船閘 / 'rocket' 火箭升空
  defaultTheme: 'overview',

  // 桌面小工具上那位超級英雄的名字
  heroName: 'VOLT',

  // 3D 監控島上的居民與主機
  island: {
    // 什麼算「異常」：預設只算紅燈；改成 ['red', 'yellow'] 就連黃燈也算
    // 異常 1 支 → 主機震動冒煙；2 支以上 → 著火
    abnormalLevels: ['red'],
    // 指定某座島的居民名字（沒寫的會自動取名；在 3D 島上點人物也能直接改名）
    crewNames: {
      // 'OneCMS': { PM: '阿珮', SA: '小森', RD: '阿杰' }
    },
    // 指定某座島的居民外型：'boy' 男生 / 'girl' 女生
    // 沒寫的會依名稱自動分配（男女各半）；在 3D 島上點人物也能直接切換
    crewGender: {
      // 'OneCMS': { PM: 'girl', SA: 'boy', RD: 'boy' }
    },
    // 想換台詞可以加 lines，格式見 web/island/crew.js 開頭的 LINES

    // AI 員工（Claude Code／Codex 正在工作的對話）要去哪座島：
    // 依序比對專案資料夾名稱，第一個符合的算數；都不符合時，資料夾名稱裡有島名（或島名裡有資料夾名稱）就去那座島，
    // 再不然就留在中央的 AI監控中心。
    agentRules: [
      // { match: 'cms', sys: 'OneCMS' },
      // { match: 'rag', sys: 'BrainHub' }
    ],
    // 「代表上場」：AI 在做哪一類事，就由島上哪個職務的居民回到工作位置演出（依序找，第一個有空的人上場）
    jobRoles: {
      code: ['RD'], test: ['RD', 'SA'], data: ['SA'], admin: ['PM'], slides: ['PM', 'MKT'],
      layout: ['UI', 'UX'], art: ['UI', 'UX'], teach: ['PM', 'MKT'], voice: ['MKT', 'UX'], game: ['RD', 'UX']
    }
  },

  // 示範模式（直接開 HTML）裡的 AI 員工
  demoAgents() {
    const now = Date.now(), M = 60e3;
    return [
      { id: 'claude:demo-1', source: 'claude', project: 'onecms-admin', state: 'working', kind: 'edit', tool: 'Edit', job: 'code', since: now - 18 * M, last: now, stuck: { why: [{ code: 'same-fail', text: '同一個動作 15 分鐘內失敗 3 次' }] }, tools: 42, sub: 0, tokens: [120000, 18000, 2400000, 90000, 61] },
      { id: 'claude:demo-2', source: 'claude', project: 'brainhub-rag', state: 'waiting', wait:'answer', kind: '', tool: 'AskUserQuestion',
        decision:{id:'demo-choice',kind:'ask',risk:{level:'ask',why:''},questions:[{question:'要先檢查哪個項目？',options:[{label:'執行測試',description:'檢查現有功能'},{label:'檢查畫面',description:'比較桌面與手機版'}]}]}, job: 'test', since: now - 7 * M, last: now, tools: 9, sub: 0 },
      { id: 'codex:demo-3', source: 'codex', project: 'quarterly-report', state: 'working', kind: '', tool: '', job: '', since: now - 3 * M, last: now, tools: 0, sub: 0, via: 'log' }
    ];
  },

  // 直接雙擊開啟 HTML（沒有連上桌面程式）時顯示的示範資料
  // used = 已用百分比，resetAt = 重置時間（毫秒時間戳）
  demoData() {
    const now = Date.now(), M = 60e3, H = 3600e3, D = 86400e3;
    return [
      {
        id: 'claude', name: 'Claude', ok: true, windows: [
          { label: '5 小時額度', used: 82, resetAt: now + 1 * H + 23 * M },
          { label: '每週額度', used: 46, resetAt: now + 3 * D + 5 * H }
        ]
      },
      {
        id: 'claude-work', name: 'Claude 企業版', ok: true, windows: [
          { label: '5 小時額度', used: 37, resetAt: now + 2 * H + 41 * M },
          { label: '每週額度', used: 64, resetAt: now + 1 * D + 6 * H }
        ]
      },
      {
        id: 'codex', name: 'Codex', ok: true, windows: [
          { label: '5 小時額度', used: 12, resetAt: now + 4 * H + 10 * M },
          { label: '每週額度', used: 28, resetAt: now + 5 * D + 2 * H }
        ]
      },
      {
        id: 'grok', name: 'Grok', ok: true, windows: [
          { label: 'grok-4（每 2 小時）', used: 94, resetAt: now + 38 * M }
        ]
      }
    ];
  },

  // API 監控的示範資料（直接開檔案時顯示；system = 系統別）
  demoMonitors() {
    const now = Date.now();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // 固定亂數，畫面每次都一樣
    const mk = (system, name, host, failAt = [], base = 220, method = 'GET', redAbove = 5) => {
      const recent = Array.from({ length: 30 }, (_, i) => {
        const bad = failAt.includes(i);
        return { ok: !bad, ms: bad ? 10000 : Math.round(base * (.7 + rnd() * .6)), t: now - (30 - i) * 60e3, err: bad ? '逾時' : '' };
      });
      const fails = failAt.length, ok = recent.filter(r => r.ok);
      const latency = ok.map(r => r.ms).sort((a,b) => a-b);
      const level = fails > redAbove ? 'red' : fails >= 1 ? 'yellow' : 'green';
      return {
        id: system + ':' + name, system, name, host, method, level, enabled: true, fails, checks: 60,
        yellowFrom: 1, redAbove, intervalSec: 60,
        uptime: Math.round((60 - fails) / 60 * 1000) / 10,
        avgMs: ok.length ? Math.round(ok.reduce((s, r) => s + r.ms, 0) / ok.length) : null,
        p95Ms: latency[Math.ceil(latency.length * .95) - 1] ?? null,
        last: recent[recent.length - 1], recent
      };
    };
    return [
      mk('ROG', '會員登入', 'rog.example.com/api/auth'),
      mk('ROG', '商品目錄', 'rog.example.com/api/catalog', [], 180),
      mk('ROG', '活動報名', 'rog.example.com/api/events', [14], 260, 'POST'),
      mk('ROG', '庫存查詢', 'rog.example.com/api/stock', [], 150),
      mk('ProArt', '作品上傳', 'proart.example.com/api/upload', [], 420, 'POST'),
      mk('ProArt', '色彩校正服務', 'proart.example.com/api/color', [], 300),
      mk('ProArt', '授權驗證', 'proart.example.com/api/license', [], 120),
      mk('ENW', '新聞稿 API', 'enw.example.com/v2/press', [9, 21], 340),
      mk('ENW', '訂閱電子報', 'enw.example.com/v2/subscribe', [], 200, 'POST'),
      mk('ENW', '搜尋', 'enw.example.com/v2/search', [], 380),
      mk('OneCMS', '內容發布', 'cms.example.com/api/publish', [5, 9, 13, 17, 20, 24, 27], 520, 'POST'),
      mk('OneCMS', '媒體庫', 'cms.example.com/api/media', [4, 8, 11, 15, 19, 23, 26], 610),
      mk('OneCMS', '頁面快取', 'cms.example.com/api/cache', [], 90),
      mk('OneCMS', '多語系翻譯', 'cms.example.com/api/i18n', [], 450),
      mk('OneCMS', '權限管理', 'cms.example.com/api/acl', [], 140),
      mk('BrainHub', '知識庫檢索', 'brainhub.example.com/rag/query', [], 780, 'POST'),
      mk('BrainHub', '文件向量化', 'brainhub.example.com/rag/embed', [18], 900, 'POST'),
      mk('BrainHub', '健康檢查', 'brainhub.example.com/health', [], 60),
      mk('AI Agent', 'Agent 閘道', 'agent.example.com/v1/ping', [], 240),
      mk('AI Agent', '工具呼叫', 'agent.example.com/v1/tools', [3, 8, 12, 19, 23, 28], 680, 'POST'),
      mk('AI Agent', 'Claude API', 'api.anthropic.com', [], 330),
      mk('AI Agent', 'OpenAI API', 'api.openai.com/v1/models', [], 260)
    ];
  }
};
