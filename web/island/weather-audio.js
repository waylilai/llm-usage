// =============================================================
//  雷雨音效（Web Audio 合成，不需要音效檔）
//    雨聲：循環白噪音 → 帶通濾波 → 音量
//    雷聲：白噪音 → 低通濾波 → 指數衰減
//  瀏覽器規定要先有使用者點擊才能出聲，所以 AudioContext 等到 unlock() 才建立。
//  靜音設定存在 localStorage，重開仍記得。
// =============================================================
window.createWeatherAudio = function createWeatherAudio({ AudioContextCtor, storage } = {}) {
  const KEY = 'island-weather-muted';
  const VOLUME = 0.25;                    // 主音量：預設低音量
  const read = () => { try { return storage && storage.getItem(KEY) === '1'; } catch { return false; } };

  let muted = read(), wantStorm = false;
  let ctx = null, master = null, noise = null, rain = null;

  function makeNoise() {
    const len = ctx.sampleRate * 2;      // 2 秒噪音，循環使用
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startRain() {
    if (!ctx || rain) return;
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1400; band.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.6;
    src.connect(band); band.connect(g); g.connect(master);
    src.start();
    rain = { src, g };
  }
  function stopRain() {
    if (!rain) return;
    try { rain.src.stop(); } catch { /* 已停止 */ }
    rain.g.disconnect(); rain = null;
  }

  const applyVolume = () => { if (master) master.gain.value = muted ? 0 : VOLUME; };

  return {
    unlock() {
      if (ctx) { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); return; }
      if (!AudioContextCtor) return;
      ctx = new AudioContextCtor();
      master = ctx.createGain(); master.connect(ctx.destination);
      noise = makeNoise();
      applyVolume();
      if (wantStorm) startRain();
    },
    setStorm(on) {
      wantStorm = !!on;
      if (!ctx) return;
      if (wantStorm) startRain(); else stopRain();
    },
    thunder() {
      if (!ctx || muted) return;
      const src = ctx.createBufferSource(); src.buffer = noise;
      const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 220;
      const g = ctx.createGain();
      const t = ctx.currentTime;
      g.gain.setValueAtTime(1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
      src.connect(low); low.connect(g); g.connect(master);
      src.start(t); src.stop(t + 2.7);
    },
    setMuted(m) {
      muted = !!m;
      try { storage && storage.setItem(KEY, muted ? '1' : '0'); } catch { /* 忽略 */ }
      applyVolume();
    },
    isMuted: () => muted,
    pause() { if (ctx && ctx.suspend) ctx.suspend(); },
    resume() { if (ctx && ctx.resume) ctx.resume(); }   // 靜音時主音量已是 0；這裡一定要恢復，否則取消靜音後沒聲音
  };
};
