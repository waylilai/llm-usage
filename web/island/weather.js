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

  // 天氣等級參數表：細雨 / 小雨 / 大雨 / 暴雨 / 颱風 各自獨立的密度、雨絲長度、風斜角、速度、透明度與暗度
  // （保留 'rain' 作為 'light' 小雨的相容別名）
  const WEATHER_PROFILES = {
    clear:   { storm: 0,    cloudy: 0,    len: 0.48, slantX: 0.02, slantZ: 0.00, speed: 0.50, opacity: 0.00, box: 34, wind: 1.00, gustAmp: 0.00, ribbon: 0.00, lightning: false, boltRate: 1.0, color: 0xd8ecff },
    cloudy:  { storm: 0,    cloudy: 1,    len: 0.48, slantX: 0.02, slantZ: 0.00, speed: 0.50, opacity: 0.00, box: 34, wind: 1.25, gustAmp: 0.00, ribbon: 0.00, lightning: false, boltRate: 1.0, color: 0xd8ecff },
    drizzle: { storm: 0.18, cloudy: 0.24, len: 0.48, slantX: 0.03, slantZ: 0.01, speed: 0.46, opacity: 0.34, box: 30, wind: 1.15, gustAmp: 0.02, ribbon: 0.00, lightning: false, boltRate: 1.0, color: 0xd6e8f8 },
    light:   { storm: 0.38, cloudy: 0.42, len: 0.94, slantX: 0.16, slantZ: 0.04, speed: 0.78, opacity: 0.46, box: 29, wind: 1.55, gustAmp: 0.06, ribbon: 0.00, lightning: false, boltRate: 1.0, color: 0xd8ecff },
    heavy:   { storm: 0.68, cloudy: 0.55, len: 1.78, slantX: 0.48, slantZ: 0.12, speed: 1.24, opacity: 0.62, box: 27, wind: 2.40, gustAmp: 0.18, ribbon: 0.00, lightning: false, boltRate: 1.0, color: 0xd2e8ff },
    storm:   { storm: 1.00, cloudy: 0.00, len: 2.55, slantX: 1.05, slantZ: 0.26, speed: 1.65, opacity: 0.75, box: 24, wind: 3.80, gustAmp: 0.38, ribbon: 0.00, lightning: true,  boltRate: 1.0, color: 0xe2f0ff },
    typhoon: { storm: 1.00, cloudy: 0.60, len: 3.25, slantX: 2.65, slantZ: 0.75, speed: 2.15, opacity: 0.84, box: 23, wind: 6.50, gustAmp: 1.15, ribbon: 1.00, lightning: true,  boltRate: 1.6, color: 0xeaf5ff }
  };
  const RAIN_LEVELS = new Set(['drizzle', 'light', 'rain', 'heavy', 'storm', 'typhoon']);
  const profileOf = level => WEATHER_PROFILES[level === 'rain' ? 'light' : level] || WEATHER_PROFILES.clear;
  const isRainLevel = level => RAIN_LEVELS.has(level);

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
        const prof = profileOf(current);
        for (const k of ['cloudy', 'storm']) {
          const target = prof[k];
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
    const RAIN_MAX = 2000, HEIGHT = 26;
    const state = createWeatherState({ stableMs });
    const lightning = createLightning(rng);

    const group = new THREE.Group();
    // 使用正規化平面座標 u/v ∈ [-1, 1]，就能依雨勢等級平滑收放雨場涵蓋範圍（細雨稀疏、暴雨／颱風密集）
    const drops = Array.from({ length: RAIN_MAX }, (_, idx) => ({
      u: (rng() - 0.5) * 2, v: (rng() - 0.5) * 2, y: rng() * HEIGHT, v0: 21 + rng() * 10,
      ribbon: idx % 7 === 0, rScale: 0.75 + rng() * 0.65
    }));
    const rainPos = new Float32Array(RAIN_MAX * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.38, depthWrite: false });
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

    let mixNow = { cloudy: 0, storm: 0 }, count = 0, disposed = false, simTime = 0, lastColor = 0xd8ecff;
    const cur = { len: 0.34, slantX: 0.03, slantZ: 0.01, speed: 0.45, opacity: 0, box: 36, wind: 1, gustAmp: 0, ribbon: 0 };
    const pending = [];   // 還沒響的雷聲（剩餘秒數）
    const dimOf = m => 1 - 0.45 * m.storm - 0.15 * m.cloudy;
    const wrapUnit = v => ((((v + 1) % 2) + 2) % 2) - 1;

    return {
      rain,
      setLevel: (level, nowMs) => state.push(level, nowMs),
      tick(dt, night = 0, follow) {
        const prevCount = count;
        simTime += Math.max(0, dt);
        mixNow = state.mix(dt);
        const prof = profileOf(state.current());
        let flash = 0;
        if (prof.lightning) {
          const ev = lightning.tick(dt * prof.boltRate);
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

        // 平滑插值雨勢物理外型；從無雨剛起雨時直接對齊目標形狀，避免細雨第一幀閃出大雨雨絲
        const k = prevCount === 0 && prof.storm > 0 ? 1 : Math.min(1, Math.max(0, dt) * 1.8);
        const shape = prof.storm > 0 ? prof : null;
        if (shape) {
          cur.len += (shape.len - cur.len) * k;
          cur.slantX += (shape.slantX - cur.slantX) * k;
          cur.slantZ += (shape.slantZ - cur.slantZ) * k;
          cur.speed += (shape.speed - cur.speed) * k;
          cur.box += (shape.box - cur.box) * k;
          cur.gustAmp += (shape.gustAmp - cur.gustAmp) * k;
          cur.ribbon += (shape.ribbon - cur.ribbon) * k;
          if (shape.color !== lastColor) {
            lastColor = shape.color;
            if (rainMat.color && typeof rainMat.color.setHex === 'function') rainMat.color.setHex(shape.color);
          }
        }
        cur.opacity += (prof.opacity - cur.opacity) * k;
        cur.wind += (prof.wind - cur.wind) * Math.min(1, Math.max(0, dt) * 1.4);

        // 雨：室內場景不畫粒子（只靠變暗、閃電光與音效）
        count = Math.floor(RAIN_MAX * mixNow.storm);
        rain.visible = !indoor() && count > 0;
        bolt.visible = rain.visible && flash > 0.05;
        if (follow) group.position.set(follow.x, follow.y, follow.z);
        if (rain.visible) {
          // 陣風擺盪：細雨幾乎靜止，大雨／暴雨輕微陣風，颱風劇烈橫掃狂陣風
          const gust = cur.gustAmp * (0.65 * Math.sin(simTime * 1.9) + 0.35 * Math.sin(simTime * 4.3 + 1.1));
          const sx = cur.slantX + gust;
          const sz = cur.slantZ + gust * 0.25;
          const len = cur.len;
          const invLen = 1 / Math.max(0.25, len);
          const invBox = 1 / cur.box;
          const driftX = sx * invLen * invBox;
          const driftZ = sz * invLen * invBox;
          const rib = cur.ribbon;
          for (let i = 0; i < count; i++) {
            const d = drops[i];
            const vy = d.v0 * cur.speed;
            d.y -= vy * dt;
            if (d.y < 0) d.y += HEIGHT;
            if (sx !== 0) d.u = wrapUnit(d.u + vy * driftX * dt);
            if (sz !== 0) d.v = wrapUnit(d.v + vy * driftZ * dt);
            const x = d.u * cur.box, z = d.v * cur.box;
            const o = i * 6;
            rainPos[o] = x; rainPos[o + 1] = d.y; rainPos[o + 2] = z;
            if (rib > 0.15 && d.ribbon) {
              // 颱風特有：橫向高速吹拂的白色風切氣流雨帶，一眼就能與暴雨區分
              const wLen = (3.4 + 2.2 * d.rScale) * rib;
              rainPos[o + 3] = x + sx * 1.15 + wLen;
              rainPos[o + 4] = d.y - len * 0.28;
              rainPos[o + 5] = z + sz * 1.15 + wLen * 0.22;
            } else {
              rainPos[o + 3] = x + sx;
              rainPos[o + 4] = d.y - len;
              rainPos[o + 5] = z + sz;
            }
          }
          rainGeo.attributes.position.needsUpdate = true;
          rainGeo.setDrawRange(0, count * 2);
          const fadeIn = prof.storm > 0 ? Math.min(1, mixNow.storm / Math.max(0.05, prof.storm)) : mixNow.storm;
          rainMat.opacity = Math.max(0.06, cur.opacity * fadeIn);
        }
      },
      level: () => state.current(),
      active: () => state.current() !== 'clear' || mixNow.storm > 0 || mixNow.cloudy > 0,   // 還在變化中，畫面要持續更新
      dimFactor: () => dimOf(mixNow),
      stormMix: () => mixNow.storm,
      windFactor: () => cur.wind,
      rainCount: () => count,
      profile: () => profileOf(state.current()),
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

  window.IslandWeatherLogic = { WEATHER_PROFILES, isRainLevel, levelFromIslands, createWeatherState, createLightning, wantUmbrella, rainWalkMode, applyUmbrellas };
  window.createWeather = createWeather;
})();
