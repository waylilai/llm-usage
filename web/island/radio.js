window.islandSound = (() => {
  // 內建離線曲目（CC0 1.0，各場景預設對應）
  const localTracks = {
    island:  { title: '青翠山丘', file: 'green-hills.mp3' },
    cafe:    { title: '魔法小鎮', file: 'magic-town.mp3' },
    office:  { title: '塗鴉時光', file: 'doodle-menu-like-song.mp3' },
    market:  { title: '夏日公園', file: 'summer-park-8bit-tune-loop.mp3' },
    airport: { title: '快樂旅程', file: 'happy-adventure-loop.mp3' },
    park:    { title: '旋轉樂園', file: 'carnival-rides.ogg' },
    batting: { title: '冒險時刻', file: 'adventure-time.mp3' },
    hoops:   { title: '八位元英雄', file: '8-bit-the-hero.ogg' },
    claw:    { title: '冬日糖果', file: 'happy-synths-loop-with-slight-christmas-feeling.ogg' }
  };

  // YouTube 當年度點播率最高之熱門無版權音樂（36 首 · NoCopyrightSounds 官方可嵌入曲目，依日均點播排序）
  const youtubeList = [
    ['yt-01', 'Cartoon, Jéja - On & On (feat. Daniel Levi)', 'K4DyBUG242c', 'Electronic Pop'],
    ['yt-02', 'Lost Sky - Fearless pt.II (feat. Chris Linton)', 'S19UcWdOA-I', 'Trap'],
    ['yt-03', 'Janji - Heroes Tonight (feat. Johnning)', '3nQNiWdeH2Q', 'Progressive House'],
    ['yt-04', 'Lost Sky - Dreams pt. II (feat. Sara Skinner)', 'L7kF4MXXCoA', 'Trap'],
    ['yt-05', 'Elektronomia - Sky High', 'TW9d8vYrVFQ', 'Progressive House'],
    ['yt-06', 'Warriyo - Mortals (feat. Laura Brehm)', 'yJg-Y5byMMw', 'Future Trap'],
    ['yt-07', 'Cartoon, Jéja - Why We Lose (feat. Coleman Trapp)', 'zyXmsVwZqX4', 'DnB'],
    ['yt-08', 'Different Heaven & EH!DE - My Heart', 'jK2aIUmmdP4', 'Drumstep'],
    ['yt-09', 'Disfigure - Blank', 'p7ZsBPK656s', 'Melodic Dubstep'],
    ['yt-10', 'DEAF KEV - Invincible', 'J2X5mJ3HDYE', 'Glitch Hop'],
    ['yt-11', 'Robin Hustin x TobiMorrow - Light It Up (feat. Jex)', 'bdE_SyHad90', 'Future Bounce'],
    ['yt-12', 'Syn Cole - Feel Good', 'q1ULJ92aldE', 'Future House'],
    ['yt-13', 'Julius Dreisig & Zeus X Crona - Invisible', 'QglaLzo_aPk', 'Trap'],
    ['yt-14', 'Jim Yosef & Anna Yvette - Linked', 'yHLtE1wFeRQ', 'House'],
    ['yt-15', 'Lost Sky - Where We Started (feat. Jex)', 'U9pGr6KMdyg', 'Melodic Dubstep'],
    ['yt-16', 'Spektrem - Shine', 'n4tK7LYFxI0', 'Progressive House'],
    ['yt-17', 'Jim Yosef - Firefly', 'x_OwcYTNbHs', 'Progressive House'],
    ['yt-18', 'Unknown Brain - Why Do I? (feat. Bri Tolani)', 'tcHJodG5hX8', 'Trap'],
    ['yt-19', 'Unknown Brain - Say Goodbye (ft. Marvin Divine)', 'rdD-DMTWqU4', 'Trap'],
    ['yt-20', 'Elektronomia - Energy', 'fzNMd3Tu1Zw', 'Progressive House'],
    ['yt-21', 'Jo Cohen & Sex Whales - We Are', 'C6IaUMAg3Dc', 'Future Bass'],
    ['yt-22', 'Cartoon, Jéja - C U Again (ft. Mikk Mäe) VIP', 'NJNp6DnAAIo', 'DnB'],
    ['yt-23', 'Culture Code - Make Me Move (feat. Karra)', 'vBGiFtb8Rpw', 'Dance Pop'],
    ['yt-24', 'Jim Yosef - Link', '9iHM6X6uUH8', 'House'],
    ['yt-25', 'Electro-Light - Symbolism', '__CRWE-L45k', 'Trap'],
    ['yt-26', "Lensko - Let's Go!", 'mSLuJYtl89Y', 'House'],
    ['yt-27', 'Ship Wrek & Zookeepers - Ark', '8xlDwukxjnA', 'Future Bass'],
    ['yt-28', 'Different Heaven - Nekozilla', '6FNHe3kf8_s', 'Electro'],
    ['yt-29', 'Elektronomia - Limitless', 'cNcy3J4x62M', 'Progressive House'],
    ['yt-30', 'Axol x Alex Skrindo - You', 'sA_p0rQtDXE', 'Electro House'],
    ['yt-31', 'Unknown Brain - Superhero (feat. Chris Linton)', 'LHvYrn3FAgI', 'Trap'],
    ['yt-32', 'Egzod & Maestro Chives - Royalty (ft. Neoni)', 'C5fLxtJH2Qs', 'Trap'],
    ['yt-33', 'Different Heaven - Safe And Sound', '13ARO0HDZsQ', 'House'],
    ['yt-34', 'Diviners - Savannah (feat. Philly K)', 'u1I9ITfzqFs', 'Tropical House'],
    ['yt-35', 'Unknown Brain - MATAFAKA (feat. Marvin Divine)', 'AlXfbVpDUdo', 'Trap'],
    ['yt-36', 'Prismo - Stronger', 'IIwiM777OzQ', 'Future Bass']
  ];

  const tracks = { ...localTracks };
  for (const [id, title, yt, genre] of youtubeList) {
    tracks[id] = { title, yt, genre };
  }
  const order = [...youtubeList.map(([id]) => id), ...Object.keys(localTracks)];

  const prefs = { track: '', music: 24, fx: 38, mute: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('island-radio'))); } catch {}
  if (prefs.track && !tracks[prefs.track]) prefs.track = '';

  const player = new Audio();
  player.loop = true;

  let scene = 'island', ctx, effects, unlocked = false;
  let ytApiState = 'idle'; // idle | loading | ready | error
  let ytPlayer = null, ytReady = false, ytLoadedId = '', ytWantId = '', ytStatus = '';
  let ytErrorStreak = 0;

  const currentId = () => (prefs.track && tracks[prefs.track]) ? prefs.track : (localTracks[scene] ? scene : 'island');
  const current = () => tracks[currentId()] || localTracks.island;

  function setStatus(text) {
    ytStatus = text;
    updateMeta();
  }

  function updateMeta() {
    const t = current();
    document.querySelectorAll('.radio-meta').forEach(el => {
      el.innerHTML = '';
      if (t.yt) {
        const tag = document.createElement('span');
        tag.textContent = ytStatus || (prefs.mute ? 'YouTube 串流（已靜音）' : 'YouTube 串流 · NCS');
        const link = document.createElement('a');
        link.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(t.yt);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'YouTube 原曲 ↗';
        el.append(tag, link);
      } else {
        el.textContent = '本地離線曲目 · CC0';
      }
    });
  }

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      ytApiState = 'ready';
      initYouTubePlayer();
      return;
    }
    if (ytApiState === 'loading') return;
    ytApiState = 'loading';
    setStatus('正在連線 YouTube 播放器…');
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') { try { prev(); } catch {} }
      ytApiState = 'ready';
      initYouTubePlayer();
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      ytApiState = 'error';
      setStatus('無法連線 YouTube，可切換本地離線曲目');
    };
    document.head.append(s);
  }

  function initYouTubePlayer() {
    if (ytPlayer || !(window.YT && window.YT.Player) || !document.body) return;
    let host = document.getElementById('islandYtHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'islandYtHost';
      host.setAttribute('aria-hidden', 'true');
      // 保留在視窗範圍內但極低透明度，避免瀏覽器將離螢幕 iframe 節流或擋自動播放
      host.style.cssText = 'position:fixed;right:0;bottom:0;width:200px;height:112px;opacity:0.001;pointer-events:none;z-index:-1;overflow:hidden;';
      const inner = document.createElement('div');
      inner.id = 'islandYtFrame';
      host.append(inner);
      document.body.append(host);
    }
    const vars = { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1 };
    try { if (/^https?:/.test(location.protocol)) vars.origin = location.origin; } catch {}
    ytPlayer = new window.YT.Player('islandYtFrame', {
      width: '200',
      height: '112',
      videoId: ytWantId || youtubeList[0][2],
      playerVars: vars,
      events: {
        onReady(e) {
          ytReady = true;
          ytLoadedId = ytWantId || youtubeList[0][2];
          try {
            const ifr = e?.target?.getIframe?.();
            if (ifr) ifr.referrerPolicy = 'strict-origin-when-cross-origin';
          } catch {}
          mix();
        },
        onStateChange(e) {
          const S = window.YT && window.YT.PlayerState;
          if (!S) return;
          if (e.data === S.PLAYING) {
            ytErrorStreak = 0;
            setStatus('YouTube 播放中 · NCS');
          } else if (e.data === S.BUFFERING) {
            setStatus('YouTube 緩衝中…');
          } else if (e.data === S.PAUSED) {
            setStatus(prefs.mute ? 'YouTube 串流（已靜音，取消靜音即可播放）' : 'YouTube 已暫停');
          } else if (e.data === S.ENDED) {
            nextYouTube();
          }
        },
        onError(e) {
          const code = e && e.data;
          const isIpHost = typeof location !== 'undefined' && location.hostname === '127.0.0.1';
          if (isIpHost && (code === 150 || code === 153 || code === 101)) {
            setStatus('127.0.0.1 會被 YouTube 限制嵌入，請重啟桌面程式並改用 localhost 開啟');
            return;
          }
          ytErrorStreak++;
          if (ytErrorStreak < 5) {
            setStatus(`此曲暫時無法播放（代碼 ${code || '?'}），自動切換下一首…`);
            nextYouTube();
          } else {
            setStatus(`YouTube 播放受限（代碼 ${code || '?'}），可點右側原曲連結或切換本地離線曲目`);
          }
        }
      }
    });
  }

  function pauseYouTube() {
    if (ytPlayer && ytReady) {
      try { ytPlayer.pauseVideo(); } catch {}
    }
  }

  function nextYouTube() {
    const cur = currentId();
    const idx = youtubeList.findIndex(([id]) => id === cur);
    prefs.track = youtubeList[(idx + 1) % youtubeList.length][0];
    save();
  }

  function mix() {
    // 預設靜音，且切到背景分頁時暫停配樂與提示音。
    const quiet = prefs.mute || document.hidden;
    if (effects) effects.gain.setTargetAtTime(quiet ? 0 : prefs.fx / 100, ctx.currentTime, .025);
    const t = current();
    player.volume = prefs.music / 100;

    if (quiet || !player.volume) {
      player.pause();
      pauseYouTube();
      if (t.yt) ytStatus = prefs.mute ? 'YouTube 串流（已靜音，取消靜音即可播放）' : 'YouTube 已暫停';
    } else if (t.yt) {
      player.pause();
      ytWantId = t.yt;
      if (!ytReady) {
        if (unlocked) loadYouTubeApi();
      } else {
        try {
          ytPlayer.unMute?.();
          ytPlayer.setVolume?.(prefs.music);
          if (ytLoadedId !== t.yt) {
            ytLoadedId = t.yt;
            ytPlayer.loadVideoById(t.yt);
          } else if (unlocked) {
            ytPlayer.playVideo();
          }
        } catch {}
      }
    } else {
      pauseYouTube();
      if (player.dataset.file !== t.file) {
        player.dataset.file = t.file;
        player.src = new URL('island/music/' + t.file, document.baseURI).href;
      }
      if (unlocked && player.paused) player.play().catch(() => {});
    }

    document.querySelectorAll('.radio select').forEach(select => {
      select.value = prefs.track;
      if (select.options[0]) select.options[0].text = '自動 · ' + (localTracks[scene] || localTracks.island).title;
    });
    const btn = document.querySelector('[data-act=next]');
    if (btn) btn.title = (prefs.mute ? '已靜音：' : '播放中：') + t.title + ' · 下一首';
    updateMeta();
  }

  function save() {
    if (!prefs.mute) unlock();
    mix();
    try { localStorage.setItem('island-radio', JSON.stringify(prefs)); } catch {}
  }

  function next() {
    const idx = order.indexOf(currentId());
    prefs.track = order[(idx + 1) % order.length];
    save();
  }

  function tone(out, midi, at, length, volume, type = 'sine') {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume, at + .014);
    env.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(env).connect(out);
    osc.start(at); osc.stop(at + length);
  }

  function unlock() {
    unlocked = true;
    if (prefs.mute) return;
    if (current().yt) mix();
    else if (player.paused) mix();
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      effects = ctx.createGain(); effects.connect(ctx.destination); mix();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  for (const event of ['pointerdown', 'keydown']) window.addEventListener(event, unlock, true);
  document.addEventListener('visibilitychange', mix);

  function cue(name) {
    if (!ctx || prefs.mute || !+prefs.fx || document.hidden) return;
    const seq = { enter: [72, 79], win: [72, 76, 79, 84], hit: [79, 84], miss: [62, 55], go: [67, 72], action: [60] }[name];
    seq?.forEach((n, i) => tone(effects, n, ctx.currentTime + i * .085, .28, .34, 'triangle'));
  }

  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function controls(el) {
    const ytOpts = youtubeList.map(([id, title, , genre], i) =>
      `<option value="${id}">${String(i + 1).padStart(2, '0')}. ${escHtml(title)} (${escHtml(genre)})</option>`
    ).join('');
    const localOpts = Object.entries(localTracks).map(([id, t]) =>
      `<option value="${id}">${escHtml(t.title)}</option>`
    ).join('');

    el.innerHTML =
      '<select aria-label="曲目">' +
        '<option value="">跟隨場景</option>' +
        `<optgroup label="🔥 YouTube 年度熱門無版權音樂（${youtubeList.length} 首 · NCS）">${ytOpts}</optgroup>` +
        `<optgroup label="🎵 內建離線曲目（${Object.keys(localTracks).length} 首 · CC0）">${localOpts}</optgroup>` +
      '</select>' +
      '<button type="button" class="next-track">⏭ 下一首</button>' +
      '<label>音樂 <input type="range" name="music"></label>' +
      '<label>音效 <input type="range" name="fx"></label>' +
      '<label><input type="checkbox"> 配樂與提示靜音</label>' +
      '<div class="radio-meta"></div>';

    const select = el.querySelector('select'), mute = el.querySelector('[type=checkbox]');
    el.querySelector('button').onclick = next;
    select.value = prefs.track;
    mute.checked = prefs.mute;
    el.querySelectorAll('[name]').forEach(x => x.value = prefs[x.name]);
    el.oninput = ({ target: x }) => {
      if (x === select) {
        prefs.track = x.value;
        // 主動挑選特定 YouTube 曲目時若仍在靜音狀態，維持使用者靜音偏好不強制出聲
      } else if (x === mute) {
        prefs.mute = x.checked;
      } else {
        prefs[x.name] = +x.value;
      }
      save();
    };
    el.onchange = e => { if (e.target.name === 'fx') cue('hit'); };
    if (select.options[0]) select.options[0].text = '自動 · ' + (localTracks[scene] || localTracks.island).title;
    updateMeta();
  }

  return {
    controls,
    next,
    cue,
    tracks: Object.freeze({ ...tracks }),
    youtubeTracks: Object.freeze(youtubeList.map(([id, title, yt, genre]) => Object.freeze({ id, title, yt, genre }))),
    scene(id) {
      scene = id;
      mix();
      cue('enter');
    }
  };
})();
