// =============================================================
//  天氣系統
//    純邏輯（沒有 THREE，可在 Node 測試）：window.IslandWeatherLogic
//      levelFromIslands  各島燈號 → 天氣等級
//      createWeatherState 狀態機：新等級要穩定一段時間才生效，並提供漸變比例
//      createLightning   閃電排程
//  畫面與音效在本檔後半與 weather-audio.js
// =============================================================
(function () {
  const clamp01 = v => Math.max(0, Math.min(1, v));

  // 最嚴重的燈號決定天氣：異常等級 → storm，黃燈 → cloudy，其餘（含 unknown／paused／off）→ clear
  function levelFromIslands(levels, abnormal = ['red']) {
    let cloudy = false;
    for (const lv of levels || []) {
      if (abnormal.includes(lv)) return 'storm';
      if (lv === 'yellow') cloudy = true;
    }
    return cloudy ? 'cloudy' : 'clear';
  }

  // 新等級連續維持 stableMs 才生效，避免燈號閃動讓天氣來回跳
  function createWeatherState({ stableMs = 5000 } = {}) {
    let current = 'clear', cand = null;
    const mixV = { cloudy: 0, storm: 0 };
    const RATE = 0.5;   // 每秒漸變量
    return {
      push(level, nowMs) {
        if (level === current) { cand = null; return; }
        if (!cand || cand.level !== level) { cand = { level, since: nowMs }; return; }
        if (nowMs - cand.since >= stableMs) { current = level; cand = null; }
      },
      current: () => current,
      mix(dt) {
        const step = RATE * Math.max(0, dt);
        for (const k of ['cloudy', 'storm']) {
          const target = current === 'rain' ? (k === 'storm' ? .48 : .65) : current === k ? 1 : 0;
          const d = target - mixV[k];
          mixV[k] = clamp01(Math.abs(d) <= step ? target : mixV[k] + Math.sign(d) * step);
        }
        return { cloudy: mixV.cloudy, storm: mixV.storm };
      }
    };
  }

  // 每 4–12 秒閃一次；雷聲比閃光晚 0.3–1.5 秒；閃光 0.35 秒內衰減
  function createLightning(rng = Math.random) {
    const FLASH_S = 0.35;
    const nextGap = () => 4 + rng() * 8;
    let t = 0, next = nextGap(), age = Infinity;
    return {
      tick(dt) {
        age += dt; t += dt;
        if (t < next) return null;
        t = 0; next = nextGap(); age = 0;
        return { thunderDelay: 0.3 + rng() * 1.2 };
      },
      flash: () => Math.max(0, 1 - age / FLASH_S)
    };
  }

  // ---------- 畫面：雨、閃電光、調暗 ----------
  // 光線每幀由本函式接手：記住「別人（日夜循環）最後一次寫入的值」當基準，
  // 乘上調暗係數後寫回；天氣結束時係數回到 1，基準值原樣還原。
  // 閃電只加在半球光上，而且加完不超過 dayMax（白天亮度），夜晚也不會閃到比白天亮。
  function createWeather({ THREE, scene, hemi, sun, audio, indoor = () => false, dayMax = Infinity, rng = Math.random, stableMs = 5000 }) {
    const RAIN_MAX = 2000, BOX = 40, HEIGHT = 30, LEN = 1.1, SLANT = 0.25;
    const state = createWeatherState({ stableMs });
    const lightning = createLightning(rng);

    const group = new THREE.Group();
    const drops = Array.from({ length: RAIN_MAX }, () => ({
      x: (rng() - 0.5) * BOX * 2, z: (rng() - 0.5) * BOX * 2, y: rng() * HEIGHT, v: 22 + rng() * 10
    }));
    const rainPos = new Float32Array(RAIN_MAX * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xb8c8e0, transparent: true, opacity: 0.45 });
    const rain = new THREE.LineSegments(rainGeo, rainMat);
    rain.visible = false; rain.frustumCulled = false;

    const boltPos = new Float32Array(8 * 3);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3));
    const boltMat = new THREE.LineBasicMaterial({ color: 0xf2f6ff, transparent: true, opacity: 0.95 });
    const bolt = new THREE.Line(boltGeo, boltMat);
    bolt.visible = false; bolt.frustumCulled = false;

    group.add(rain); group.add(bolt); scene.add(group);

    // 光：記基準，才能在日夜循環改值之後仍然正確還原
    const track = l => l && { l, base: l.intensity, written: l.intensity };
    const hemiT = track(hemi), sunT = track(sun);
    function writeLight(t, dim, boost) {
      if (!t) return;
      if (t.l.intensity !== t.written) t.base = t.l.intensity;
      const dimmed = t.base * dim;
      t.written = t.l.intensity = boost > 0 ? Math.max(dimmed, Math.min(dimmed + boost, dayMax)) : dimmed;
    }

    function strike(follow) {
            let x = (rng() - 0.5) * 50, z = (rng() - 0.5) * 50;   // 閃電在 group 內，group 已跟著鏡頭目標移動，這裡用相對座標
      for (let i = 0; i < 8; i++) {
        boltPos[i * 3] = x; boltPos[i * 3 + 1] = HEIGHT - i * (HEIGHT / 7); boltPos[i * 3 + 2] = z;
        x += (rng() - 0.5) * 4; z += (rng() - 0.5) * 4;
      }
      boltGeo.attributes.position.needsUpdate = true;
    }

    let mixNow = { cloudy: 0, storm: 0 }, count = 0, disposed = false;
    const pending = [];   // 還沒響的雷聲（剩餘秒數）
    const dimOf = m => 1 - 0.45 * m.storm - 0.15 * m.cloudy;

    return {
      rain,
      setLevel: (level, nowMs) => state.push(level, nowMs),
      tick(dt, night = 0, follow) {
        mixNow = state.mix(dt);
        const stormy = state.current() === 'storm';
        let flash = 0;
        if (stormy) {
          const ev = lightning.tick(dt);
          if (ev) { pending.push(ev.thunderDelay); strike(follow); }
          flash = lightning.flash();
        }
        for (let i = pending.length - 1; i >= 0; i--) {
          pending[i] -= dt;
          if (pending[i] <= 0) { pending.splice(i, 1); if (audio) audio.thunder(); }
        }
        if (audio) audio.setStorm(mixNow.storm > 0.25);

        const dim = dimOf(mixNow);
        writeLight(hemiT, dim, flash * (1.2 + night * 0.3));
        writeLight(sunT, dim, 0);

        // 雨：室內場景不畫粒子（只靠變暗、閃電光與音效）
        count = Math.floor(RAIN_MAX * mixNow.storm);
        rain.visible = !indoor() && count > 0;
        bolt.visible = rain.visible && flash > 0.05;
        if (follow) group.position.set(follow.x, follow.y, follow.z);
        if (rain.visible) {
          for (let i = 0; i < count; i++) {
            const d = drops[i];
            d.y -= d.v * dt; if (d.y < 0) d.y += HEIGHT;
            const o = i * 6;
            rainPos[o] = d.x; rainPos[o + 1] = d.y; rainPos[o + 2] = d.z;
            rainPos[o + 3] = d.x + SLANT; rainPos[o + 4] = d.y - LEN; rainPos[o + 5] = d.z;
          }
          rainGeo.attributes.position.needsUpdate = true;
          rainGeo.setDrawRange(0, count * 2);
          rainMat.opacity = 0.2 + 0.3 * mixNow.storm;
        }
      },
      level: () => state.current(),
      active: () => state.current() !== 'clear' || mixNow.storm > 0 || mixNow.cloudy > 0,   // 還在變化中，畫面要持續更新
      dimFactor: () => dimOf(mixNow),
      stormMix: () => mixNow.storm,
      rainCount: () => count,
      dispose() {
        if (disposed) return; disposed = true;
        scene.remove(group);
        rainGeo.dispose(); rainMat.dispose(); boltGeo.dispose(); boltMat.dispose();
      }
    };
  }

  // ---------- 居民：撐傘與走路（純邏輯，crew.js 呼叫） ----------
  // 只有「雷雨＋室外」才撐傘；室內場景沒有雨，居民不拿傘
  const wantUmbrella = w => !!(w && w.storm && w.outdoor);

  // 雷雨時，待在工作站的人要出來走路；其他模式（走動中、正在離開）不變
  const rainWalkMode = (w, mode, hasStation) => (wantUmbrella(w) && mode === 'work' && hasStation ? 'leaving' : mode);

  // 讓每位居民剛好有（或沒有）一把傘。makeUmbrella() 回傳 { dispose(), removeFromParent() }；
  // 已經有傘的不重複建立，所以可以每次天氣改變、有新居民時重複呼叫
  function applyUmbrellas(chars, want, makeUmbrella) {
    for (const c of chars) {
      if (want && !c.umbrella) c.umbrella = makeUmbrella(c);
      else if (!want && c.umbrella) { c.umbrella.removeFromParent(); c.umbrella.dispose(); c.umbrella = null; }
    }
  }

  window.IslandWeatherLogic = { levelFromIslands, createWeatherState, createLightning, wantUmbrella, rainWalkMode, applyUmbrellas };
  window.createWeather = createWeather;
})();
