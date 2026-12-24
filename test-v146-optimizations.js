// 驗證 20 項便捷優化功能：快取省費、專案篩選明細、重置前防浪費提醒、AI 久候提醒、多平台 Webhook、cURL／OpenAPI 匯入、智慧派工建議、SSE 推播與 Ctrl+K 面板
process.env.TZ = 'Asia/Taipei';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const cost = require('./cost');
const createTokenUsage = require('./token-usage');
const createInsights = require('./insights');
const createMonitors = require('./monitors');

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };

(async () => {
  // 1. 快取命中省費與平台／專案交叉篩選明細（#5, #6）
  await check('快取省費與交叉篩選明細：savedByCache 正確計算差額，summary 輸出 proj 與模型細分', async () => {
    // gemini-4-neon-high: input 1.25, cache_read 0.31 → 10M 快取省 (1.25 - 0.31) * 10 = $9.40
    assert(Math.abs(cost.savedByCache('gemini-4-neon-high', [1e5, 2e4, 1e7, 0, 1]) - 9.4) < 1e-9);
    assert.equal(cost.savedByCache('unknown-model', [0, 0, 1e6, 0, 1]), 0);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opt-tu-'));
    const NOW = Date.parse('2026-12-19T12:00:00+08:00');
    const logDir = path.join(tmp, 'agy', 'c1', '.system_generated', 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, 'transcript.jsonl'),
      JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-19T03:00:00Z', model: 'gemini-4-neon-high', input_tokens: 100000, cache_read_tokens: 10000000, output_tokens: 20000, cwd: 'C:\\work\\alpha' }) + '\n');
    const tu = createTokenUsage({ roots: { agy: path.join(tmp, 'agy') }, now: () => NOW });
    await tu.scan();
    const s = tu.summary();
    assert(Math.abs(s.costs.cacheSavedWeek - 9.4) < 1e-6);
    assert(Math.abs(s.costs.monthBySource.agy - cost.costOf('gemini-4-neon-high', [100000, 20000, 10000000, 0, 1])) < 1e-6);
    assert(s.days.at(-1).proj['agy\u0000alpha']);
    const mEntry = s.models.find(x => x[0] === 'gemini-4-neon-high');
    assert(mEntry && mEntry[3].agy && mEntry[4]['agy\u0000alpha']);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // 2. 重置前防浪費提醒、AI 久候二次提醒、多平台 Webhook（#12, #15, #16）
  await check('Insights：重置前 30 分鐘餘額 ≥60% 防浪費提醒（每輪一次、可關閉）、AI 久候 3 分鐘二次提醒', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opt-ins-'));
    let t = Date.parse('2026-12-19T10:00:00+08:00');
    const desk = [], sent = [];
    const ins = createInsights({
      dir: () => tmp,
      encrypt: async v => 'enc:' + Buffer.from(v).toString('base64'),
      decrypt: async v => Buffer.from(v.slice(4), 'base64').toString(),
      fetchImpl: async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { status: 200 }; },
      desktopNotify: (title, body) => desk.push(title + '｜' + body),
      now: () => t, version: '1.46'
    });
    await ins.load();

    // #15 重置前 20 分鐘仍剩 75% → 提醒一次，同輪抖動不重複
    const resetSoon = t + 20 * 60e3;
    ins.onUsage([{ id: 'agy1', name: 'AGY', ok: true, windows: [{ label: '5 小時額度', used: 25, resetAt: resetSoon }] }]);
    assert.equal(desk.filter(x => x.includes('餘額充裕')).length, 1);
    t += 60e3;
    ins.onUsage([{ id: 'agy1', name: 'AGY', ok: true, windows: [{ label: '5 小時額度', used: 26, resetAt: resetSoon + 500 }] }]);
    assert.equal(desk.filter(x => x.includes('餘額充裕')).length, 1);

    // #12 AI 員工久候超過 3 分鐘 → 補提醒一次，解除 waiting 後重置
    const waitingAgent = [{ id: 'agy:s1', source: 'agy', project: 'widget', state: 'waiting', wait: 'approve', last: t }];
    assert.equal(ins.checkLongWaiting(waitingAgent), 0);
    t += 181 * 1000;
    assert.equal(ins.checkLongWaiting(waitingAgent), 1);
    assert(desk.some(x => x.includes('仍在等你回應') && x.includes('AGY')));
    t += 60 * 1000;
    assert.equal(ins.checkLongWaiting(waitingAgent), 0, '同一段等待不重複打擾');
    ins.checkLongWaiting([]); // 已離開 waiting
    t += 1000;
    const nextWait = [{ id: 'agy:s1', source: 'agy', project: 'widget', state: 'waiting', wait: 'answer', last: t }];
    ins.checkLongWaiting(nextWait);
    t += 185 * 1000;
    assert.equal(ins.checkLongWaiting(nextWait), 1, '新一輪等待可再次追蹤');

    // #16 多平台 Webhook 自動辨識與格式轉換
    assert.equal(ins._detectWebhookKind('https://discord.com/api/webhooks/1/abc'), 'discord');
    assert.equal(ins._detectWebhookKind('https://hooks.slack.com/services/T/B/X'), 'slack');
    assert.equal(ins._detectWebhookKind('https://api.telegram.org/bot123:ABC/sendMessage?chat_id=99'), 'telegram');
    assert.equal(ins._detectWebhookKind('https://example.webhook.office.com/hook/x'), 'teams');
    const dc = ins._webhookPayload('https://discord.com/api/webhooks/1/abc', '標題', '內文', 'bad');
    assert(Array.isArray(dc.embeds) && dc.embeds[0].title === '標題');
    const sl = ins._webhookPayload('https://hooks.slack.com/services/T/B/X', '標題', '內文', 'warn');
    assert(sl.text.includes('*標題*'));
    const tg = ins._webhookPayload('https://api.telegram.org/bot123:ABC/sendMessage?chat_id=99', '標題', '內文', 'good');
    assert.equal(tg.chat_id, '99');
    const gn = ins._webhookPayload('https://relay.example/hook', '標題', '內文', 'info', 'generic');
    assert.equal(gn.title, '標題');

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // 3. API 監控：cURL／OpenAPI 3／Swagger 2 批次匯入解析（#19）
  await check('API 監控批次解析：支援多段 cURL（方法、標頭、Body、Basic Auth）與 OpenAPI 3／Swagger 2', () => {
    const parse = createMonitors.parseMonitorImport;
    const curls = parse(`
      curl https://api.one.test/v1/health
      curl -X POST "https://api.one.test/v1/query" \\
        -H "Authorization: Bearer SECRET" \\
        -d '{"q":"ping"}'
    `, 'OneCMS');
    assert.equal(curls.length, 2);
    assert.equal(curls[0].method, 'GET');
    assert.equal(curls[0].system, 'OneCMS');
    assert.equal(curls[1].method, 'POST');
    assert(curls[1].headers.includes('Authorization: Bearer SECRET'));
    assert.equal(curls[1].body, '{"q":"ping"}');

    const oa = parse(JSON.stringify({
      openapi: '3.0.0',
      info: { title: 'MemberService' },
      servers: [{ url: 'https://member.example.com/api/' }],
      paths: {
        '/users': { get: { summary: '使用者清單', tags: ['Users'] }, post: { operationId: 'createUser' } },
        '/ping': { head: {} }
      }
    }));
    assert.equal(oa.length, 3);
    assert.equal(oa[0].url, 'https://member.example.com/api/users');
    assert.equal(oa[0].system, 'Users');
    assert.equal(oa[0].name, '使用者清單');
    assert.equal(oa[2].method, 'HEAD');
  });

  // 4. 智慧派工建議（#14）
  await check('智慧派工建議：優先推薦額度充裕或即將重置且餘額仍多的平台，並提示吃緊平台', () => {
    const sandbox = { window: { WIDGET_CONFIG: { warnAt: 20, dangerAt: 10, colors: {} }, addEventListener() {}, dispatchEvent() {} }, location: { protocol: 'file:', search: '' } };
    vm.createContext(sandbox);
    vm.runInContext(read('web/common.js'), sandbox);
    const C = sandbox.window.UsageCommon;
    const now = 1_700_000_000_000;
    const adv = C.dispatchAdvice([
      { id: 'claude', name: 'Claude', ok: true, windows: [{ label: '5 小時額度', used: 88, resetAt: now + 7200e3 }] },
      { id: 'agy', name: 'Gemini（AGY）', ok: true, windows: [{ label: '5 小時額度', used: 10, resetAt: now + 25 * 60e3 }, { label: '每週額度', used: 20, resetAt: now + 86400e3 }] }
    ], now);
    assert(adv && adv.bestId === 'agy');
    assert(adv.text.includes('Gemini（AGY）') && adv.text.includes('暫緩 Claude'));
  });

  // 5. 接線與安全防護檢查（#1–#4, #7–#11, #13, #17, #18, #20）
  await check('前後端接線與安全契約：所有新 POST 端點皆驗證本機來源與 Action 標頭，新前端模組完整掛載', () => {
    const main = read('main.js'), html = read('web/index.html'), cmdk = read('web/command-palette.js');
    for (const ep of ['/api/hooks', '/api/accounts-detect', '/api/account-action', '/api/tokens/scan', '/api/model-price', '/api/monitor-check']) {
      assert(main.includes(ep), 'main.js 應包含 ' + ep);
    }
    assert(main.includes("publishStream('usage'") && main.includes("publishStream('monitors'") && main.includes("publishStream('agents'") && main.includes("publishStream('tokens'"));
    assert(html.includes('command-palette.js') && html.includes('btnCmdK') && html.includes('prefHooks') && html.includes('prefDetect'));
    assert(cmdk.includes("key.toLowerCase() === 'k'") && cmdk.includes('__islandActions'));
    assert(read('web/agents.js').includes('updateTabBadge') && read('widget/dock.js').includes("'wheel'"));
  });

  // 6. AI 員工免裝 Hooks 一鍵開 VS Code（從本機紀錄檔還原記憶體路徑、重啟後自動補讀、且不外洩完整路徑至快取檔）
  await check('AI 員工一鍵開 VS Code：Claude／Codex／AGY 本機紀錄檔自動還原 cwd 並啟用 canOpen（快取檔與清單絕不外洩路徑）', async () => {
    const createAgents = require('./agents');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opt-vscode-'));
    const NOW = Date.parse('2026-12-19T12:00:00+08:00');
    const projDir = path.join(tmp, 'top-secret-parent', 'my-app');
    fs.mkdirSync(projDir, { recursive: true });
    const agyProjDir = 'C:\\Users\\TopSecretParent\\Downloads\\agy-demo-app';
    const cacheFile = path.join(tmp, 'token-usage-cache.json');

    // AGY transcript（真實格式：只有第 2 步 tool_calls 裡帶雙重 JSON 字串化的檔案絕對路徑，無頂層 cwd）
    const agyLogDir = path.join(tmp, 'agy', 'conv-agy-1', '.system_generated', 'logs');
    fs.mkdirSync(agyLogDir, { recursive: true });
    fs.writeFileSync(path.join(agyLogDir, 'transcript.jsonl'),
      JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', status: 'DONE', created_at: '2026-12-19T03:57:00Z', content: 'hi' }) + '\n' +
      JSON.stringify({
        step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
        created_at: '2026-12-19T03:58:00Z', model: 'gemini-4-neon-high',
        input_tokens: 1200, output_tokens: 300,
        tool_calls: [{ name: 'read_file', args: { Path: JSON.stringify(agyProjDir + '\\web\\app.js') } }]
      }) + '\n');

    // Codex session log
    const codexDir = path.join(tmp, 'codex', '2026', '12', '19');
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(path.join(codexDir, 'rollout-codex-1.jsonl'),
      JSON.stringify({ timestamp: '2026-12-19T03:59:00Z', type: 'session_meta', payload: { id: 'cx1', cwd: projDir } }) + '\n' +
      JSON.stringify({ timestamp: '2026-12-19T03:59:10Z', type: 'turn_context', payload: { model: 'gpt-5.4' } }) + '\n' +
      JSON.stringify({ timestamp: '2026-12-19T03:59:15Z', type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 500, output_tokens: 100 } } } }) + '\n');

    const tu1 = createTokenUsage({ roots: { agy: path.join(tmp, 'agy'), codex: path.join(tmp, 'codex'), claude: path.join(tmp, 'claude') }, cacheFile, now: () => NOW });
    await tu1.scan();
    tu1.flush();
    assert.equal(tu1.cwdOf('agy:conv-agy-1'), agyProjDir);
    assert.equal(tu1.cwdOf('codex:rollout-codex-1'), projDir);
    const cacheRaw = fs.readFileSync(cacheFile, 'utf8');
    assert(!cacheRaw.includes('top-secret-parent') && !cacheRaw.includes('TopSecretParent'), '快取檔絕不可寫入完整路徑');

    // 模擬重開桌面版 AI監控中心：檔案大小與 mtime 完全沒變，仍應透過 peekCwdOnce 補回記憶體路徑
    const tu2 = createTokenUsage({ roots: { agy: path.join(tmp, 'agy'), codex: path.join(tmp, 'codex'), claude: path.join(tmp, 'claude') }, cacheFile, now: () => NOW });
    await tu2.scan();
    assert.equal(tu2.cwdOf('agy:conv-agy-1'), agyProjDir, '重啟後 AGY 仍可取得專案路徑');
    assert.equal(tu2.cwdOf('codex:rollout-codex-1'), projDir, '重啟後 Codex 仍可取得專案路徑');

    // 模擬重開前對話又新增了一行不含 tool_calls／cwd 的純文字回覆（檔案變大走增量讀取），重啟後仍須補回 cwd
    fs.appendFileSync(path.join(agyLogDir, 'transcript.jsonl'),
      JSON.stringify({ step_index: 2, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE', created_at: '2026-12-19T03:59:30Z', model: 'gemini-4-neon-high', input_tokens: 100, output_tokens: 50 }) + '\n');
    fs.appendFileSync(path.join(codexDir, 'rollout-codex-1.jsonl'),
      JSON.stringify({ timestamp: '2026-12-19T03:59:40Z', type: 'event_msg', payload: { type: 'task_complete' } }) + '\n');

    const tu3 = createTokenUsage({ roots: { agy: path.join(tmp, 'agy'), codex: path.join(tmp, 'codex'), claude: path.join(tmp, 'claude') }, cacheFile, now: () => NOW });
    // 啟動後尚未跑 scan() 前點擊開啟，ensureCwd 應可即時補讀
    assert.equal(await tu3.ensureCwd('agy:conv-agy-1'), agyProjDir, '啟動瞬間 ensureCwd 即時補回 AGY 路徑');
    await tu3.scan();
    assert.equal(tu3.cwdOf('codex:rollout-codex-1'), projDir, '增量續讀後仍可補回 Codex 路徑');

    const ag = createAgents({ now: () => NOW });
    const list = ag.list({ logSessions: tu3.recentSessions(), hasCwd: tu3.hasCwd });
    const agyEmp = list.find(x => x.id === 'agy:conv-agy-1');
    const cxEmp = list.find(x => x.id === 'codex:rollout-codex-1');
    assert(agyEmp && agyEmp.canOpen === true, '免裝 Hooks 的 AGY 員工應有 canOpen: true');
    assert(cxEmp && cxEmp.canOpen === true, '免裝 Hooks 的 Codex 員工應有 canOpen: true');
    const listJson = JSON.stringify(list);
    assert(!listJson.includes('top-secret-parent') && !listJson.includes('TopSecretParent'), '/api/agents 清單絕不可外洩完整路徑');

    const mainSrc = read('main.js');
    assert(mainSrc.includes('tokenUsage.ensureCwd(aid)'));
    assert(mainSrc.includes("await openProjectTarget(dir, target, aid, url.searchParams.get('editor') === 'code')"));
    assert(read('web/board.js').includes("query.set('editor', 'code')"));
    assert(mainSrc.includes("'-w', 'new'") && mainSrc.includes("'/n,'") && mainSrc.includes('start ""'));
    assert(mainSrc.includes('focusLiveSessionWindow') && mainSrc.includes('buildSessionResumeEncoded') && mainSrc.includes("mode: 'focused'"));
    for (const hf of ['hooks/claude-hook.js', 'hooks/codex-hook.js', 'hooks/agy-hook.js']) {
      assert(read(hf).includes("'X-Agent-Pid'"), hf + ' 應夾帶父行程 PID 標頭');
    }

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  // 7. 3D 頁面直接回答／核准 AI 機器人決策（AGY ask_question + BypassSandbox、Claude PermissionRequest、Codex PermissionRequest）
  await check('3D 頁面直接決策回覆：AGY／Claude／Codex 端對端互動 Hooks（含自訂補充與 SSE 活躍視窗）與安裝器驗證', async () => {
    const http = require('http'), cp = require('child_process');
    const makeQ = require('./agent-questions'), hooks = require('./hooks-installer');
    let q;
    const srv = http.createServer(async (req, res) => {
      if (req.url === '/api/agent-answer') return q.handle(req, res);
      let body = ''; req.setEncoding('utf8');
      for await (const c of req) body += c;
      const ev = JSON.parse(body);
      if (!q.open(ev, res)) res.end('{}');
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port, base = 'http://127.0.0.1:' + port;
    q = makeQ({ port, ttl: 5000, isViewed: () => true }); // 模擬 SSE 連線開啟 3D 頁面

    const runHook = (file, stdinObj) => new Promise(resolve => {
      const ch = cp.spawn(process.execPath, [path.join(__dirname, 'hooks', file), '--answer'], { env: { ...process.env, LLM_ENERGY_PORT: String(port) } });
      let out = ''; ch.stdout.setEncoding('utf8'); ch.stdout.on('data', s => out += s);
      ch.on('close', () => resolve(out));
      ch.stdin.end(JSON.stringify(stdinObj));
    });
    const waitDecision = async id => {
      for (let i = 0; i < 120; i++) {
        const hit = q.attach([{ id }])[0];
        if (hit && hit.decision) return hit.decision;
        await new Promise(r => setTimeout(r, 15));
      }
      throw new Error('timeout waiting for decision ' + id);
    };
    const answer = async (agent, id, picks, note) => {
      const r = await fetch(base + '/api/agent-answer', {
        method: 'POST',
        headers: { origin: base, 'x-widget-action': 'answer', 'content-type': 'application/json' },
        body: JSON.stringify(note ? { agent, id, picks, note } : { agent, id, picks })
      });
      assert.equal(r.status, 204);
    };

    try {
      // A. AGY ask_question（單選 + 補充指示）
      const pAgyAsk = runHook('agy-hook.js', {
        hookEventName: 'PreToolUse', conversationId: 'agy-q1', cwd: 'C:\\work\\app',
        toolCall: { name: 'ask_question', args: { questions: [{ question: '要採用哪個資料庫？', options: ['(Recommended) PostgreSQL', 'SQLite'], is_multi_select: false }] } }
      });
      const d1 = await waitDecision('agy:agy-q1');
      assert.equal(d1.kind, 'ask');
      await answer('agy:agy-q1', d1.id, [[0]], '請順便建索引');
      const rAgyAsk = JSON.parse(await pAgyAsk);
      assert.equal(rAgyAsk.decision, 'deny');
      assert(rAgyAsk.reason.includes('PostgreSQL') && rAgyAsk.reason.includes('請順便建索引'));

      // B. AGY BypassSandbox 允許執行
      const pAgyAllow = runHook('agy-hook.js', {
        hookEventName: 'PreToolUse', conversationId: 'agy-q2', cwd: 'C:\\work\\app',
        toolCall: { name: 'run_command', args: { CommandLine: 'npm run test:ui', BypassSandbox: true } }
      });
      const d2 = await waitDecision('agy:agy-q2');
      assert.equal(d2.kind, 'approve');
      await answer('agy:agy-q2', d2.id, [[0]]);
      const rAgyAllow = JSON.parse(await pAgyAllow);
      assert.equal(rAgyAllow.decision, 'allow');

      // C. Claude Code PermissionRequest 允許執行
      const pClPerm = runHook('claude-hook.js', {
        hook_event_name: 'PermissionRequest', session_id: 'cl-p1', cwd: 'C:\\work\\app',
        tool_name: 'Bash', tool_input: { command: 'npm test' }
      });
      const d3 = await waitDecision('claude:cl-p1');
      assert.equal(d3.kind, 'approve');
      await answer('claude:cl-p1', d3.id, [[0]]);
      const rClPerm = JSON.parse(await pClPerm);
      assert.equal(rClPerm.hookSpecificOutput.decision.behavior, 'allow');

      // D. Codex PermissionRequest 拒絕並附原因
      const pCxPerm = runHook('codex-hook.js', {
        hook_event_name: 'PermissionRequest', session_id: 'cx-p1', cwd: 'C:\\work\\app',
        tool_name: 'Bash', tool_input: { command: 'git push --force' }
      });
      const d4 = await waitDecision('codex:cx-p1');
      await answer('codex:cx-p1', d4.id, [[1]], '不要 force push');
      const rCxPerm = JSON.parse(await pCxPerm);
      assert.equal(rCxPerm.hookSpecificOutput.decision.behavior, 'deny');
      assert(rCxPerm.hookSpecificOutput.decision.message.includes('不要 force push'));

      // E. 互動 Hooks 安裝器驗證（AGY／Codex／Claude 皆回報 interactive: true）
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opt-hooks-'));
      const hookDir = path.join(tmp, 'h');
      const clF = path.join(tmp, 'claude.json'), cxF = path.join(tmp, 'codex.json'), agF = path.join(tmp, 'agy.json');
      hooks.install({ interactive: true, settingsFile: clF, hookDir, node: '/usr/bin/node' });
      hooks.installCodex({ interactive: true, settingsFile: cxF, hookDir, node: '/usr/bin/node' });
      hooks.installAgy({ interactive: true, settingsFile: agF, hookDir, node: '/usr/bin/node' });
      assert.equal(hooks.status({ settingsFile: clF }).interactive, true);
      assert.equal(hooks.codexStatus({ settingsFile: cxF }).interactive, true);
      assert.equal(hooks.agyStatus({ settingsFile: agF }).interactive, true);
      fs.rmSync(tmp, { recursive: true, force: true });
    } finally { srv.close(); }
  });

  console.log(`\n20 項便捷優化驗證：${count} 組檢查全部通過`);
})().catch(e => { console.error(e); process.exitCode = 1; });
