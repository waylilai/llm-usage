// v1.45：移除總 PM、降低 CPU／記憶體用量、AI 員工「思考中／等你批准／等你回答」分開、居民有固定工作點
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const createAgents = require('./agents');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
let count = 0;
const check = async (name, fn) => { await fn(); count++; console.log('✓', name); };

(async () => {
  // ---------------- AI 員工狀態 ----------------
  await check('AI 員工狀態：收到訊息＝思考中、用工具＝工作中、工具做完回到思考中、這一輪做完＝休息', () => {
    let t = 1000; const ag = createAgents({ now: () => t });
    const st = () => ag.list()[0];
    ag.apply({ source: 'claude', session: 's', event: 'start' });
    ag.apply({ source: 'claude', session: 's', event: 'prompt' }); assert.equal(st().state, 'thinking');
    ag.apply({ source: 'claude', session: 's', event: 'tool', tool: 'Bash' }); assert.equal(st().state, 'working'); assert.equal(st().kind, 'bash');
    ag.apply({ source: 'claude', session: 's', event: 'tool_done' }); assert.equal(st().state, 'thinking', '工具做完，模型在想下一步');
    ag.apply({ source: 'claude', session: 's', event: 'idle' }); assert.equal(st().state, 'idle');
    ag.apply({ source: 'claude', session: 's', event: 'tool_done' }); assert.equal(st().state, 'idle', '休息中收到晚到的 tool_done 不會變回思考中');
  });
  await check('AI 員工狀態：AI 問你問題（AskUserQuestion、ExitPlanMode）＝等你回答；權限請求＝等你批准；各通知一次', () => {
    let t = 1000; const waits = [];
    const ag = createAgents({ now: () => t, onWaiting: w => waits.push(w) });
    const st = () => ag.list()[0];
    ag.apply({ source: 'claude', session: 'q', event: 'prompt' });
    ag.apply({ source: 'claude', session: 'q', event: 'tool', tool: 'AskUserQuestion' });
    assert.equal(st().state, 'waiting'); assert.equal(st().wait, 'answer');
    ag.apply({ source: 'claude', session: 'q', event: 'waiting' });                     // 同時跳出的通知事件不會把「回答」改成「批准」
    assert.equal(st().wait, 'answer'); assert.equal(waits.length, 1); assert.equal(waits[0].wait, 'answer');
    ag.apply({ source: 'claude', session: 'q', event: 'tool_done' }); assert.equal(st().state, 'thinking'); assert.equal(st().wait, '');
    ag.apply({ source: 'claude', session: 'q', event: 'tool', tool: 'Edit' });
    ag.apply({ source: 'claude', session: 'q', event: 'waiting' });                     // PermissionRequest
    assert.equal(st().state, 'waiting'); assert.equal(st().wait, 'approve'); assert.equal(waits.length, 2); assert.equal(waits[1].wait, 'approve');
    ag.apply({ source: 'claude', session: 'q', event: 'tool', tool: 'ExitPlanMode' }); assert.equal(st().wait, 'answer');
  });
  await check('AI 員工外觀：思考中、等你批准、等你回答各有顏色；等你回應時舉手；通知文字分開', () => {
    const crew = read('web/island/crew.js'), css = read('web/island/island.css'), ins = read('insights.js');
    assert(crew.includes("thinking: '💭 思考中'") && crew.includes("answer: '🙋 等你回答'") && crew.includes("waiting: '🖐️ 等你批准'"));
    assert(css.includes('.isl-bot .st.thinking') && css.includes('.isl-bot .st.answer') && css.includes('.isl-bot.waiting.answer'));
    assert(crew.includes('BADGE_ANSWER') && crew.includes('BADGE_APPROVE') && !crew.includes('b.bangMat.map.dispose()'), '驚嘆號貼圖共用，不可在移除機器人時釋放');
    assert(crew.includes('custom.raisesHand') && crew.includes('b.hand.visible'));
    for (const f of ['island', 'office']) assert(read(`web/island/scenes/${f}.js`).includes('raisesHand: true'), f + ' 的機器人自己會舉手');
    assert(ins.includes("wait === 'answer'") && ins.includes('在等你回答問題'));
  });

  // ---------------- 居民工作點 ----------------
  await check('居民：浮島也有工作點（步道上，避開主機正前方）；平常大多待在工作點，偶爾才走動', () => {
    const crew = read('web/island/crew.js');
    assert(crew.includes('hexStations') && crew.includes("SHAPE.type === 'rect' ? null : hexStations(role)"));
    const m = /const workSpell = \(\) => (\d+)(?: \+ Math\.random\(\) \* (\d+))?;\s*const walkSpell = \(\) => (\d+) \+ Math\.random\(\) \* (\d+);/.exec(crew);
    assert(m, '找不到工作／走動時間');
    const [work, walk] = [[+m[1], +(m[2] || 0)], [+m[3], +m[4]]];
    assert(work[0] >= 5 && work[0] + work[1] <= 60 && walk[0] + walk[1] <= 8, '工作／走動時間合理');
    // 浮島工作點：24 格去掉主機前 3 格＝21 格，7 種角色 × 3 個位置剛好用完、不重複
    const slots = []; for (let i = 0; i < 24; i++) if (Math.abs(i / 24 - 0.5) > 1.5 / 24) slots.push(i / 24);
    const used = new Set(); for (let r = 0; r < 7; r++) for (let j = 0; j < 3; j++) used.add(slots[(r + j * 7) % slots.length]);
    assert.equal(slots.length, 21); assert.equal(used.size, 21);
  });

  // ---------------- 移除總 PM ----------------
  await check('總 PM 已移除：檔案、主程式接線、介面入口、打包清單、測試都清乾淨', () => {
    for (const f of ['pm.js', 'pm-http.js', 'pm-models.js', 'pm-delegation.js', 'pm-sessions.js', 'pm-smart.js', 'web/pm-ui.js', 'web/pm.html', 'web/quick.html'])
      assert(!fs.existsSync(path.join(__dirname, f)), f + ' 應該已刪除');
    const main = read('main.js'), pre = read('preload.js'), pkg = JSON.parse(read('package.json'));
    assert(!/require\('\.\/pm/.test(main) && !main.includes("'/api/pm/") && !main.includes('openPMWindow') && !main.includes('syncTokens'));
    assert(!pre.includes('pmAPI') && !pre.includes('open-pm'));
    assert(!read('widget/index.html').includes('btnPM') && !read('web/index.html').includes('pm-ui.js'));
    assert(!pkg.build.files.some(f => /^pm/.test(f)) && !/test-pm/.test(pkg.scripts.test) && pkg.scripts.test.includes('test-v145.js'));
    assert(!read('agents.js').includes('pmJobs') && !read('token-usage.js').includes('exportShared'));
  });

  // ---------------- 效能 ----------------
  await check('效能：3D 島沒開光暈不走後製、閒置降頻、面板不模糊；頁面型帳號最多 5 分鐘抓一次；監控只重算一支；token 掃描鎖定時暫停', () => {
    const island = read('web/island/island.js'), css = read('web/island/island.css'), main = read('main.js');
    assert(island.includes('bloomPass && bloomPass.enabled') && island.includes('composer.render()') && island.includes('composer.setSize(1, 1)'));
    assert(island.includes("idle > 20000 || !document.hasFocus()") && island.includes('function frameWait()') && island.includes('nowT - lastPaint < want'));
    const blurs = css.match(/backdrop-filter:\s*blur/g) || [];
    assert(blurs.length <= 1, '只有小遊戲遮罩（3D 停住時）可以用模糊');
    assert(main.includes('PAGE_REFRESH_MIN_MS = 5 * 60 * 1000') && main.includes('t.reload && Date.now() - (pageFetchAt.get(a.id) || 0) < PAGE_REFRESH_MIN_MS'));
    assert(read('web/common.js').includes('staleLimit') && read('widget/widget.js').includes('C.staleLimit(p)'));
    assert(read('monitors.js').includes('cachedSummary') && main.includes('sentConfig'));
    assert(main.includes('scanPaused') && read('token-usage.js').includes('COLD_EVERY'));
  });

  console.log(`v1.45 移除總 PM、效能、AI 員工狀態、居民工作點：${count} 項檢查通過`);
})().catch(e => { console.error(e); process.exitCode = 1; });
