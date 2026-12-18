// =============================================================
//  監控島小遊戲（10 款）
//  ‧ 全部畫在 2D canvas 上，和 3D 場景無關 —— 開啟遊戲時會暫停島嶼渲染，
//    所以遊戲本身跑得順，也不會增加場景的繪製負擔。
//  ‧ 每款都有自己的最高分，存在 localStorage。
//  ‧ 想改規則或加新遊戲：到最下面的 GAMES 陣列，照同樣格式加一筆就好。
// =============================================================
(function () {
  const W = 480, H = 360;                 // 邏輯畫布大小，實際會等比放大
  const LS = 'island-game-best:';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ri = (a, b) => Math.floor(rnd(a, b + 1));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const bestOf = (id, d) => { try { return Number(localStorage.getItem(LS + id + ':' + d)) || 0; } catch { return 0; } };
  const saveBest = (id, d, v) => { try { localStorage.setItem(LS + id + ':' + d, String(v)); } catch { /* 忽略 */ } };

  // 夜色島嶼的配色
  const C = {
    bg: '#0b1b24', bg2: '#102a36', ink: '#e8fbf6', dim: '#86a8ae',
    teal: '#3ff0d2', amber: '#ffb45a', red: '#ef4444', green: '#22c55e',
    purple: '#8a6cb8', pink: '#c2568f', blue: '#5aa9e6'
  };

  // ---------- 小小繪圖工具 ----------
  function paint(g) {
    return {
      clear(c1 = C.bg, c2 = C.bg2) {
        const grad = g.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, c2); grad.addColorStop(1, c1);
        g.fillStyle = grad; g.fillRect(0, 0, W, H);
      },
      box(x, y, w, h, fill, r = 8) {
        g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
      },
      ring(x, y, r, color, lw = 3) {
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.strokeStyle = color; g.lineWidth = lw; g.stroke();
      },
      dot(x, y, r, color) {
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = color; g.fill();
      },
      text(s, x, y, { size = 14, color = C.ink, align = 'left', weight = 600, font = 'system-ui' } = {}) {
        g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
        g.font = `${weight} ${size}px ${font}, "Noto Sans TC", sans-serif`;
        g.fillText(s, x, y);
      },
      center(lines, y0 = H / 2) {
        lines.forEach((l, i) => this.text(l.t, W / 2, y0 + i * (l.size ? l.size + 8 : 24),
          { size: l.size || 16, color: l.color || C.ink, align: 'center' }));
      }
    };
  }

  // =============================================================
  //  10 款遊戲
  //  每款提供：id / name / emoji / desc / how（玩法說明）/ create(ctx)
  //  create 回傳 { update(dt), draw(p, g), pointer(x,y,type), key(e), score() }
  // =============================================================
  // 難度：mul 越大越快越難。每款遊戲自己決定要怎麼用這個倍率。
  const DIFFS = [
    { id: 'easy', name: '輕鬆', mul: 0.72, bonus: 0.8 },
    { id: 'normal', name: '普通', mul: 1, bonus: 1 },
    { id: 'hard', name: '硬派', mul: 1.45, bonus: 1.35 }
  ];

  // 獎牌門檻（銅／銀／金），分數會乘上難度加成再比對
  const medalOf = (def, score) => {
    const m = def.medals || [];
    if (score >= m[2]) return { icon: '🥇', name: '金牌' };
    if (score >= m[1]) return { icon: '🥈', name: '銀牌' };
    if (score >= m[0]) return { icon: '🥉', name: '銅牌' };
    return null;
  };

  const GAMES = [];

  // 1 ── 機房滅火
  GAMES.push({
    id: 'fire', name: '機房滅火', emoji: '🧯', tag: '反應', medals: [400, 800, 1300],
    desc: '機櫃起火會往旁邊蔓延，點掉它們，撐過 60 秒。',
    how: '滑鼠點擊著火的機櫃。火沒被撲滅會往鄰櫃蔓延，整排燒起來就結束。',
    create(DF) {
      const COLS = 6, ROWS = 4, PAD = 16;
      const cw = (W - PAD * 2) / COLS, ch = (H - 90) / ROWS;
      const grid = Array.from({ length: ROWS * COLS }, () => 0);  // 0 正常、>0 火勢
      let t = 0, score = 0, over = false, spread = 2.4 / DF.mul, msg = '';
      grid[ri(0, grid.length - 1)] = 0.4;
      return {
        score: () => Math.floor(score),
        update(dt) {
          if (over) return;
          t += dt; score += dt * 10;
          spread = Math.max(0.9, 2.4 - t * 0.02) / DF.mul;
          let burning = 0;
          for (let i = 0; i < grid.length; i++) {
            if (grid[i] <= 0) continue;
            burning++;
            grid[i] += dt / spread;
            if (grid[i] > 1) {                       // 燒滿了就往鄰櫃蔓延
              grid[i] = 1;
              const r = Math.floor(i / COLS), c = i % COLS;
              [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].forEach(([rr, cc]) => {
                if (rr < 0 || cc < 0 || rr >= ROWS || cc >= COLS) return;
                const j = rr * COLS + cc;
                if (grid[j] <= 0 && Math.random() < dt * 0.9) grid[j] = 0.05;
              });
            }
          }
          if (burning === 0 && Math.random() < dt * (0.5 + t * 0.02)) grid[ri(0, grid.length - 1)] = 0.05;
          if (grid.every(v => v >= 1)) { over = true; msg = '整個機房都燒了…'; }
          if (t >= 60) { over = true; msg = '撐過 60 秒，機房保住了！'; }
        },
        pointer(x, y, type) {
          if (type !== 'down' || over) return;
          const c = Math.floor((x - PAD) / cw), r = Math.floor((y - 70) / ch);
          if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
          const i = r * COLS + c;
          if (grid[i] > 0) { score += 60 * (1 - grid[i]) + 20; grid[i] = 0; }
          else score = Math.max(0, score - 15);      // 點錯小扣分
        },
        draw(p, g) {
          p.clear();
          p.text(`撐了 ${t.toFixed(1)} 秒`, PAD, 34, { size: 15, color: C.dim });
          p.text(`${Math.floor(score)} 分`, W - PAD, 34, { size: 17, align: 'right', color: C.teal });
          for (let i = 0; i < grid.length; i++) {
            const r = Math.floor(i / COLS), c = i % COLS;
            const x = PAD + c * cw + 3, y = 70 + r * ch + 3, w = cw - 6, h = ch - 6;
            const f = grid[i];
            p.box(x, y, w, h, f > 0 ? `rgba(${239}, ${Math.round(110 - f * 60)}, 60, ${0.35 + f * 0.6})` : 'rgba(255,255,255,.07)', 7);
            // 機櫃上的指示燈
            for (let k = 0; k < 3; k++) p.dot(x + 10 + k * 9, y + 12, 2.5, f > 0 ? C.amber : C.teal);
            if (f > 0) {
              g.save(); g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 14 + i);
              p.text('🔥', x + w / 2, y + h / 2 + 6, { size: 10 + f * 16, align: 'center' });
              g.restore();
            }
          }
          if (over) { p.box(40, H / 2 - 42, W - 80, 84, 'rgba(6,16,22,.9)', 14); p.center([{ t: msg, size: 18 }, { t: `${Math.floor(score)} 分`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 2 ── 封包接關
  GAMES.push({
    id: 'packet', name: '封包接關', emoji: '📦', tag: '反應', medals: [200, 500, 900],
    desc: '接住正常封包，閃開損毀的紅色封包。',
    how: '左右方向鍵或滑鼠移動接收器。漏接 5 個正常封包就結束。',
    create(DF) {
      let px = W / 2, miss = 0, score = 0, t = 0, over = false;
      const items = [];
      let left = false, right = false;
      return {
        score: () => score,
        key(e, down) {
          if (e.key === 'ArrowLeft') left = down;
          if (e.key === 'ArrowRight') right = down;
        },
        pointer(x) { px = clamp(x, 30, W - 30); },
        update(dt) {
          if (over) return;
          t += dt;
          if (left) px -= dt * 320; if (right) px += dt * 320;
          px = clamp(px, 30, W - 30);
          if (Math.random() < dt * (1.6 + t * 0.06) * DF.mul) {
            items.push({ x: rnd(26, W - 26), y: -14, v: (rnd(90, 150) + t * 3) * DF.mul, bad: Math.random() < 0.25, r: 11 });
          }
          for (let i = items.length - 1; i >= 0; i--) {
            const o = items[i]; o.y += o.v * dt;
            if (o.y > H - 46 && o.y < H - 20 && Math.abs(o.x - px) < 34) {
              items.splice(i, 1);
              if (o.bad) { miss += 2; score = Math.max(0, score - 30); }
              else score += 10;
              continue;
            }
            if (o.y > H + 20) { items.splice(i, 1); if (!o.bad) miss++; }
          }
          if (miss >= 5) over = true;
        },
        draw(p, g) {
          p.clear();
          p.text(`${score} 分`, 16, 30, { size: 17, color: C.teal });
          p.text(`漏接 ${Math.min(miss, 5)} / 5`, W - 16, 30, { size: 14, align: 'right', color: miss >= 3 ? C.red : C.dim });
          items.forEach(o => {
            p.box(o.x - o.r, o.y - o.r, o.r * 2, o.r * 2, o.bad ? C.red : C.teal, 4);
            p.text(o.bad ? '✕' : '0', o.x, o.y, { size: 11, align: 'center', color: '#06202a' });
          });
          p.box(px - 34, H - 40, 68, 14, C.amber, 7);
          p.box(px - 10, H - 26, 20, 12, 'rgba(255,180,90,.5)', 4);
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.9)', 14); p.center([{ t: '漏太多封包了', size: 18 }, { t: `${score} 分`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 3 ── 記憶配對
  GAMES.push({
    id: 'memory', name: '服務配對', emoji: '🃏', tag: '記憶', medals: [400, 600, 780],
    desc: '翻開兩張相同的服務卡，全部配對完成。',
    how: '點卡片翻面。配對成功會留著，失敗蓋回去。步數越少分數越高。',
    create(DF) {
      const ALL = ['🗄️', '🌐', '🔐', '📈', '⚙️', '🧠', '📡', '💾', '🛰️', '🧮', '🔋', '🧰'];
      const FACES = ALL.slice(0, DF.mul < 1 ? 6 : DF.mul > 1.2 ? 12 : 8);
      const deck = [...FACES, ...FACES].sort(() => Math.random() - 0.5)
        .map((f, i) => ({ f, i, open: false, done: false }));
      // 欄列數跟著牌數走：12 張 4×3、16 張 4×4、24 張 6×4（以前寫死 4 欄 4 列，
      // 硬派的 24 張有兩列跑到畫布外，看不到也點不到，根本無法完成）
      const COLS = deck.length > 16 ? 6 : 4, ROWS = Math.ceil(deck.length / COLS);
      const cw = Math.min(96, Math.floor(444 / COLS)), ch = Math.min(72, Math.floor(284 / ROWS));
      const ox = (W - COLS * cw) / 2, oy = 62;
      let open = [], lock = 0, moves = 0, t = 0, over = false;
      return {
        score: () => over ? Math.max(0, 1000 - moves * 25 - Math.floor(t) * 2) : 0,
        update(dt) {
          t += dt;
          if (lock > 0) {
            lock -= dt;
            if (lock <= 0) { open.forEach(c => { c.open = false; }); open = []; }
          }
          if (deck.every(c => c.done)) over = true;
        },
        pointer(x, y, type) {
          if (type !== 'down' || over || lock > 0) return;
          const c = Math.floor((x - ox) / cw), r = Math.floor((y - oy) / ch);
          if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
          const card = deck[r * COLS + c];
          if (!card || card.open || card.done) return;
          card.open = true; open.push(card);
          if (open.length === 2) {
            moves++;
            if (open[0].f === open[1].f) { open.forEach(k => { k.done = true; }); open = []; }
            else lock = 0.7;
          }
        },
        draw(p) {
          p.clear();
          p.text(`步數 ${moves}`, 16, 32, { size: 15, color: C.dim });
          p.text(`${t.toFixed(0)} 秒`, W - 16, 32, { size: 15, align: 'right', color: C.dim });
          deck.forEach((card, i) => {
            const c = i % COLS, r = Math.floor(i / COLS);
            const x = ox + c * cw + 5, y = oy + r * ch + 5, w = cw - 10, h = ch - 10;
            if (card.done) p.box(x, y, w, h, 'rgba(63,240,210,.18)', 9);
            else if (card.open) p.box(x, y, w, h, 'rgba(255,255,255,.14)', 9);
            else p.box(x, y, w, h, 'rgba(255,255,255,.06)', 9);
            p.text(card.open || card.done ? card.f : '?', x + w / 2, y + h / 2,
              { size: (card.open || card.done ? 28 : 20) * Math.min(1, ch / 72 + 0.08), align: 'center', color: card.done ? C.teal : C.dim });
          });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '全部配對完成！', size: 18 }, { t: `${this.score()} 分（${moves} 步）`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 4 ── 資料蛇
  GAMES.push({
    id: 'snake', name: '資料蛇', emoji: '🐍', tag: '經典', medals: [100, 250, 450],
    desc: '沿著線路吃封包，別咬到自己。',
    how: '方向鍵或 WASD 控制方向。吃到封包會變長，撞牆或撞到自己就結束。',
    create(DF) {
      const S = 18, COLS = Math.floor(W / S), ROWS = Math.floor((H - 50) / S), OY = 50;
      let body = [{ x: 5, y: 5 }], dir = { x: 1, y: 0 }, next = { x: 1, y: 0 };
      let food = { x: 12, y: 6 }, acc = 0, step = 0.13 / DF.mul, score = 0, over = false;
      const place = () => {
        do { food = { x: ri(0, COLS - 1), y: ri(0, ROWS - 1) }; }
        while (body.some(b => b.x === food.x && b.y === food.y));
      };
      return {
        score: () => score,
        key(e, down) {
          if (!down) return;
          const k = e.key.toLowerCase();
          if ((k === 'arrowup' || k === 'w') && dir.y === 0) next = { x: 0, y: -1 };
          if ((k === 'arrowdown' || k === 's') && dir.y === 0) next = { x: 0, y: 1 };
          if ((k === 'arrowleft' || k === 'a') && dir.x === 0) next = { x: -1, y: 0 };
          if ((k === 'arrowright' || k === 'd') && dir.x === 0) next = { x: 1, y: 0 };
        },
        update(dt) {
          if (over) return;
          acc += dt;
          if (acc < step) return;
          acc = 0; dir = next;
          const h = { x: body[0].x + dir.x, y: body[0].y + dir.y };
          if (h.x < 0 || h.y < 0 || h.x >= COLS || h.y >= ROWS || body.some(b => b.x === h.x && b.y === h.y)) { over = true; return; }
          body.unshift(h);
          if (h.x === food.x && h.y === food.y) { score += 10; step = Math.max(0.045, step - 0.003); place(); }
          else body.pop();
        },
        draw(p) {
          p.clear();
          p.text(`${score} 分`, 16, 28, { size: 17, color: C.teal });
          p.text(`長度 ${body.length}`, W - 16, 28, { size: 14, align: 'right', color: C.dim });
          p.box(0, OY - 4, W, ROWS * S + 8, 'rgba(255,255,255,.04)', 10);
          p.box(food.x * S + 3, OY + food.y * S + 3, S - 6, S - 6, C.amber, 3);
          body.forEach((b, i) => p.box(b.x * S + 2, OY + b.y * S + 2, S - 4, S - 4,
            i === 0 ? C.teal : `rgba(63,240,210,${Math.max(0.25, 0.9 - i * 0.04)})`, 4));
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.9)', 14); p.center([{ t: '斷線了', size: 18 }, { t: `${score} 分`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 5 ── 額度合併（2048 玩法）
  GAMES.push({
    id: 'merge', name: '額度合併', emoji: '🔢', tag: '益智', medals: [1500, 5000, 12000],
    desc: '相同的額度方塊相撞會合併，目標是湊出 2048。',
    how: '方向鍵推動整個盤面。相同數字相撞會合併成兩倍。推不動時就結束。',
    create(DF) {
      const N = 4, cell = 66, ox = (W - N * cell) / 2, oy = 58;
      let b = Array(N * N).fill(0), score = 0, over = false, won = false;
      const add = () => {
        const free = b.map((v, i) => v ? -1 : i).filter(i => i >= 0);
        if (!free.length) return;
        b[free[ri(0, free.length - 1)]] = Math.random() < 0.9 ? 2 : 4;
      };
      add(); add();
      const line = row => {
        const a = row.filter(v => v);
        for (let i = 0; i < a.length - 1; i++) {
          if (a[i] === a[i + 1]) { a[i] *= 2; score += a[i]; if (a[i] === 2048) won = true; a.splice(i + 1, 1); }
        }
        while (a.length < N) a.push(0);
        return a;
      };
      const get = (r, c) => b[r * N + c], set = (r, c, v) => { b[r * N + c] = v; };
      const move = d => {
        const before = b.join(',');
        for (let i = 0; i < N; i++) {
          let row = [];
          for (let j = 0; j < N; j++) row.push(d === 'l' || d === 'r' ? get(i, j) : get(j, i));
          if (d === 'r' || d === 'd') row.reverse();
          row = line(row);
          if (d === 'r' || d === 'd') row.reverse();
          for (let j = 0; j < N; j++) { if (d === 'l' || d === 'r') set(i, j, row[j]); else set(j, i, row[j]); }
        }
        if (b.join(',') !== before) add();
        // 還有沒有路可走
        if (!b.includes(0)) {
          let can = false;
          for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
            if (c < N - 1 && get(r, c) === get(r, c + 1)) can = true;
            if (r < N - 1 && get(r, c) === get(r + 1, c)) can = true;
          }
          if (!can) over = true;
        }
      };
      const COLORS = { 2: '#2b4a52', 4: '#2f5f63', 8: '#2d7a72', 16: '#2f9a86', 32: '#36b795', 64: '#4fd3a4', 128: '#7fe6b4', 256: '#ffd27a', 512: '#ffb45a', 1024: '#ff8e5a', 2048: '#ef6b4a' };
      return {
        score: () => score,
        key(e, down) {
          if (!down || over) return;
          const m = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd' }[e.key];
          if (m) { e.preventDefault(); move(m); }
        },
        update() { },
        draw(p) {
          p.clear();
          p.text(`${score} 分`, 16, 30, { size: 17, color: C.teal });
          p.text(won ? '達成 2048！' : '目標 2048', W - 16, 30, { size: 14, align: 'right', color: won ? C.amber : C.dim });
          p.box(ox - 6, oy - 6, N * cell + 12, N * cell + 12, 'rgba(255,255,255,.05)', 12);
          for (let i = 0; i < N * N; i++) {
            const r = Math.floor(i / N), c = i % N;
            const x = ox + c * cell + 4, y = oy + r * cell + 4, s = cell - 8;
            p.box(x, y, s, s, b[i] ? (COLORS[b[i]] || '#ef4444') : 'rgba(255,255,255,.05)', 8);
            if (b[i]) p.text(b[i], x + s / 2, y + s / 2, { size: b[i] > 999 ? 18 : b[i] > 99 ? 21 : 24, align: 'center', color: b[i] > 128 ? '#10242c' : C.ink });
          }
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '沒有路可以走了', size: 18 }, { t: `${score} 分`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 6 ── 抓 Bug
  GAMES.push({
    id: 'bug', name: '抓 Bug', emoji: '🐛', tag: '反應', medals: [300, 600, 950],
    desc: 'Bug 從機櫃縫裡冒出來，30 秒內抓越多越好。',
    how: '點擊冒出來的 Bug。綠色的是正常程序，點到會扣分。',
    create(DF) {
      const COLS = 3, ROWS = 3, cw = 120, chh = 76, ox = (W - COLS * cw) / 2, oy = 70;
      const holes = Array.from({ length: COLS * ROWS }, () => ({ up: 0, bad: false, life: 0 }));
      let t = Math.round(30 / DF.mul), score = 0, over = false, hit = 0, miss = 0;
      return {
        score: () => score,
        update(dt) {
          if (over) return;
          t -= dt;
          if (t <= 0) { t = 0; over = true; return; }
          holes.forEach(h => { if (h.up > 0) { h.life -= dt; if (h.life <= 0) h.up = 0; } });
          if (Math.random() < dt * 2.6 * DF.mul) {
            const free = holes.map((h, i) => h.up ? -1 : i).filter(i => i >= 0);
            if (free.length) {
              const h = holes[free[ri(0, free.length - 1)]];
              h.up = 1; h.bad = Math.random() < 0.28; h.life = rnd(0.65, 1.15) / DF.mul;
            }
          }
        },
        pointer(x, y, type) {
          if (type !== 'down' || over) return;
          const c = Math.floor((x - ox) / cw), r = Math.floor((y - oy) / chh);
          if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
          const h = holes[r * COLS + c];
          if (!h.up) return;
          if (h.bad) { score = Math.max(0, score - 40); miss++; } else { score += 25; hit++; }
          h.up = 0;
        },
        draw(p) {
          p.clear();
          p.text(`${t.toFixed(1)} 秒`, 16, 32, { size: 16, color: t < 6 ? C.red : C.dim });
          p.text(`${score} 分`, W - 16, 32, { size: 17, align: 'right', color: C.teal });
          holes.forEach((h, i) => {
            const c = i % COLS, r = Math.floor(i / COLS);
            const x = ox + c * cw + 8, y = oy + r * chh + 8, w = cw - 16, hh = chh - 16;
            p.box(x, y, w, hh, 'rgba(255,255,255,.06)', 8);
            if (h.up) p.text(h.bad ? '🟢' : '🐛', x + w / 2, y + hh / 2, { size: 30, align: 'center' });
          });
          p.text('🐛 抓　🟢 別碰', W / 2, H - 18, { size: 12, align: 'center', color: C.dim });
          if (over) { p.box(40, H / 2 - 44, W - 80, 88, 'rgba(6,16,22,.92)', 14); p.center([{ t: '時間到', size: 18 }, { t: `抓到 ${hit} 隻，誤殺 ${miss} 個`, size: 13, color: C.dim }, { t: `${score} 分`, size: 15, color: C.teal }], H / 2 - 22); }
        },
        done: () => over
      };
    }
  });

  // 7 ── 疊機櫃
  GAMES.push({
    id: 'stack', name: '疊機櫃', emoji: '🗄️', tag: '技巧', medals: [600, 1300, 2200],
    desc: '機櫃左右移動，抓準時機往上疊。沒對齊的部分會被切掉。',
    how: '點畫面或按空白鍵放下機櫃。疊歪的部分會掉下去，寬度歸零就結束。',
    create(DF) {
      const base = { x: W / 2 - 70, w: 140 };
      const stack = [{ ...base, y: H - 40 }];
      let cur = { x: 20, w: base.w, dir: 1, v: 150 * DF.mul };
      let score = 0, over = false, camY = 0;
      const bh = 22;
      const drop = () => {
        if (over) return;
        const top = stack[stack.length - 1];
        const l = Math.max(cur.x, top.x), r = Math.min(cur.x + cur.w, top.x + top.w);
        const w = r - l;
        if (w <= 2) { over = true; return; }
        stack.push({ x: l, w, y: top.y - bh });
        score += Math.round(w);
        cur = { x: Math.random() < 0.5 ? 10 : W - w - 10, w, dir: Math.random() < 0.5 ? 1 : -1, v: (150 + stack.length * 9) * DF.mul };
        if (stack.length > 8) camY += bh;
      };
      return {
        score: () => score,
        key(e, down) { if (down && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); drop(); } },
        pointer(x, y, type) { if (type === 'down') drop(); },
        update(dt) {
          if (over) return;
          cur.x += cur.dir * cur.v * dt;
          if (cur.x < 6) { cur.x = 6; cur.dir = 1; }
          if (cur.x + cur.w > W - 6) { cur.x = W - 6 - cur.w; cur.dir = -1; }
        },
        draw(p) {
          p.clear();
          p.text(`${score} 分`, 16, 30, { size: 17, color: C.teal });
          p.text(`${stack.length} 層`, W - 16, 30, { size: 14, align: 'right', color: C.dim });
          stack.forEach((s, i) => {
            const y = s.y + camY;
            if (y < 40 || y > H) return;
            p.box(s.x, y, s.w, bh - 3, i === stack.length - 1 ? C.teal : `rgba(63,240,210,${0.25 + (i % 3) * 0.12})`, 4);
            for (let k = 0; k < Math.min(5, Math.floor(s.w / 24)); k++) p.dot(s.x + 10 + k * 22, y + 9, 2, '#06202a');
          });
          if (!over) {
            const y = stack[stack.length - 1].y - bh + camY;
            p.box(cur.x, y, cur.w, bh - 3, C.amber, 4);
          }
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '機櫃倒了', size: 18 }, { t: `${score} 分　${stack.length} 層`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 8 ── 告警反應
  GAMES.push({
    id: 'reflex', name: '告警反應', emoji: '🚨', tag: '反應', medals: [850, 950, 1010],
    desc: '燈一變紅就按下去，測你的反應速度（5 回合取平均）。',
    how: '等燈變紅，立刻點畫面或按空白鍵。搶在變紅前按會判定犯規。',
    create(DF) {
      let state = 'wait', wait = rnd(1.2, 3.2), t0 = 0, results = [], over = false, last = 0, foul = false;
      const press = () => {
        if (over) return;
        if (state === 'wait') { foul = true; state = 'foul'; return; }
        if (state === 'go') {
          last = performance.now() - t0;
          results.push(last);
          if (results.length >= 5) { over = true; return; }
          state = 'wait'; wait = rnd(1.2, 3.2);
        }
        if (state === 'foul') { foul = false; state = 'wait'; wait = rnd(1.2, 3.2); }
      };
      return {
        score: () => results.length ? Math.max(0, Math.round(1200 - results.reduce((a, b) => a + b, 0) / results.length)) : 0,
        key(e, down) { if (down && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); press(); } },
        pointer(x, y, type) { if (type === 'down') press(); },
        update(dt) {
          if (over || state !== 'wait') return;
          wait -= dt;
          if (wait <= 0) { state = 'go'; t0 = performance.now(); }
        },
        draw(p) {
          const avg = results.length ? results.reduce((a, b) => a + b, 0) / results.length : 0;
          p.clear(state === 'go' ? '#3a0f12' : C.bg, state === 'go' ? '#6b1a1f' : C.bg2);
          p.text(`第 ${Math.min(results.length + 1, 5)} / 5 回合`, 16, 30, { size: 15, color: C.dim });
          if (results.length) p.text(`平均 ${Math.round(avg)} ms`, W - 16, 30, { size: 15, align: 'right', color: C.teal });
          p.dot(W / 2, 168, 54, state === 'go' ? C.red : 'rgba(255,255,255,.08)');
          p.ring(W / 2, 168, 54, state === 'go' ? '#ff9a9a' : 'rgba(255,255,255,.18)', 4);
          const label = over ? '結束' : state === 'foul' ? '太早了！點一下重來'
            : state === 'go' ? '按！' : '等燈變紅…';
          p.text(label, W / 2, 168, { size: state === 'go' ? 26 : 15, align: 'center', color: state === 'go' ? '#fff' : C.dim });
          if (last && !over) p.text(`上一次 ${Math.round(last)} ms`, W / 2, 256, { size: 14, align: 'center', color: C.amber });
          if (foul) p.text('搶跑不算', W / 2, 256, { size: 14, align: 'center', color: C.red });
          if (over) { p.box(40, H / 2 - 44, W - 80, 88, 'rgba(6,16,22,.92)', 14); p.center([{ t: `平均 ${Math.round(avg)} ms`, size: 20 }, { t: `${this.score()} 分`, size: 15, color: C.teal }], H / 2 - 12); }
        },
        done: () => over
      };
    }
  });

  // 9 ── 接線
  GAMES.push({
    id: 'pipe', name: '接線', emoji: '🔌', tag: '益智', medals: [400, 1200, 2400],
    desc: '旋轉管線，把左邊的機房接到右邊的伺服器。',
    how: '點管線會旋轉 90 度。接通後自動進入下一關，限時 90 秒。',
    create(DF) {
      const N = DF.mul < 1 ? 4 : DF.mul > 1.2 ? 6 : 5;
      const cell = Math.floor(280 / N), ox = (W - N * cell) / 2, oy = 62;
      // 每格用 4 bit 表示上右下左是否有開口
      const U = 1, R = 2, D = 4, L = 8;
      let grid, level = 1, score = 0, t = Math.round(90 / DF.mul), over = false, flash = 0;
      function gen() {
        grid = Array(N * N).fill(0);
        // 先造一條從 (0,0) 到 (N-1,N-1) 的隨機路徑
        let r = 0, c = 0;
        const path = [[0, 0]];
        while (r < N - 1 || c < N - 1) {
          if (r === N - 1) c++;
          else if (c === N - 1) r++;
          else if (Math.random() < 0.5) c++; else r++;
          path.push([r, c]);
        }
        for (let i = 0; i < path.length; i++) {
          const [rr, cc] = path[i];
          if (i > 0) { const [pr, pc] = path[i - 1]; grid[rr * N + cc] |= pr < rr ? U : pc < cc ? L : 0; }
          if (i < path.length - 1) { const [nr, nc] = path[i + 1]; grid[rr * N + cc] |= nr > rr ? D : nc > cc ? R : 0; }
        }
        grid[0] |= L; grid[N * N - 1] |= R;        // 兩端接頭
        // 沒被路徑用到的格子補上干擾管線，不然盤面空蕩蕩不像謎題
        const DECOY = [U | R, U | D, R | D, L | R, D | L, U | L, U | R | D, L | R | D];
        for (let i = 0; i < grid.length; i++) {
          if (!grid[i] && Math.random() < 0.85) grid[i] = DECOY[ri(0, DECOY.length - 1)];
        }
        // 隨機旋轉打亂
        grid = grid.map(v => { let x = v; const k = ri(0, 3); for (let i = 0; i < k; i++) x = rot(x); return x; });
      }
      const rot = v => ((v << 1) | (v >> 3)) & 15;
      function connected() {
        const seen = new Set(); const st = [[0, 0]];
        while (st.length) {
          const [r, c] = st.pop(); const k = r * N + c;
          if (seen.has(k)) continue; seen.add(k);
          const v = grid[k];
          const tryGo = (dr, dc, need, back) => {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= N || nc >= N) return;
            if (!(v & need) || !(grid[nr * N + nc] & back)) return;
            st.push([nr, nc]);
          };
          tryGo(-1, 0, U, D); tryGo(1, 0, D, U); tryGo(0, -1, L, R); tryGo(0, 1, R, L);
        }
        return seen.has(N * N - 1) && (grid[N * N - 1] & R);
      }
      // 打亂後若剛好已經接通，重做一次，免得送分
      for (let i = 0; i < 20; i++) { gen(); if (!connected()) break; }
      return {
        score: () => score,
        update(dt) {
          if (over) return;
          t -= dt; if (flash > 0) flash -= dt;
          if (t <= 0) { t = 0; over = true; }
        },
        pointer(x, y, type) {
          if (type !== 'down' || over) return;
          const c = Math.floor((x - ox) / cell), r = Math.floor((y - oy) / cell);
          if (c < 0 || r < 0 || c >= N || r >= N) return;
          grid[r * N + c] = rot(grid[r * N + c]);
          if (connected()) {
            score += 200 + Math.floor(t) * 2; level++; flash = 0.6;
            for (let i = 0; i < 20; i++) { gen(); if (!connected()) break; }
          }
        },
        draw(p, g) {
          p.clear();
          p.text(`第 ${level} 關`, 16, 30, { size: 15, color: C.dim });
          p.text(`${score} 分`, W / 2, 30, { size: 16, align: 'center', color: C.teal });
          p.text(`${t.toFixed(0)} 秒`, W - 16, 30, { size: 15, align: 'right', color: t < 15 ? C.red : C.dim });
          p.box(ox - 6, oy - 6, N * cell + 12, N * cell + 12, 'rgba(255,255,255,.05)', 10);
          const ok = connected();
          for (let i = 0; i < N * N; i++) {
            const r = Math.floor(i / N), c = i % N;
            const x = ox + c * cell, y = oy + r * cell, cx = x + cell / 2, cy = y + cell / 2;
            p.box(x + 2, y + 2, cell - 4, cell - 4, 'rgba(255,255,255,.05)', 6);
            const v = grid[i];
            g.strokeStyle = ok ? C.teal : C.dim; g.lineWidth = 5; g.lineCap = 'round';
            g.beginPath();
            if (v & U) { g.moveTo(cx, cy); g.lineTo(cx, y + 6); }
            if (v & D) { g.moveTo(cx, cy); g.lineTo(cx, y + cell - 6); }
            if (v & L) { g.moveTo(cx, cy); g.lineTo(x + 6, cy); }
            if (v & R) { g.moveTo(cx, cy); g.lineTo(x + cell - 6, cy); }
            g.stroke();
            if (v) p.dot(cx, cy, 4, ok ? C.teal : '#5d7b80');
          }
          p.text('🏢', ox - 20, oy + cell / 2, { size: 18, align: 'center' });
          p.text('🖥️', ox + N * cell + 20, oy + (N - 0.5) * cell, { size: 18, align: 'center' });
          if (flash > 0) p.text('接通了！', W / 2, H - 22, { size: 16, align: 'center', color: C.amber });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '時間到', size: 18 }, { t: `過了 ${level - 1} 關，${score} 分`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 10 ── 指令輸入賽
  GAMES.push({
    id: 'type', name: '指令輸入賽', emoji: '⌨️', tag: '技巧', medals: [500, 1100, 1900],
    desc: '60 秒內正確輸入越多指令越好。',
    how: '直接打字，打完整行按 Enter（或打對最後一個字自動過關）。按 Tab 可跳過。',
    create(DF) {
      const WORDS = ['git status', 'npm run dev', 'docker ps', 'kubectl get pods', 'curl -I', 'tail -f log',
        'grep error', 'ssh deploy', 'systemctl restart', 'ping 8.8.8.8', 'df -h', 'top',
        'git commit -m', 'npm test', 'cat config', 'ls -la', 'chmod +x', 'ps aux'];
      let target = WORDS[ri(0, WORDS.length - 1)], typed = '', t = Math.round(60 / DF.mul), done = 0, wrong = 0, over = false, score = 0;
      const nextWord = () => { target = WORDS[ri(0, WORDS.length - 1)]; typed = ''; };
      return {
        score: () => score,
        key(e, down) {
          if (!down || over) return;
          if (e.key === 'Tab') { e.preventDefault(); wrong++; nextWord(); return; }
          if (e.key === 'Backspace') { e.preventDefault(); typed = typed.slice(0, -1); return; }
          if (e.key === 'Enter') { e.preventDefault(); if (typed === target) { done++; score += 50 + target.length * 3; nextWord(); } return; }
          if (e.key.length !== 1) return;
          e.preventDefault();
          typed += e.key;
          if (typed === target) { done++; score += 50 + target.length * 3; nextWord(); }
          else if (!target.startsWith(typed)) { /* 打錯就停在那裡，讓使用者自己退格 */ }
        },
        update(dt) { if (over) return; t -= dt; if (t <= 0) { t = 0; over = true; } },
        draw(p) {
          p.clear();
          p.text(`${t.toFixed(1)} 秒`, 16, 30, { size: 16, color: t < 10 ? C.red : C.dim });
          p.text(`${score} 分`, W - 16, 30, { size: 17, align: 'right', color: C.teal });
          p.box(26, 140, W - 52, 76, 'rgba(255,255,255,.06)', 10);
          const okLen = target.startsWith(typed) ? typed.length : 0;
          p.text(target, W / 2, 166, { size: 22, align: 'center', color: C.dim, font: 'ui-monospace' });
          p.text(target.slice(0, okLen), W / 2, 166, { size: 22, align: 'center', color: C.teal, font: 'ui-monospace' });
          p.text(typed || '（開始打字）', W / 2, 198, { size: 15, align: 'center', color: target.startsWith(typed) ? C.ink : C.red, font: 'ui-monospace' });
          p.text(`完成 ${done}　跳過 ${wrong}`, W / 2, 252, { size: 13, align: 'center', color: C.dim });
          p.text('Enter 送出 · Tab 跳過 · Backspace 修正', W / 2, H - 20, { size: 11, align: 'center', color: C.dim });
          if (over) { p.box(40, H / 2 - 44, W - 80, 88, 'rgba(6,16,22,.92)', 14); p.center([{ t: '時間到', size: 18 }, { t: `完成 ${done} 行指令`, size: 13, color: C.dim }, { t: `${score} 分`, size: 15, color: C.teal }], H / 2 - 22); }
        },
        done: () => over
      };
    }
  });


  // 11 ── 打磚塊：彈球物理
  GAMES.push({
    id: 'brick', name: '封包破牆', emoji: '🧱', tag: '物理', medals: [600, 1400, 2400],
    desc: '用擋板把封包彈回去，打掉整面防火牆。',
    how: '滑鼠或左右方向鍵移動擋板。球掉下去會少一顆，三顆用完結束；清空一層會補上新的一層。',
    create(DF) {
      const COLS = 9, ROWS = 4, bw = (W - 24) / COLS, bh = 16;
      let bricks = [], px = W / 2, ball, lives = 3, score = 0, over = false, layer = 0, left = false, right = false;
      const fill = () => {
        bricks = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
          bricks.push({ x: 12 + c * bw, y: 54 + r * (bh + 5), w: bw - 4, h: bh, hp: 1 + ((r + layer) % 3 === 0 ? 1 : 0) });
      };
      const serve = () => { ball = { x: W / 2, y: H - 70, vx: rnd(-90, 90) || 60, vy: -(190 + layer * 12) * DF.mul, r: 6 }; };
      fill(); serve();
      return {
        score: () => score,
        key(e, down) { if (e.key === 'ArrowLeft') left = down; if (e.key === 'ArrowRight') right = down; },
        pointer(x) { px = clamp(x, 40, W - 40); },
        update(dt) {
          if (over) return;
          if (left) px -= dt * 380; if (right) px += dt * 380;
          px = clamp(px, 40, W - 40);
          const prevY = ball.y;
          ball.x += ball.vx * dt; ball.y += ball.vy * dt;
          if (ball.x < ball.r + 8) { ball.x = ball.r + 8; ball.vx *= -1; }
          if (ball.x > W - ball.r - 8) { ball.x = W - ball.r - 8; ball.vx *= -1; }
          if (ball.y < 46) { ball.y = 46; ball.vy *= -1; }
          // 擋板（掃描前一幀到目前高度，防止高球速單步穿板）
          if (ball.vy > 0 && prevY <= H - 28 && ball.y >= H - 42 && Math.abs(ball.x - px) < 44) {
            ball.y = H - 42;
            ball.vy = -Math.abs(ball.vy);
            ball.vx = (ball.x - px) / 44 * 230;          // 打在邊緣會斜飛
          }
          if (ball.y > H + 20) {
            lives--; if (lives <= 0) { over = true; return; }
            serve();
          }
          for (const b of bricks) {
            if (b.hp <= 0) continue;
            if (ball.x > b.x - ball.r && ball.x < b.x + b.w + ball.r && ball.y > b.y - ball.r && ball.y < b.y + b.h + ball.r) {
              b.hp--; score += 20; ball.vy *= -1;
              break;
            }
          }
          if (bricks.every(b => b.hp <= 0)) { layer++; score += 150; fill(); serve(); }
        },
        draw(p) {
          p.clear();
          p.text(`${score} 分`, 16, 28, { size: 17, color: C.teal });
          p.text(`第 ${layer + 1} 層　球 ${'●'.repeat(lives)}`, W - 16, 28, { size: 14, align: 'right', color: C.dim });
          bricks.forEach(b => {
            if (b.hp <= 0) return;
            p.box(b.x, b.y, b.w, b.h, b.hp > 1 ? C.amber : `rgba(63,240,210,${0.5 + 0.2 * (b.y % 3)})`, 4);
          });
          p.box(px - 44, H - 34, 88, 11, C.amber, 6);
          p.dot(ball.x, ball.y, ball.r, '#fff');
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '球都掉光了', size: 18 }, { t: `${score} 分　清了 ${layer} 層`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 12 ── 節奏敲擊
  GAMES.push({
    id: 'rhythm', name: '心跳節拍', emoji: '🥁', tag: '節奏', medals: [700, 1500, 2600],
    desc: '跟著監控心跳的節奏敲，越準分數越高。',
    how: '音符落到判定線時按對應的鍵（D F J K）或點該軌道。Perfect 比 Good 多一倍分。',
    create(DF) {
      const LANES = 4, KEYS = ['d', 'f', 'j', 'k'], lw = 72, ox = (W - LANES * lw) / 2;
      const LINE = H - 58;
      const notes = []; let t = 0, score = 0, combo = 0, best = 0, over = false, judge = '', judgeT = 0, spawn = 0;
      const speed = 220 * DF.mul;
      const hitFx = Array(LANES).fill(0);
      return {
        score: () => score,
        key(e, down) {
          if (!down || over) return;
          const i = KEYS.indexOf(e.key.toLowerCase());
          if (i >= 0) this.tap(i);
        },
        pointer(x, y, type) { if (type === 'down' && !over) { const i = Math.floor((x - ox) / lw); if (i >= 0 && i < LANES) this.tap(i); } },
        tap(i) {
          hitFx[i] = 0.18;
          let bestN = null, bd = 999;
          for (const n of notes) {
            if (n.lane !== i || n.hit) continue;
            const d = Math.abs(n.y - LINE);
            if (d < bd) { bd = d; bestN = n; }
          }
          if (!bestN || bd > 46) { combo = 0; judge = 'Miss'; judgeT = 0.4; return; }
          bestN.hit = true;
          if (bd < 16) { score += 100 + combo * 4; judge = 'Perfect'; }
          else { score += 50 + combo * 2; judge = 'Good'; }
          combo++; best = Math.max(best, combo); judgeT = 0.4;
        },
        update(dt) {
          if (over) return;
          t += dt;
          spawn -= dt;
          if (spawn <= 0) { notes.push({ lane: ri(0, LANES - 1), y: 40, hit: false }); spawn = rnd(0.34, 0.62) / DF.mul; }
          notes.forEach(n => { n.y += speed * dt; });
          for (let i = notes.length - 1; i >= 0; i--) {
            if (notes[i].y > LINE + 48) { if (!notes[i].hit) combo = 0; notes.splice(i, 1); }
          }
          for (let i = 0; i < LANES; i++) if (hitFx[i] > 0) hitFx[i] -= dt;
          if (judgeT > 0) judgeT -= dt;
          if (t > 60) over = true;
        },
        draw(p, g) {
          p.clear();
          p.text(`${score} 分`, 16, 26, { size: 16, color: C.teal });
          p.text(`連擊 ${combo}（最高 ${best}）`, W - 16, 26, { size: 13, align: 'right', color: C.amber });
          for (let i = 0; i < LANES; i++) {
            p.box(ox + i * lw + 3, 40, lw - 6, LINE - 40 + 30, 'rgba(255,255,255,.04)', 7);
            if (hitFx[i] > 0) p.box(ox + i * lw + 3, LINE - 10, lw - 6, 34, `rgba(63,240,210,${hitFx[i] * 2})`, 7);
            p.text(KEYS[i].toUpperCase(), ox + i * lw + lw / 2, LINE + 28, { size: 13, align: 'center', color: C.dim });
          }
          g.strokeStyle = 'rgba(255,180,90,.8)'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(ox, LINE); g.lineTo(ox + LANES * lw, LINE); g.stroke();
          notes.forEach(n => { if (!n.hit) p.box(ox + n.lane * lw + 9, n.y - 9, lw - 18, 18, C.pink, 5); });
          if (judgeT > 0) p.text(judge, W / 2, LINE - 60, { size: 20, align: 'center', color: judge === 'Perfect' ? C.teal : judge === 'Good' ? C.amber : C.red });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '演奏結束', size: 18 }, { t: `${score} 分　最高連擊 ${best}`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 13 ── 色差辨識
  GAMES.push({
    id: 'color', name: '異常色塊', emoji: '🎨', tag: '觀察', medals: [8, 14, 20],
    desc: '一堆相同顏色的方塊裡，有一塊不一樣。找出來。',
    how: '點那個顏色不同的方塊。每答對一題格子變多、色差變小。答錯扣時間。',
    create(DF) {
      let level = 1, t = 45 / DF.mul, over = false, grid = [], n = 2, odd = 0, hue = 0;
      const build = () => {
        n = Math.min(8, 2 + Math.floor(level / 2));
        hue = ri(0, 359);
        odd = ri(0, n * n - 1);
        const delta = Math.max(4, 42 - level * 2.2) / DF.mul;
        grid = Array.from({ length: n * n }, (_, i) => i === odd
          ? `hsl(${hue} 62% ${52 + delta}%)` : `hsl(${hue} 62% 52%)`);
      };
      build();
      return {
        score: () => level - 1,
        update(dt) { if (over) return; t -= dt; if (t <= 0) { t = 0; over = true; } },
        pointer(x, y, type) {
          if (type !== 'down' || over) return;
          const size = Math.min(250, 250), ox = (W - size) / 2, oy = 64, cs = size / n;
          const c = Math.floor((x - ox) / cs), r = Math.floor((y - oy) / cs);
          if (c < 0 || r < 0 || c >= n || r >= n) return;
          if (r * n + c === odd) { level++; t = Math.min(45, t + 2.5); build(); }
          else t -= 3;
        },
        draw(p) {
          p.clear();
          p.text(`第 ${level} 題`, 16, 32, { size: 15, color: C.dim });
          p.text(`${t.toFixed(1)} 秒`, W - 16, 32, { size: 16, align: 'right', color: t < 8 ? C.red : C.dim });
          const size = 250, ox = (W - size) / 2, oy = 64, cs = size / n;
          grid.forEach((col, i) => {
            const c = i % n, r = Math.floor(i / n);
            p.box(ox + c * cs + 2, oy + r * cs + 2, cs - 4, cs - 4, col, 5);
          });
          p.text('找出顏色不一樣的那一塊', W / 2, H - 20, { size: 12, align: 'center', color: C.dim });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '時間到', size: 18 }, { t: `答對 ${level - 1} 題`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 14 ── 記憶序列
  GAMES.push({
    id: 'simon', name: '訊號序列', emoji: '🔆', tag: '記憶', medals: [5, 9, 14],
    desc: '記住燈號亮起的順序，照著按回去。',
    how: '看完序列後依序點亮同樣的燈。每過一關序列加長一個。',
    create(DF) {
      const COLORS = [C.teal, C.amber, C.pink, C.purple];
      const POS = [[W / 2 - 86, 120], [W / 2 + 6, 120], [W / 2 - 86, 212], [W / 2 + 6, 212]];
      const SZ = 80;
      let seq = [], step = 0, showing = true, idx = 0, timer = 0, lit = -1, over = false, level = 0;
      const grow = () => { seq.push(ri(0, 3)); showing = true; idx = 0; timer = 0.35; lit = -1; step = 0; level++; };
      grow();
      let flashT = 0;
      return {
        score: () => level - 1,
        update(dt) {
          if (over || !showing) return;
          timer -= dt;
          if (timer > 0) return;
          if (lit >= 0) { lit = -1; timer = 0.16 / DF.mul; if (idx >= seq.length) showing = false; }
          else { if (idx >= seq.length) { showing = false; return; } lit = seq[idx++]; timer = 0.46 / DF.mul; }
        },
        pointer(x, y, type) {
          if (type !== 'down' || showing || over) return;
          const i = POS.findIndex(([px, py]) => x > px && x < px + SZ && y > py && y < py + SZ);
          if (i < 0) return;
          lit = i; clearTimeout(flashT); flashT = setTimeout(() => { if (!showing) lit = -1; }, 140);
          if (seq[step] === i) { step++; if (step >= seq.length) grow(); }
          else over = true;
        },
        draw(p) {
          p.clear();
          p.text(`第 ${level} 關`, 16, 32, { size: 15, color: C.dim });
          p.text(showing ? '看好順序…' : `輪到你（${step}/${seq.length}）`, W - 16, 32, { size: 14, align: 'right', color: showing ? C.amber : C.teal });
          POS.forEach(([x, y], i) => {
            const on = lit === i;
            p.box(x, y, SZ, SZ, on ? COLORS[i] : `rgba(255,255,255,.07)`, 12);
            if (!on) p.ring(x + SZ / 2, y + SZ / 2, 16, COLORS[i] + '', 2);
          });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: '順序錯了', size: 18 }, { t: `撐到第 ${level} 關`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // 15 ── 掃雷
  GAMES.push({
    id: 'mine', name: '故障排查', emoji: '💣', tag: '推理', medals: [200, 500, 900],
    desc: '格子裡的數字代表周圍有幾個故障點，推理出安全的機櫃。',
    how: '左鍵開啟，右鍵插旗。踩到故障點就結束。',
    create(DF) {
      const N = DF.mul < 1 ? 8 : DF.mul > 1.2 ? 12 : 10;
      const MINES = Math.round(N * N * (DF.mul < 1 ? 0.12 : DF.mul > 1.2 ? 0.19 : 0.15));
      const cell = Math.floor(268 / N), ox = (W - N * cell) / 2, oy = 58;
      let mines = null, opened = [], flags = [], over = false, won = false, t = 0, score = 0;
      const idx = (r, c) => r * N + c;
      const around = (r, c) => {
        const o = [];
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && cc >= 0 && rr < N && cc < N) o.push([rr, cc]);
        }
        return o;
      };
      const plant = (sr, sc) => {
        mines = Array(N * N).fill(false);
        let put = 0;
        while (put < MINES) {
          const i = ri(0, N * N - 1);
          const r = Math.floor(i / N), c = i % N;
          if (mines[i] || (Math.abs(r - sr) <= 1 && Math.abs(c - sc) <= 1)) continue;
          mines[i] = true; put++;
        }
      };
      const count = (r, c) => around(r, c).filter(([rr, cc]) => mines[idx(rr, cc)]).length;
      const open = (r, c) => {
        const i = idx(r, c);
        if (opened[i] || flags[i]) return;
        opened[i] = true;
        if (mines[i]) { over = true; return; }
        score += 10;
        if (count(r, c) === 0) around(r, c).forEach(([rr, cc]) => open(rr, cc));
      };
      return {
        score: () => won ? score + Math.max(0, 600 - Math.floor(t) * 4) : score,
        update(dt) {
          if (over || won) return;
          t += dt;
          if (mines && opened.filter(Boolean).length === N * N - MINES) won = true;
        },
        pointer(x, y, type, btn) {
          if (type !== 'down' || over || won) return;
          const c = Math.floor((x - ox) / cell), r = Math.floor((y - oy) / cell);
          if (c < 0 || r < 0 || c >= N || r >= N) return;
          if (!mines) plant(r, c);
          if (btn === 2) { const i = idx(r, c); if (!opened[i]) flags[i] = !flags[i]; return; }
          open(r, c);
        },
        draw(p) {
          p.clear();
          p.text(`故障點 ${MINES}　旗 ${flags.filter(Boolean).length}`, 16, 30, { size: 14, color: C.dim });
          p.text(`${t.toFixed(0)} 秒`, W - 16, 30, { size: 14, align: 'right', color: C.dim });
          for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
            const i = idx(r, c), x = ox + c * cell, y = oy + r * cell;
            if (opened[i]) {
              p.box(x + 1, y + 1, cell - 2, cell - 2, mines[i] ? C.red : 'rgba(255,255,255,.12)', 3);
              const n = mines ? count(r, c) : 0;
              if (mines[i]) p.text('💥', x + cell / 2, y + cell / 2, { size: cell * 0.6, align: 'center' });
              else if (n) p.text(n, x + cell / 2, y + cell / 2, { size: cell * 0.56, align: 'center', color: [C.teal, C.teal, C.amber, C.amber, C.red, C.red, C.red, C.red, C.red][n] });
            } else {
              p.box(x + 1, y + 1, cell - 2, cell - 2, 'rgba(255,255,255,.055)', 3);
              if (flags[i]) p.text('🚩', x + cell / 2, y + cell / 2, { size: cell * 0.55, align: 'center' });
            }
          }
          p.text('左鍵開啟 · 右鍵插旗', W / 2, H - 16, { size: 11, align: 'center', color: C.dim });
          if (over || won) {
            p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14);
            p.center([{ t: won ? '全部排查完成！' : '踩到故障點了', size: 18 }, { t: `${this.score()} 分`, size: 15, color: C.teal }], H / 2 - 10);
          }
        },
        done: () => over || won
      };
    }
  });

  // 16 ── 推箱子
  GAMES.push({
    id: 'sokoban', name: '搬運機櫃', emoji: '📥', tag: '空間', medals: [1, 3, 5],
    desc: '把機櫃推到標示的位置上，推錯就要重來。',
    how: '方向鍵移動工程師，走到機櫃旁就會推動它。按 R 重來這一關。',
    create() {
      const LV = [
        ['#######', '#  .  #', '# $$  #', '#  @  #', '#  .  #', '#######'],
        ['########', '#  .   #', '# $##$ #', '#  @ . #', '#   #  #', '########'],
        ['########', '#. #   #', '#  $ $ #', '# #@#  #', '#   .  #', '#  #   #', '########'],
        // 每一關都用廣度優先搜尋驗證過有解（test-games.js 會再驗一次，改關卡時跑 npm test）
        ['########', '#   #  #', '# $  $ #', '#.#@ # #', '#. $   #', '#.   # #', '########'],
        ['#########', '#  .#.  #', '# $   $ #', '## #@# ##', '# $   $ #', '#  .#.  #', '#########']
      ];
      let li = 0, map = [], px = 0, py = 0, moves = 0, done = 0, over = false, msg = '';
      const load = () => {
        map = LV[li].map(r => r.split(''));
        map.forEach((row, y) => row.forEach((ch, x) => { if (ch === '@') { px = x; py = y; map[y][x] = ' '; } }));
        moves = 0;
      };
      load();
      const at = (x, y) => (map[y] && map[y][x]) || '#';
      const solved = () => map.every(row => !row.includes('.') || row.every(ch => ch !== '.'))
        && !map.some(r => r.includes('.'));
      const move = (dx, dy) => {
        if (over) return;
        const nx = px + dx, ny = py + dy, c = at(nx, ny);
        if (c === '#') return;
        if (c === '$' || c === '*') {
          const bx = nx + dx, by = ny + dy, b = at(bx, by);
          if (b === '#' || b === '$' || b === '*') return;
          map[ny][nx] = c === '*' ? '.' : ' ';
          map[by][bx] = b === '.' ? '*' : '$';
        }
        px = nx; py = ny; moves++;
        if (!map.some(r => r.includes('$'))) {         // 箱子都在定位上
          done++;
          if (li + 1 < LV.length) { li++; load(); msg = ''; }
          else { over = true; msg = '全部搬完了！'; }
        }
      };
      return {
        score: () => done,
        key(e, down) {
          if (!down) return;
          const k = e.key.toLowerCase();
          if (k === 'r') { load(); e.preventDefault(); return; }
          const m = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] }[k];
          if (m) { e.preventDefault(); move(m[0], m[1]); }
        },
        update() { },
        draw(p) {
          p.clear();
          const rows = map.length, cols = Math.max(...map.map(r => r.length));
          const cs = Math.min(42, Math.floor(250 / rows), Math.floor(330 / cols));
          const ox = (W - cols * cs) / 2, oy = 62;
          p.text(`第 ${li + 1} / ${LV.length} 關`, 16, 30, { size: 15, color: C.dim });
          p.text(`${moves} 步`, W - 16, 30, { size: 15, align: 'right', color: C.teal });
          map.forEach((row, y) => row.forEach((ch, x) => {
            const X = ox + x * cs, Y = oy + y * cs;
            if (ch === '#') p.box(X, Y, cs - 2, cs - 2, 'rgba(255,255,255,.14)', 4);
            else p.box(X, Y, cs - 2, cs - 2, 'rgba(255,255,255,.04)', 4);
            if (ch === '.') p.ring(X + cs / 2, Y + cs / 2, cs * 0.22, C.amber, 2);
            if (ch === '$') p.box(X + 4, Y + 4, cs - 10, cs - 10, C.blue, 4);
            if (ch === '*') p.box(X + 4, Y + 4, cs - 10, cs - 10, C.teal, 4);
          }));
          p.text('🧑‍🔧', ox + px * cs + cs / 2, oy + py * cs + cs / 2, { size: cs * 0.62, align: 'center' });
          p.text('方向鍵移動 · R 重來這關', W / 2, H - 16, { size: 11, align: 'center', color: C.dim });
          if (over) { p.box(40, H / 2 - 40, W - 80, 80, 'rgba(6,16,22,.92)', 14); p.center([{ t: msg, size: 18 }, { t: `完成 ${done} 關`, size: 15, color: C.teal }], H / 2 - 10); }
        },
        done: () => over
      };
    }
  });

  // =============================================================
  //  外殼：選單、畫布、計分、鍵盤滑鼠
  // =============================================================
  // 3D 街機房間（rooms/*.js）各自向 window.IslandRooms 登記遊戲定義；少一個檔案只是少一款遊戲
  (window.IslandRooms || []).forEach(d => GAMES.push(d));
  window.__ISLAND_GAMES = { GAMES, DIFFS, W, H };   // 給 test-games.js 用
  window.createIslandGames = function createIslandGames({ wrap, THREE, onOpen, onClose } = {}) {
    const root = document.createElement('div');
    root.className = 'isl-games';
    root.hidden = true;
    root.innerHTML = `
      <div class="ig-panel" role="dialog" aria-label="監控島小遊戲">
        <div class="ig-head">
          <strong class="ig-title">🎮 小遊戲</strong>
          <span class="ig-sub"></span>
          <button class="ig-back" hidden>← 回選單</button>
          <button class="ig-close" title="關閉（Esc）">✕</button>
        </div>
        <div class="ig-filters">
          <div class="ig-diffs" role="group" aria-label="難度"></div>
          <div class="ig-tags" role="group" aria-label="分類"></div>
        </div>
        <div class="ig-menu"></div>
        <div class="room-controls"><button class="room-pause"></button><strong class="room-status" aria-live="polite"></strong></div>
        <div class="ig-play" hidden>
          <div class="ig-bar">
            <span class="ig-name"></span>
            <span class="ig-score">0</span>
            <span class="ig-best"></span>
            <button class="ig-again">重玩</button>
          </div>
          <canvas class="ig-canvas" width="${W}" height="${H}" tabindex="0"></canvas>
          <p class="ig-how"></p><div class="radio"></div>
        </div>
      </div>`;
    (wrap || document.body).appendChild(root);

    const $ = s => root.querySelector(s);
    const menuEl = $('.ig-menu'), playEl = $('.ig-play'), canvas = $('.ig-canvas');
    const nameEl = $('.ig-name'), scoreEl = $('.ig-score'), bestEl = $('.ig-best'), howEl = $('.ig-how');
    const backBtn = $('.ig-back');
    const g = canvas.getContext('2d');
    const p = paint(g);

    const diffsEl = $('.ig-diffs'), tagsEl = $('.ig-tags'), subEl = $('.ig-sub');
    let diff = (() => {
      try { return DIFFS.find(d => d.id === localStorage.getItem('island-game-diff')) || DIFFS[1]; }
      catch { return DIFFS[1]; }
    })();
    let tagFilter = '全部';

    const library = GAMES.filter(d => d.mode !== '3d');
    const radio = $('.radio'), pause = $('.room-pause'), status = $('.room-status');
    let phase = '', previous = 0, attempts = 0, finishDelay = 0;
    function enterRoom(id) {
      const i = GAMES.findIndex(d => d.id === id && d.mode === '3d');
      if (i < 0) return;
      open = true; root.hidden = false;
      root.classList.add('in-room');
      root.dataset.roomTheme = id;
      onOpen?.();
      window.islandSound?.scene(id);
      window.islandSound?.controls(radio);
      start(i);
    }
    function setPhase(value) {
      cancelAnimationFrame(raf);
      phase = value;
      pause.textContent = ({ ready:'開始挑戰', playing:'暫停', paused:'繼續', over:'再來一局' })[value];
      if (phase === 'playing') {
        last = performance.now();
        stage().focus();
        raf = requestAnimationFrame(frame);
        window.islandSound?.cue('go');
      } else if (phase !== 'over') {
        game.cancel?.();
        pause.focus();
      }
      status.textContent = phase === 'paused' ? '已暫停' : phase === 'ready' ? def.desc : '';
    }
    pause.onclick = () => {
      if (phase === 'over') start(GAMES.indexOf(def));
      else setPhase(phase === 'playing' ? 'paused' : 'playing');
    };
    const pauseRoom = () => { if (open && phase === 'playing') setPhase('paused'); };
    window.addEventListener('blur', pauseRoom);
    document.addEventListener('visibilitychange', () => { if (document.hidden) pauseRoom(); });
    function progress(s,dt) {
      const info = game.report();
      if (info.attempts > attempts) {
        attempts = info.attempts;
        window.islandSound?.cue(s > previous ? 'hit' : 'miss');
        previous = s;
        scoreEl.animate([{transform:'scale(1.4)'},{transform:'scale(1)'}],250);
      }
      const goal = def.medals.find(n => n > s);
      const message = info.live + '  ·  ' + (goal ? '距下一枚獎牌 ' + (goal-s) + ' 分' : '🥇 金牌達成');
      if (status.textContent !== message) status.textContent = message;
      if (!game.done()) return;
      finishDelay += dt;
      if (finishDelay < .85) return;
      setPhase('over');
      const md = medalOf(def,s);
      status.textContent = (md ? md.icon + md.name : '挑戰結束') + '  ·  ' + s + ' 分  ·  ' + info.summary;
      window.islandSound?.cue(md ? 'win' : 'enter');
      pause.focus();
    }
    const TAGS = ['全部', ...new Set(library.map(g => g.tag))];
    diffsEl.innerHTML = DIFFS.map(d =>
      `<button data-diff="${d.id}" class="${d.id === diff.id ? 'on' : ''}">${d.name}</button>`).join('');
    tagsEl.innerHTML = TAGS.map(t =>
      `<button data-tag="${esc(t)}" class="${t === tagFilter ? 'on' : ''}">${esc(t)}</button>`).join('');

    function renderMenu() {
      const list = GAMES.map((g, i) => ({ g, i })).filter(({ g }) => g.mode !== '3d' && (tagFilter === '全部' || g.tag === tagFilter));
      subEl.textContent = `${library.length} 款 · ${diff.name} · 玩的時候島嶼會暫停`;
      menuEl.innerHTML = list.map(({ g, i }) => {
        const b = bestOf(g.id, diff.id);
        const md = b ? medalOf(g, b) : null;
        return `<button class="ig-card" data-i="${i}">
          <span class="ig-emoji">${g.emoji}</span>
          <span class="ig-cname">${esc(g.name)}</span>
          <span class="ig-tag">${esc(g.tag)}</span>
          <span class="ig-desc">${esc(g.desc)}</span>
          <span class="ig-rec">${b ? `${md ? md.icon + ' ' : ''}最高 ${b}` : '尚未挑戰'}</span>
        </button>`;
      }).join('') || '<p class="ig-empty">這個分類還沒有遊戲</p>';
    }
    const refreshBest = renderMenu;
    renderMenu();

    diffsEl.addEventListener('click', e => {
      const b = e.target.closest('[data-diff]'); if (!b) return;
      diff = DIFFS.find(d => d.id === b.dataset.diff) || DIFFS[1];
      try { localStorage.setItem('island-game-diff', diff.id); } catch { /* 忽略 */ }
      diffsEl.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.diff === diff.id));
      if (game && def) start(GAMES.indexOf(def)); else renderMenu();
    });
    tagsEl.addEventListener('click', e => {
      const b = e.target.closest('[data-tag]'); if (!b) return;
      tagFilter = b.dataset.tag;
      tagsEl.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.tag === tagFilter));
      renderMenu();
    });

    let game = null, def = null, raf = 0, last = 0, open = false, savedBest = 0;

    function sizeCanvas() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function frame(now) {
      if (!open || !game) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000 || 0, 0.05);
      last = now;
      if (session && phase !== 'playing') return;
      game.update(dt);
      if (session) game.render(); else game.draw(p, g);       // 3D 遊戲自己畫（mode: '3d'）
      const s = game.score();
      if (scoreEl.textContent !== String(s)) scoreEl.textContent = s;
      if (session) progress(s, dt);
      if (game.done && game.done() && s > savedBest) {
        savedBest = s;
        saveBest(session ? 'arcade2-'+def.id : def.id, diff.id, s);
        const md = medalOf(def, s);
        bestEl.textContent = `新紀錄 ${s}${md ? '　' + md.icon + md.name : ''}`;
        refreshBest();
      }
    }

    // ---- 3D 遊戲：每次開始都用一塊全新的畫布（WebGL context 釋放後，同一塊畫布不能再用） ----
    let session = null;
    const stage = () => (session ? session.canvas : canvas);
    function endSession() {
      if (session) { session.stop(); session = null; }
      canvas.style.display = '';
    }
    function makeCanvas3D() {
      const el = document.createElement('canvas');
      el.className = 'ig-canvas ig-canvas3d';
      el.width = W; el.height = H; el.tabIndex = 0;
      canvas.after(el);
      canvas.style.display = 'none';
      el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('pointerdown', e => {
        if (phase !== 'playing' || !e.isPrimary) return;
        el.focus();
        try { el.setPointerCapture(e.pointerId); } catch { /* 沒有這個指標就算了 */ }   // 在畫布外放開滑鼠也收得到 pointerup
        if (game && game.pointer) { const [x, y] = pos(e, el); game.pointer(x, y, 'down', e.button); }
      });
      el.addEventListener('pointermove', e => {
        if (phase !== 'playing' || !e.isPrimary) return;
        if (game && game.pointer) { const [x, y] = pos(e, el); game.pointer(x, y, 'move'); }
      });
      el.addEventListener('pointerup', e => {
        if (phase !== 'playing' || !e.isPrimary) return;
        if (game && game.pointer) { const [x, y] = pos(e, el); game.pointer(x, y, 'up', e.button); }
      });
      el.addEventListener('pointercancel', () => game?.cancel?.());
      return el;
    }

    function start(i) {
      endSession();
      def = GAMES[i];
      if (def.mode === '3d') {
        const G3 = window.IslandGames3D;
        const s = G3 && THREE ? G3.startGame3D({ def, DF: diff, THREE, makeCanvas: makeCanvas3D }) : { ok: false };
        if (!s.ok) {                                       // 沒有 WebGL：回選單並說明，不崩潰
          canvas.style.display = '';
          hide();
          window.alert('無法開啟 3D 房間，請確認 WebGL 可用。');
          subEl.textContent = '⚠️ 這台電腦無法使用 3D，請改玩其他遊戲';
          return;
        }
        session = s; game = s.game;
      } else game = def.create(diff);
      savedBest = bestOf(session ? 'arcade2-'+def.id : def.id, diff.id);
      nameEl.textContent = `${def.emoji} ${def.name}`;
      const m = def.medals || [];
      bestEl.textContent = (savedBest ? `最高 ${savedBest}　` : '')
        + (m.length ? `🥉${m[0]} 🥈${m[1]} 🥇${m[2]}` : '');
      howEl.textContent = def.how;
      menuEl.hidden = true; playEl.hidden = false; backBtn.hidden = false;
      scoreEl.textContent = '0';
      if (session) {
        previous = attempts = finishDelay = 0;
        $('.ig-title').textContent = def.emoji + ' ' + def.roomName;
        $('.ig-panel').setAttribute('aria-label',def.roomName);
        backBtn.hidden = true;
        game.render();
        setPhase('ready');
      } else stage().focus();
      last = performance.now();
      cancelAnimationFrame(raf);
      if (!session) raf = requestAnimationFrame(frame);
    }

    function toMenu() {
      cancelAnimationFrame(raf);
      endSession();
      game = null; def = null;
      menuEl.hidden = false; playEl.hidden = true; backBtn.hidden = true;
      refreshBest();
    }

    function show() {
      if (open) return;
      open = true; root.hidden = false;
      toMenu();
      onOpen && onOpen();
    }
    function hide() {
      if (!open) return;
      open = false; root.hidden = true;
      phase = '';
      root.classList.remove('in-room');
      delete root.dataset.roomTheme;
      $('.ig-title').textContent = '🎮 小遊戲';
      $('.ig-panel').setAttribute('aria-label','監控島小遊戲');
      cancelAnimationFrame(raf); endSession(); game = null;
      onClose && onClose();
    }

    // ---- 事件 ----
    menuEl.addEventListener('click', e => {
      const b = e.target.closest('.ig-card');
      if (b) start(Number(b.dataset.i));
    });
    backBtn.addEventListener('click', toMenu);
    $('.ig-close').addEventListener('click', hide);
    $('.ig-again').addEventListener('click', () => { if (def) start(GAMES.indexOf(def)); });

    const pos = (e, el = canvas) => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
    };
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      canvas.focus();
      if (game && game.pointer) { const [x, y] = pos(e); game.pointer(x, y, 'down', e.button); }
    });
    canvas.addEventListener('pointermove', e => {
      if (game && game.pointer) { const [x, y] = pos(e); game.pointer(x, y, 'move'); }
    });

    const onKey = (e, down) => {
      if (!open) return;
      if (down && e.key === 'Escape') { if (phase || !def) hide(); else toMenu(); return; }
      if (!game) return;
      if (session) {
        if (radio.contains(e.target) || e.target.tagName === 'BUTTON') {
          if (down && phase === 'paused' && e.key.toLowerCase() === 'p') pause.click();
          return;
        }
        if (down && !e.repeat && e.key.toLowerCase() === 'p') { pause.click(); return; }
        if (phase !== 'playing' || e.repeat) return;
        if (e.key.startsWith('Arrow')) e.preventDefault();
      }
      // 遊戲進行中，空白鍵／Enter 不該順便按下剛好有焦點的按鈕（例如「重玩」）
      const onButton = document.activeElement && document.activeElement.tagName === 'BUTTON' && root.contains(document.activeElement);
      if (onButton && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (down) stage().focus(); }
      if (game.key) game.key(e, down);
    };
    // 只在 window 掛一組監聽。以前面板和 window 各掛一組，焦點落在面板裡的按鈕時
    // 事件冒泡會讓兩邊都收到，一次按鍵被處理兩次（打字變兩個字、推箱子走兩格）。
    window.addEventListener('keydown', e => onKey(e, true));
    window.addEventListener('keyup', e => onKey(e, false));

    sizeCanvas();
    new ResizeObserver(sizeCanvas).observe(canvas);

    return { show, hide, enterRoom, toggle: () => (open ? hide() : show()), isOpen: () => open, count: library.length };
  };
})();
