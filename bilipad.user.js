// ==UserScript==
// @name         BiliPad 橫屏全螢幕
// @namespace    bilipad
// @version      1.10.5
// @description  讓 iPad Safari 看 B站網頁版像用 App：全螢幕雙擊快轉／暫停、長按二倍速（彈幕同步加速）、點彈幕按讚／複製、搜尋重新排序（精選／近期熱門／往期熱門／一週內）、直播分頁、留言依熱門／最近排序、新影片不再自動靜音。
// @match        *://*.bilibili.com/*
// @match        *://bilibili.com/*
// @include      *://*.bilibili.com/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const AUTO_KEY = 'bilipad-auto-v13'; // 1.3 起預設關閉，舊設定不沿用
  const landscape = window.matchMedia('(orientation: landscape)');
  const $ = (s) => document.querySelector(s);
  const video = () => $('#bilibili-player video') || $('.bpx-player-video-wrap video');

  let auto = localStorage.getItem(AUTO_KEY) === 'on'; // 自動模式，預設關：新影片維持一般大小
  let userOverride = false; // 使用者手動切換過，就暫停自動，直到轉螢幕或換影片
  let expected = null;      // 腳本上次想要的狀態：true = 網頁全螢幕
  let lastClick = 0;
  let lastUrl = location.href;

  const mode = () => $('.bpx-player-container')?.dataset.screen; // normal / wide / web / full

  function clickWeb() {
    const b = $('.bpx-player-ctrl-web');
    if (!b) return false;
    lastClick = Date.now();
    b.click();
    return true;
  }

  // ---- 樣式 ----
  const style = document.createElement('style');
  style.textContent = `
    #bilipad-btn{position:fixed;right:10px;top:50%;transform:translateY(-50%);z-index:2147483647;
      width:44px;height:44px;border-radius:22px;border:none;background:rgba(0,0,0,.45);color:#fff;
      font:600 20px/44px -apple-system,sans-serif;text-align:center;opacity:.55;padding:0;
      -webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:manipulation}
    #bilipad-btn:active{opacity:.9}
    #bilipad-btn .dot{position:absolute;right:4px;top:4px;width:8px;height:8px;border-radius:4px;background:#00aeec}
    #bilipad-btn.off .dot{background:#888}
    #bilipad-toast{position:fixed;left:50%;bottom:80px;transform:translateX(-50%);z-index:2147483647;
      background:rgba(0,0,0,.75);color:#fff;padding:10px 16px;border-radius:10px;
      font:15px -apple-system,sans-serif;pointer-events:none;transition:opacity .3s}
    body:has(.bpx-player-container[data-screen="web"]){overflow:hidden}
    .bpx-player-video-area{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
    #bilipad-speed{position:absolute;left:50%;top:14%;transform:translateX(-50%);z-index:200;
      background:rgba(0,0,0,.6);color:#fff;padding:6px 14px;border-radius:16px;
      font:600 15px -apple-system,sans-serif;pointer-events:none;opacity:0;visibility:hidden}
    #bilipad-speed.on{opacity:1;visibility:visible}
    #bilipad-seek{position:absolute;top:50%;z-index:200;transform:translateY(-50%);width:120px;height:120px;border-radius:50%;
      background:rgba(0,0,0,.45);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
      font:600 15px -apple-system,sans-serif;pointer-events:none;opacity:0;transition:opacity .25s}
    #bilipad-seek b{font-size:26px;letter-spacing:-4px}
    .bpx-player-container.bilipad-noctl .bpx-player-control-wrap,
    .bpx-player-container.bilipad-noctl .bpx-player-top-wrap,
    .bpx-player-container.bilipad-noctl .bpx-player-sending-area{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
    #bilipad-seek.on{opacity:1;transition:none}
    #bilipad-seek.left{left:12%} #bilipad-seek.right{right:12%} #bilipad-seek.center{left:50%;margin-left:-60px}
    #bilipad-viewer{position:fixed;inset:0;z-index:2147483646;background:#000;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}
    #bilipad-viewer .bv-slide{flex:none;width:100vw;height:100%;scroll-snap-align:center;display:flex;align-items:center;justify-content:center;overflow:auto}
    #bilipad-viewer .bv-slide img{max-width:100%;max-height:100%;object-fit:contain;-webkit-touch-callout:default}
    #bilipad-viewer-bar{position:fixed;left:0;right:0;top:0;z-index:2147483647;display:flex;align-items:center;justify-content:space-between;
      padding:calc(env(safe-area-inset-top) + 12px) 16px 12px;background:linear-gradient(rgba(0,0,0,.6),transparent);color:#fff;font:15px -apple-system,sans-serif}
    #bilipad-viewer-bar button{border:none;background:rgba(255,255,255,.18);color:#fff;font:15px -apple-system,sans-serif;padding:8px 16px;border-radius:18px}
    .bilipad-warm .bpx-player-ctrl-playbackrate-result.bilipad-hide{font-size:0!important}
    .bilipad-warm .bpx-player-ctrl-playbackrate-result.bilipad-hide::after{content:"倍速";font-size:14px}
    #bilipad-menu{position:fixed;right:64px;top:50%;transform:translateY(-50%);z-index:2147483647;width:280px;
      background:rgba(30,30,30,.92);border-radius:14px;padding:6px 0;box-shadow:0 6px 24px rgba(0,0,0,.35);
      -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
    #bilipad-menu button{display:flex;justify-content:space-between;align-items:center;width:100%;border:none;background:none;
      color:#fff;font:15px -apple-system,sans-serif;padding:12px 16px;text-align:left;-webkit-tap-highlight-color:transparent}
    #bilipad-menu button b{font-weight:500;color:#00aeec}
    #bilipad-menu button:active{background:rgba(255,255,255,.08)}
    #bilipad-menu .close{justify-content:center;color:#00aeec;border-top:1px solid rgba(255,255,255,.12);margin-top:4px}
    .bili-danmaku-x-dm.bilipad-sel{animation-play-state:paused!important;z-index:150;
      outline:1.5px solid rgba(255,255,255,.9);outline-offset:3px;border-radius:6px;
      background:rgba(0,0,0,.35)}
    #bilipad-bubble{position:fixed;z-index:2147483647;display:flex;align-items:center;
      background:rgba(24,24,24,.86);border-radius:20px;padding:2px 4px;
      box-shadow:0 2px 10px rgba(0,0,0,.3);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
    #bilipad-bubble button{display:flex;align-items:center;gap:4px;border:none;background:none;color:#fff;
      font:500 13px -apple-system,sans-serif;padding:0 12px;height:40px;min-width:44px;justify-content:center;
      -webkit-tap-highlight-color:transparent}
    #bilipad-bubble button:active{opacity:.6}
    #bilipad-bubble button[disabled]{opacity:.45}
    #bilipad-bubble svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
    #bilipad-bubble .like.on{color:#fb7299}
    #bilipad-bubble .like.on svg{fill:currentColor}
    #bilipad-bubble .sep{width:1px;height:16px;background:rgba(255,255,255,.2)}
  `;
  document.head.appendChild(style);

  // ---- 提示訊息 ----
  let toastTimer;
  function toast(text) {
    let t = $('#bilipad-toast');
    if (!t) { t = document.createElement('div'); t.id = 'bilipad-toast'; }
    (document.fullscreenElement || document.webkitFullscreenElement || document.body).appendChild(t);
    t.textContent = text;
    t.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.opacity = '0'; }, 1800);
  }

  // ---- 浮動按鈕：點一下切換全螢幕，長按開設定 ----
  const btn = document.createElement('button');
  btn.id = 'bilipad-btn';
  btn.innerHTML = '⛶<span class="dot"></span>';
  btn.setAttribute('aria-label', '切換網頁全螢幕（長按開設定）');
  btn.style.display = 'none';
  const refreshBtn = () => btn.classList.toggle('off', !auto);
  refreshBtn();

  let pressTimer, longPressed = false;
  btn.addEventListener('touchstart', () => {
    longPressed = false;
    pressTimer = setTimeout(() => { longPressed = true; openMenu(); }, 600);
  }, { passive: true });
  btn.addEventListener('touchend', () => clearTimeout(pressTimer), { passive: true });
  btn.addEventListener('touchmove', () => clearTimeout(pressTimer), { passive: true });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (longPressed) { longPressed = false; return; }
    const m = mode();
    if (!m) return;
    if (m === 'full') { document.exitFullscreen?.(); return; }
    clickWeb();
    userOverride = true; // 手動決定，先不自動切回去
    expected = null;
  });
  document.body.appendChild(btn);

  // ---- 設定選單（長按 ⛶） ----
  // 二倍速模式：
  //   warm   平常就用 1.0001 倍播放（看不出差別），Safari 的變速處理一直開著，切到 2 倍只是改數字，不用重新啟動 → 最不卡
  //   direct 直接 1 倍 ↔ 2 倍
  //   pitch  2 倍時不保留音調（聲音會變尖，但 Safari 不用做音調處理）
  const FAST_KEY = 'bilipad-fastmode', DEBUG_KEY = 'bilipad-debug';
  const FAST_MODES = { warm: 'A 預熱（建議）', direct: 'B 直接切換', pitch: 'C 不保留音調' };
  let fastMode = FAST_MODES[localStorage.getItem(FAST_KEY)] ? localStorage.getItem(FAST_KEY) : 'warm';
  let debug = localStorage.getItem(DEBUG_KEY) === 'on';

  function openMenu() {
    $('#bilipad-menu')?.remove();
    const m = document.createElement('div');
    m.id = 'bilipad-menu';
    const row = (label, value, onTap) => {
      const b = document.createElement('button');
      b.innerHTML = `<span>${label}</span><b>${value()}</b>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); b.querySelector('b').textContent = value(); });
      m.appendChild(b);
    };
    row('橫拿自動全螢幕', () => (auto ? '開' : '關'), () => {
      auto = !auto; localStorage.setItem(AUTO_KEY, auto ? 'on' : 'off');
      userOverride = false; expected = null; refreshBtn(); tick();
    });
    row('長按二倍速模式', () => FAST_MODES[fastMode], () => {
      const keys = Object.keys(FAST_MODES);
      fastMode = keys[(keys.indexOf(fastMode) + 1) % keys.length];
      localStorage.setItem(FAST_KEY, fastMode);
      warmVideo(true);
    });
    row('搜尋時預設顯示「精選」', () => (pickDefault ? '開' : '關'), () => { pickDefault = !pickDefault; localStorage.setItem(PICK_KEY, pickDefault ? 'on' : 'off'); });
    row('放開時顯示卡頓測量', () => (debug ? '開' : '關'), () => { debug = !debug; localStorage.setItem(DEBUG_KEY, debug ? 'on' : 'off'); });
    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '完成';
    close.addEventListener('click', (e) => { e.stopPropagation(); m.remove(); });
    m.appendChild(close);
    (document.fullscreenElement || document.webkitFullscreenElement || document.body).appendChild(m);
  }

  // 預熱：只在「正常 1 倍」時改成 1.0001；你自己在播放器選了其他倍速就不動
  const WARM = 1.0001;
  function warmVideo(force) {
    const v = video();
    if (!v || (touch && touch.fast)) return;
    const on = fastMode === 'warm';
    $('.bpx-player-container')?.classList.toggle('bilipad-warm', on);
    if (on && v.playbackRate === 1) v.playbackRate = WARM;
    else if (!on && force && v.playbackRate === WARM) v.playbackRate = 1;
  }

  // ---- 橫拿自動網頁全螢幕 ----
  function tick() {
    if (location.href !== lastUrl) { // 換集、換影片
      lastUrl = location.href;
      userOverride = false;
      expected = null;
    }
    const m = mode();
    btn.style.display = m ? '' : 'none'; // 首頁、搜尋頁這些沒有播放器的地方就不顯示按鈕
    watchVideo();
    liveTab();
    commentTick();
    ctlTick();
    warmVideo();
    const lab = $('.bpx-player-ctrl-playbackrate-result'); // 預熱的 1.0001 倍在按鈕上照樣顯示「倍速」
    if (lab && !(touch && touch.fast)) lab.classList.toggle('bilipad-hide', video()?.playbackRate === WARM);
    speedBadge();
    if (!m || m === 'full') return; // 播放器還沒好，或使用者在用系統全螢幕
    const busy = Date.now() - lastClick < 1500;

    // 腳本沒動作，狀態卻變了 → 使用者自己按了播放器按鈕
    if (expected !== null && !busy && (m === 'web') !== expected) {
      userOverride = true;
      expected = null;
    }
    if (!auto || userOverride || busy) return;

    const want = landscape.matches;
    if ((m === 'web') !== want) clickWeb();
    expected = want;
  }

  // ---- 新影片不要自動靜音 ----
  // Safari 不准有聲音的影片自己播放，B站就先把影片設成 muted 再播。
  // 你自己按靜音時 B站是把音量調成 0、不會設 muted，所以只取消「muted 但音量不是 0」的情況。
  const isAutoMuted = (v) => v && v.muted && v.volume > 0;

  let unmuteBlocked = false; // Safari 拒絕過一次，就等你下次碰螢幕再試，避免一直重試

  function unmuteNow() { // 只在你碰螢幕的當下呼叫，Safari 才會放行
    unmuteBlocked = false;
    const v = video();
    if (!isAutoMuted(v)) return;
    // 要透過播放器自己的開關取消，否則播放器內部還記著「靜音」，會再把它設回去
    try { if (window.player?.setMuted) window.player.setMuted(false); } catch (_) {}
    if (v.muted) v.muted = false;
  }

  let watched = null;
  function watchVideo() {
    const v = video();
    if (!v || v === watched) return;
    watched = v;
    let trying = false;
    const tryUnmute = () => {
      if (trying || unmuteBlocked || !isAutoMuted(v)) return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return; // 還沒碰過頁面，Safari 一定不准
      trying = true;
      const wasPlaying = !v.paused;
      try { if (window.player?.setMuted) window.player.setMuted(false); } catch (_) {}
      v.muted = false;
      setTimeout(() => { // Safari 不准的話會把影片停掉，那就先恢復靜音播放，等你下次碰螢幕
        if (wasPlaying && v.paused && !v.ended) {
          unmuteBlocked = true;
          v.muted = true;
          v.play().catch(() => {});
        }
        trying = false;
      }, 400);
    };
    v.addEventListener('playing', tryUnmute);
    v.addEventListener('volumechange', () => setTimeout(tryUnmute, 50));
    tryUnmute();
  }

  // ---- 觸控：長按二倍速、點彈幕 ----
  const SPEED = 2;
  let touch = null;          // { x, y, timer, fast, prevRate }
  let swallowClickUntil = 0; // 吃掉長按或點彈幕之後跟著來的 click，避免播放器暫停

  // 倍速標籤先建好藏著，長按時只切換顯示，不在播放中插入新元素（插元素會讓 Safari 重排畫面）
  function speedBadge() {
    const area = $('.bpx-player-video-area');
    if (!area) return null;
    let b = $('#bilipad-speed');
    if (!b || b.parentElement !== area) {
      b?.remove();
      b = document.createElement('div');
      b.id = 'bilipad-speed';
      b.textContent = `▶▶ ${SPEED} 倍速中`;
      area.appendChild(b);
    }
    return b;
  }

  // 卡頓測量：用 requestVideoFrameCallback 看畫面多久沒更新
  let measure = null;
  function startMeasure(v, label) {
    if (!debug || !v.requestVideoFrameCallback) return;
    const m = { label, maxGap: 0, waits: 0, last: 0, until: performance.now() + 1200 };
    const onWait = () => m.waits++;
    v.addEventListener('waiting', onWait);
    const cb = (now) => {
      if (m.last) m.maxGap = Math.max(m.maxGap, now - m.last);
      m.last = now;
      if (now < m.until) v.requestVideoFrameCallback(cb);
      else { v.removeEventListener('waiting', onWait); toast(`${m.label}：畫面最久停 ${Math.round(m.maxGap)}ms${m.waits ? `，緩衝 ${m.waits} 次` : ''}（${FAST_MODES[fastMode]}）`); }
    };
    v.requestVideoFrameCallback(cb);
    measure = m;
  }

  function setRate(v, r) {
    if (fastMode === 'pitch') {
      const keep = r === 1 || r === WARM;
      if ('preservesPitch' in v) v.preservesPitch = keep;
      if ('webkitPreservesPitch' in v) v.webkitPreservesPitch = keep;
    }
    if (v.playbackRate !== r) v.playbackRate = r;
  }

  function startFast() {
    const v = video();
    if (!v || v.paused || !touch) return;
    touch.fast = true;
    touch.prevRate = v.playbackRate;
    startMeasure(v, '加速');
    setRate(v, SPEED); // 只改一次速度，不經過播放器（播放器的 API 會連改兩次）
    speedBadge()?.classList.add('on');
    $('.bpx-player-ctrl-playbackrate-result')?.classList.remove('bilipad-hide');
    // 彈幕加速放到下一格畫面再做，不要跟影片變速擠在同一格
    requestAnimationFrame(() => { fastDm = SPEED; syncDanmakuSpeed(); });
  }
  function stopFast() {
    const v = video();
    if (v && touch && touch.fast) {
      startMeasure(v, '恢復');
      let back = touch.prevRate || 1;
      if (fastMode === 'warm' && back === 1) back = WARM;
      setRate(v, back);
    }
    $('#bilipad-speed')?.classList.remove('on');
    if (fastDm !== 1) requestAnimationFrame(() => { fastDm = 1; syncDanmakuSpeed(); });
  }

  // 彈幕是用 CSS 動畫在跑，跟影片速度無關，要自己把動畫一起加速
  let fastDm = 1, dmLoop = 0;
  function syncDanmakuSpeed() {
    const apply = () => {
      for (const el of document.querySelectorAll('.bili-danmaku-x-dm')) {
        for (const a of el.getAnimations()) if (a.playbackRate !== fastDm) a.playbackRate = fastDm;
      }
    };
    apply();
    clearInterval(dmLoop);
    if (fastDm !== 1) dmLoop = setInterval(apply, 150); // 加速期間新冒出來的彈幕也要跟上（不用每一格畫面都檢查，比較不吃效能）
  }

  function danmakuAt(x, y) {
    const pad = 10; // 手指比滑鼠粗，判定範圍放寬一點
    let best = null;
    for (const el of document.querySelectorAll('.bili-danmaku-x-dm')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !dmText(el)) continue;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) {
        const d = Math.abs(y - (r.top + r.height / 2));
        if (!best || d < best.d) best = { el, r, d };
      }
    }
    return best;
  }

  // ---- 全螢幕手勢：點兩下右邊 +5 秒、左邊 -5 秒（之後連續點會一直跳），中間點兩下暫停／播放 ----
  const SEEK_STEP = 5;
  const gestureOn = () => { const m = mode(); return m === 'full' || m === 'web'; };
  let tapSeq = null; // { t, zone, chain, total }
  function tapZone(x) {
    const r = $('.bpx-player-video-area')?.getBoundingClientRect();
    if (!r || !r.width) return 'center';
    const f = (x - r.left) / r.width;
    return f < 0.35 ? 'left' : f > 0.65 ? 'right' : 'center';
  }
  function seekHint(zone, text, icon) {
    const area = $('.bpx-player-video-area');
    if (!area) return;
    let h = $('#bilipad-seek');
    if (!h || h.parentElement !== area) { h?.remove(); h = document.createElement('div'); h.id = 'bilipad-seek'; area.appendChild(h); }
    h.className = zone + ' on';
    h.innerHTML = `<b>${icon}</b><span>${text}</span>`;
    clearTimeout(h._t);
    h._t = setTimeout(() => h.classList.remove('on'), 650);
  }
  // 設定播放或暫停；過一下再檢查一次，播放器若又自己切回去就改回來
  let playTimers = [];
  function setPlaying(want) {
    playTimers.forEach(clearTimeout); // 取消上一個手勢還沒跑完的檢查，免得跳轉後馬上暫停又被恢復播放
    const apply = () => {
      const v = video();
      if (!v || v.paused === !want) return;
      const p = window.player;
      try { want ? (p?.play ? p.play() : v.play()) : (p?.pause ? p.pause() : v.pause()); } catch (_) { want ? v.play()?.catch?.(() => {}) : v.pause(); }
    };
    apply();
    playTimers = [setTimeout(apply, 250), setTimeout(apply, 700)];
  }
  function seekBy(zone) {
    const v = video();
    if (!v) return;
    const d = zone === 'right' ? SEEK_STEP : -SEEK_STEP;
    const t = Math.max(0, Math.min((v.duration || Infinity) - 0.5, v.currentTime + d));
    try { if (window.player?.seek) window.player.seek(t); else v.currentTime = t; } catch (_) { v.currentTime = t; }
    tapSeq.total += d;
    seekHint(zone, `${Math.abs(tapSeq.total)} 秒`, d > 0 ? '▶▶' : '◀◀');
    setPlaying(tapSeq.playing); // 原本在播就繼續播；原本暫停才維持暫停
  }
  function togglePause(wasPlaying) { // 依「點下去之前」的狀態切換：在播 → 暫停，暫停 → 播放
    setPlaying(!wasPlaying); // 不顯示提示圖示
  }
  // 回傳 true = 這一下是手勢（點兩下或連續跳轉），不要再當成單點
  function fsTap(x, y, playing) {
    const now = Date.now(), zone = tapZone(x), p = tapSeq;
    if (p && p.chain && zone === p.zone && zone !== 'center' && now - p.t < 800) { p.t = now; seekBy(zone); return true; }
    if (p && !p.chain && now - p.t < 350 && zone === p.zone) {
      hideBubble();
      if (zone === 'center') { tapSeq = null; togglePause(p.playing); }
      else { tapSeq = { t: now, zone, chain: true, total: 0, playing: p.playing }; seekBy(zone); }
      return true;
    }
    tapSeq = { t: now, zone, chain: false, total: 0, playing };
    return false;
  }
  // ---- 全螢幕控制列：播放中點一下收起、3 秒沒動也收起；只有暫停時才會出來 ----
  let ctlShown = true, ctlTimer = 0, ctlWasPaused = null, ctlActive = false;
  function ctlHideLater(ms = 3000) { clearTimeout(ctlTimer); ctlTimer = setTimeout(() => { ctlShown = false; ctlTick(); }, ms); }
  function ctlTick() {
    const c = $('.bpx-player-container'), v = video();
    const on = gestureOn() && !!c && !!v;
    if (v && !v.__bpCtl) { v.__bpCtl = true; v.addEventListener('play', ctlTick); v.addEventListener('pause', ctlTick); } // 暫停／播放時馬上反應
    if (!on) { if (ctlActive) { c?.classList.remove('bilipad-noctl'); ctlActive = false; ctlWasPaused = null; clearTimeout(ctlTimer); } return; }
    if (!ctlActive) { ctlActive = true; ctlShown = true; ctlWasPaused = v.paused; if (!v.paused) ctlHideLater(); } // 剛進全螢幕先顯示一下
    if (v.paused !== ctlWasPaused) { // 暫停 → 出來；繼續播放 → 收起
      ctlWasPaused = v.paused;
      clearTimeout(ctlTimer);
      ctlShown = v.paused;
    }
    c.classList.toggle('bilipad-noctl', !v.paused && !ctlShown);
  }
  function ctlTapHide() { if (ctlShown && !video()?.paused) { ctlShown = false; clearTimeout(ctlTimer); ctlTick(); } }

  window.addEventListener('touchstart', (e) => {
    unmuteNow();
    if ($('#bilipad-menu') && !e.target.closest?.('#bilipad-menu, #bilipad-btn')) $('#bilipad-menu').remove();
    if ($('#bilipad-bubble') && !e.target.closest?.('#bilipad-bubble')) hideBubble();
    if (e.touches.length !== 1 || !e.target.closest?.('.bpx-player-video-area')) return;
    if (e.target.closest('.bpx-player-control-wrap, .bpx-player-sending-area, .bpx-player-top-wrap, #bilipad-btn')) {
      if (ctlActive && ctlShown && !video()?.paused) ctlHideLater(); // 正在按控制列，晚點再收
      return;
    }
    const t = e.touches[0];
    touch = { x: t.clientX, y: t.clientY, fast: false, prevRate: 1, playing: !(video()?.paused ?? true) };
    touch.timer = setTimeout(startFast, 450);
    if (gestureOn()) e.stopPropagation(); // 全螢幕時播放器自己的觸控處理（點一下／兩下暫停）不要收到
  }, { capture: true, passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!touch || touch.fast) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 12) { clearTimeout(touch.timer); touch = null; }
  }, { capture: true, passive: true });

  window.addEventListener('touchend', (e) => {
    unmuteNow();
    if (!touch) return;
    clearTimeout(touch.timer);
    if (touch.fast) {
      stopFast();
      swallowClickUntil = Date.now() + 500;
      e.preventDefault();
    } else if (gestureOn()) {
      // 全螢幕：點兩下左右跳 5 秒、中間暫停；點一下收起控制列，不會暫停
      swallowClickUntil = Date.now() + 500;
      e.preventDefault();
      e.stopPropagation();
      if (!fsTap(touch.x, touch.y, touch.playing)) {
        const hit = danmakuAt(touch.x, touch.y);
        if (hit) showBubble(hit);
        else ctlTapHide();
      }
    } else {
      const hit = danmakuAt(touch.x, touch.y);
      if (hit) {
        swallowClickUntil = Date.now() + 500;
        e.preventDefault();
        showBubble(hit);
      }
    }
    touch = null;
  }, { capture: true, passive: false });

  window.addEventListener('touchcancel', () => {
    if (!touch) return;
    clearTimeout(touch.timer);
    stopFast();
    touch = null;
  }, { capture: true });

  window.addEventListener('click', unmuteNow, { capture: true });

  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
    window.addEventListener(type, (e) => {
      if (e.pointerType === 'mouse' || !gestureOn() || !e.target.closest?.('.bpx-player-video-area')) return;
      if (e.target.closest('.bpx-player-control-wrap, .bpx-player-sending-area, #bilipad-btn')) return;
      if (type.startsWith('mouse') && !e.isTrusted) return;
      e.stopPropagation();
    }, { capture: true });
  }

  for (const type of ['click', 'dblclick', 'contextmenu']) {
    window.addEventListener(type, (e) => {
      if (Date.now() < swallowClickUntil && e.target.closest?.('.bpx-player-video-area')) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, { capture: true });
  }

  // ---- 彈幕資料：讀播放器自己載入的完整彈幕（protobuf） ----
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  // 「+1」這類合併彈幕會多出圖示文字，只取彈幕本身的字
  const dmText = (el) => norm(el.querySelector('.bili-danmaku-x-high-text')?.textContent ?? el.textContent);

  function parseSeg(buf) {
    const b = new Uint8Array(buf);
    const td = new TextDecoder();
    let p = 0;
    const varint = () => { let r = 0, s = 1, x; do { x = b[p++]; r += (x & 127) * s; s *= 128; } while (x & 128 && p < b.length); return r; };
    const skip = (wt) => {
      if (wt === 0) varint();
      else if (wt === 1) p += 8;
      else if (wt === 2) { const l = varint(); p += l; } // 先讀長度再移動位置
      else if (wt === 5) p += 4;
      else p = b.length;
    };
    const str = () => { const l = varint(); const s = td.decode(b.subarray(p, p + l)); p += l; return s; };
    const out = [];
    while (p < b.length) {
      const key = varint(), f = Math.floor(key / 8), wt = key & 7;
      if (f === 1 && wt === 2) {
        const len = varint();
        const end = p + len;
        const dm = {};
        while (p < end) {
          const k = varint(), ff = Math.floor(k / 8), w = k & 7;
          if (ff === 2 && w === 0) dm.t = varint() / 1000;
          else if (ff === 7 && w === 2) dm.text = norm(str());
          else if (ff === 12 && w === 2) dm.id = str();
          else skip(w);
        }
        p = end;
        if (dm.id) out.push(dm);
      } else skip(wt);
    }
    return out;
  }

  const segCache = new Map(); // seg 網址 -> Promise<[{t, text, id}]>
  const listCache = new Map(); // oid -> Promise<[...]>（備用）

  function oidOf(url) { try { return new URL(url).searchParams.get('oid'); } catch (_) { return null; } }

  // 網頁的請求紀錄預設只留約 250 筆，B站頁面很快就塞滿，之後的彈幕請求就查不到了 → 調大
  try { performance.setResourceTimingBufferSize?.(20000); } catch (_) {}
  performance.addEventListener?.('resourcetimingbufferfull', () => { try { performance.clearResourceTimings(); } catch (_) {} });

  function currentOid() {
    // 先問播放器現在播的是哪一集（換影片、換分P 都會跟著變）
    try { const c = window.player?.getManifest?.()?.cid; if (c) return String(c); } catch (_) {}
    const segs = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('seg.so'));
    for (let i = segs.length - 1; i >= 0; i--) { const o = oidOf(segs[i]); if (o) return o; }
    const st = window.__INITIAL_STATE__;
    return String(st?.videoData?.cid ?? st?.epInfo?.cid ?? st?.cid ?? '');
  }

  async function danmakuFor(oid) {
    // 彈幕每 6 分鐘一段；自己抓現在這段（快到段落開頭時連前一段），不靠請求紀錄
    const t = video()?.currentTime ?? 0, idx = Math.floor(t / 360) + 1;
    const own = [idx, ...(t % 360 < 45 && idx > 1 ? [idx - 1] : [])]
      .map((i) => `https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=${oid}&segment_index=${i}`);
    const segUrls = [...new Set([...own, ...performance.getEntriesByType('resource').map((r) => r.name)
      .filter((n) => n.includes('seg.so') && oidOf(n) === oid)])];
    const lists = await Promise.all(segUrls.map((u) => {
      if (!segCache.has(u)) {
        segCache.set(u, fetch(u, { credentials: 'include' }).then((r) => r.arrayBuffer()).then(parseSeg)
          .catch(() => { segCache.delete(u); return []; }));
      }
      return segCache.get(u);
    }));
    // 兩種來源合併：protobuf 分段資料最完整，XML 介面偶爾會有分段裡沒有的
    if (!listCache.has(oid)) {
        listCache.set(oid, fetch(`https://api.bilibili.com/x/v1/dm/list.so?oid=${oid}`, { credentials: 'include' })
          .then((r) => r.text())
          .then((xml) => [...new DOMParser().parseFromString(xml, 'text/xml').querySelectorAll('d')].map((d) => {
            const p = (d.getAttribute('p') || '').split(',');
            return { t: parseFloat(p[0]), id: p[7], text: norm(d.textContent) };
          }))
          .catch(() => { listCache.delete(oid); return []; }));
    }
    const merged = new Map();
    for (const d of [...lists.flat(), ...(await listCache.get(oid))]) if (d.id && !merged.has(d.id)) merged.set(d.id, d);
    return [...merged.values()];
  }

  async function findDmid(text) {
    const oid = currentOid();
    if (!oid) return null;
    const list = await danmakuFor(oid);
    const now = video()?.currentTime ?? 0;
    const score = (d) => {
      const gap = now - d.t; // 彈幕出現後通常 4~12 秒還在畫面上
      if (gap < -5 || gap > 40) return Infinity;
      return Math.abs(gap - 4);
    };
    let best = null, bestScore = Infinity;
    for (const exact of [true, false]) { // 先找完全相同的字，找不到再放寬
      for (const d of list) {
        if (!d.text) continue;
        if (exact ? d.text !== text : !(d.text.includes(text) || text.includes(d.text))) continue;
        const s = score(d);
        if (s < bestScore) { best = d; bestScore = s; }
      }
      if (best) break;
    }
    return best ? { oid, dmid: best.id } : null;
  }

  // ---- 按讚 ----
  const csrf = () => (document.cookie.match(/(?:^|;\s*)bili_jct=([^;]+)/) || [])[1] || '';

  async function likeState(oid, dmid) {
    try {
      const j = await fetch(`https://api.bilibili.com/x/v2/dm/thumbup/stats?oid=${oid}&ids=${dmid}`, { credentials: 'include' }).then((r) => r.json());
      const d = j?.data?.[dmid];
      return d ? { likes: d.likes || 0, liked: d.user_like === 1 } : null;
    } catch (_) { return null; }
  }

  async function toggleLike(oid, dmid, liked) {
    if (!csrf()) { toast('要先在網頁版登入 B站才能按讚'); return null; }
    // 跟 B站播放器自己按讚時送的一樣：/x/v2/dm/thumbup/add
    const body = new URLSearchParams({ op: liked ? '2' : '1', dmid, oid, platform: 'web_player', csrf: csrf() });
    try {
      const r = await fetch('https://api.bilibili.com/x/v2/dm/thumbup/add', { method: 'POST', credentials: 'include', body });
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch (_) { /* 不是 JSON */ }
      if (j && j.code === 0) return !liked;
      toast('按讚失敗：' + (j ? (j.message || j.code) : 'HTTP ' + r.status));
    } catch (_) { toast('按讚失敗，請檢查網路'); }
    return null;
  }

  // ---- 點彈幕的選單（App 風格：彈幕停住、下方小膠囊） ----
  const ICON_LIKE = '<svg viewBox="0 0 24 24"><path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3zm0 0 4.2-6.3a1.6 1.6 0 0 1 2.9 1.1L13.5 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"/></svg>';
  const ICON_COPY = '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';

  let bubbleTimer, selected = null;
  function hideBubble() {
    $('#bilipad-bubble')?.remove();
    clearTimeout(bubbleTimer);
    if (selected) { selected.classList.remove('bilipad-sel'); selected = null; }
  }

  function placeBubble(box, r) {
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), innerWidth - bw - 8);
    let top = r.bottom + 8;
    if (top + bh > innerHeight - 8) top = r.top - bh - 8;
    box.style.left = left + 'px';
    box.style.top = Math.max(8, top) + 'px';
  }

  function showBubble(hit) {
    hideBubble();
    const text = dmText(hit.el);
    selected = hit.el;
    selected.classList.add('bilipad-sel'); // 彈幕停住

    const box = document.createElement('div');
    box.id = 'bilipad-bubble';
    const likeBtn = document.createElement('button');
    likeBtn.className = 'like';
    likeBtn.disabled = true;
    likeBtn.innerHTML = ICON_LIKE + '<span></span>';
    likeBtn.setAttribute('aria-label', '按讚');
    const sep = document.createElement('div');
    sep.className = 'sep';
    const copyBtn = document.createElement('button');
    copyBtn.innerHTML = ICON_COPY;
    copyBtn.setAttribute('aria-label', '複製彈幕');
    box.append(likeBtn, sep, copyBtn);
    // 系統全螢幕時只有全螢幕的元素看得到，要放進它裡面
    (document.fullscreenElement || document.webkitFullscreenElement || document.body).appendChild(box);
    placeBubble(box, selected.getBoundingClientRect());

    const keepOpen = () => { clearTimeout(bubbleTimer); bubbleTimer = setTimeout(hideBubble, 4000); };
    keepOpen();

    copyBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      try { await navigator.clipboard.writeText(text); toast('已複製：' + text); } catch (_) { toast('複製失敗'); }
      hideBubble();
    });

    let info = null, liked = false;
    const render = (likes) => {
      likeBtn.classList.toggle('on', liked);
      likeBtn.querySelector('span').textContent = likes ? String(likes) : '';
    };
    findDmid(text).then(async (found) => {
      if (!found) { likeBtn.querySelector('span').textContent = '找不到'; return; }
      info = found;
      const s = await likeState(found.oid, found.dmid);
      liked = !!s?.liked;
      render(s?.likes);
      likeBtn.disabled = false;
    });
    likeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!info) return;
      keepOpen();
      likeBtn.disabled = true;
      const r = await toggleLike(info.oid, info.dmid, liked);
      if (r !== null) {
        liked = r;
        const s = await likeState(info.oid, info.dmid);
        render(s?.likes);
        toast(liked ? '已按讚' : '已取消讚');
      }
      likeBtn.disabled = false;
    });
  }

  // ---- 搜尋結果：自訂分頁「精選」（重新排序影片）與「直播」（依觀看人數） ----
  const SEARCH_CSS = `
    body[data-bilipad-tab] .search-content--gray{display:none!important}
    body[data-bilipad-tab] .vui_tabs--nav-item-active:not(.bilipad-tab) .vui_tabs--nav-text{color:#61666d!important}
    body[data-bilipad-tab] .vui_tabs--nav-slider{display:none!important}
    body[data-bilipad-tab="pick"] #bilipad-pick-tab .vui_tabs--nav-text,
    body[data-bilipad-tab="live"] #bilipad-live-tab .vui_tabs--nav-text{color:#00aeec!important}
    .bilipad-tab .vui_tabs--nav-link{position:relative}
    body[data-bilipad-tab="pick"] #bilipad-pick-tab .vui_tabs--nav-link::after,
    body[data-bilipad-tab="live"] #bilipad-live-tab .vui_tabs--nav-link::after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;border-radius:2px;background:#00aeec}
    .bp-panel{display:none;max-width:1200px;margin:0 auto;padding:16px 24px 40px;box-sizing:border-box}
    body[data-bilipad-tab="pick"] #bilipad-pick-panel, body[data-bilipad-tab="live"] #bilipad-live-panel{display:block}
    .bp-panel .bl-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:14px;color:#61666d;font-size:13px}
    .bp-panel .bl-sorts{display:flex;gap:8px;flex-wrap:wrap}
    .bp-panel .bl-sorts button{border:none;background:#f1f2f3;color:#61666d;font:13px -apple-system,sans-serif;padding:6px 14px;border-radius:16px;-webkit-tap-highlight-color:transparent}
    .bp-panel .bl-sorts button.on{background:#dff6fd;color:#00aeec;font-weight:500}
    .bp-panel .bl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:20px 16px}
    .bp-panel a{color:inherit;text-decoration:none;display:block}
    .bp-panel .bl-cover{position:relative;aspect-ratio:16/9;border-radius:6px;overflow:hidden;background:#e3e5e7}
    .bp-panel .bl-cover img{width:100%;height:100%;object-fit:cover;display:block}
    .bp-panel .bl-cover::after{content:"";position:absolute;left:0;right:0;bottom:0;height:40%;background:linear-gradient(transparent,rgba(0,0,0,.6))}
    .bp-panel .bl-badge{position:absolute;left:8px;top:8px;z-index:1;background:#ff6699;color:#fff;font-size:12px;line-height:18px;padding:0 6px;border-radius:4px}
    .bp-panel .bl-badge.hot{background:#ff7f24}
    .bp-panel .bl-badge.big{background:#00aeec}
    .bp-panel .bl-rank{position:absolute;right:8px;top:8px;z-index:1;background:rgba(0,0,0,.5);color:#fff;font-size:12px;line-height:18px;padding:0 6px;border-radius:4px}
    .bp-panel .bl-stats{position:absolute;left:8px;right:8px;bottom:6px;z-index:1;color:#fff;font-size:13px;display:flex;justify-content:space-between;gap:6px}
    .bp-panel .bl-stats span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bp-panel .bl-title{margin-top:8px;font-size:14px;line-height:22px;font-weight:500;color:#18191c;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .bp-panel .bl-title em{font-style:normal;color:#f25d8e}
    .bp-panel .bl-up{margin-top:4px;display:flex;align-items:center;gap:6px;font-size:13px;color:#9499a0;white-space:nowrap;overflow:hidden}
    .bp-panel .bl-up img{width:20px;height:20px;border-radius:50%}
    .bp-panel .bl-msg{padding:60px 0;text-align:center;color:#9499a0;font-size:14px}
  `;
  const PICK_KEY = 'bilipad-pick-default';
  let pickDefault = localStorage.getItem(PICK_KEY) !== 'off'; // 搜尋時預設顯示「精選」
  let searchCssAdded = false, searchKw = null;
  const kwNow = () => new URLSearchParams(location.search).get('keyword') || '';
  const fmtNum = (n) => n >= 1e8 ? (n / 1e8).toFixed(1).replace(/\.0$/, '') + '億' : n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + '萬' : String(n);
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const keepEm = (t) => esc(t).replace(/&lt;em class=&quot;keyword&quot;&gt;/g, '<em>').replace(/&lt;\/em&gt;/g, '</em>');
  const https = (u) => (u || '').replace(/^\/\//, 'https://').replace(/^http:/, 'https:');
  const plain = (t) => String(t || '').replace(/<[^>]+>/g, '').toLowerCase().replace(/\s+/g, '');
  const setTab = (t) => { if (t) document.body.dataset.bilipadTab = t; else delete document.body.dataset.bilipadTab; };
  const curTab = () => document.body.dataset.bilipadTab || null;

  async function searchApi(type, kw, order, page, extra = '') {
    const url = `https://api.bilibili.com/x/web-interface/search/type?search_type=${type}&keyword=${encodeURIComponent(kw)}&page=${page}${order ? '&order=' + order : ''}${extra}`;
    const j = await (await fetch(url, { credentials: 'include' })).json();
    if (j.code !== 0) throw new Error(j.message || String(j.code));
    return j.data;
  }

  // ---- 精選：自己重新排序 ----
  // 抓幾種排序的結果合在一起（綜合、最多播放、最多收藏、最新），再用自己的分數排：
  //   總播放（log）＋ 每天平均播放（log，代表「最近火不火」）＋ 關鍵字在標題的加分 ＋ 互動率小加分
  //   播放很少的影片（< 2000）扣分，所以「很新但只有幾十幾百播放」會沉下去
  const PICK_SOURCES = [['totalrank', [1, 2, 3]], ['click', [1, 2]], ['stow', [1]], ['pubdate', [1, 2]]];
  const RECENT_DAYS = 45; // 「近期」的範圍
  // 抓一批搜尋結果放進 pool（同一支影片只留一份）；一次兩個請求，避免太快被 B站擋
  async function fetchJobs(kw, pool, jobs, base = false) {
    let ok = 0, lastErr = null;
    for (let i = 0; i < jobs.length; i += 2) {
      const res = await Promise.allSettled(jobs.slice(i, i + 2).map(([o, p, extra]) => searchApi('video', kw, o, p, extra).then((d) => [o, p, d])));
      for (const r of res) {
        if (r.status !== 'fulfilled') { lastErr = r.reason; continue; }
        ok++;
        const [o, p, d] = r.value;
        (d.result || []).forEach((v, idx) => {
          if (v.type !== 'video' || !v.bvid) return;
          const prev = pool.get(v.bvid) || { v };
          if (base) prev.base = true; // 「精選」只用這批，分支多抓的不影響它
          if (o === 'totalrank') prev.relRank = Math.min(prev.relRank ?? 999, (p - 1) * 20 + idx); // B站自己的相關度排名
          pool.set(v.bvid, prev);
        });
      }
    }
    return { ok, lastErr };
  }
  // 兩個分支各自多抓的資料
  function branchJobs(kind) {
    const now = Math.floor(Date.now() / 1000), cut = now - RECENT_DAYS * 86400;
    if (kind === 'recent') { // 近 45 天內最多播放／最相關的
      const R = `&pubtime_begin_s=${cut}&pubtime_end_s=${now}`;
      return [['click', 1, R], ['click', 2, R], ['totalrank', 1, R], ['totalrank', 2, R]];
    }
    if (kind === 'week') { // 一週內
      const W = `&pubtime_begin_s=${now - 7 * 86400}&pubtime_end_s=${now}`;
      return [['click', 1, W], ['click', 2, W], ['click', 3, W], ['totalrank', 1, W], ['totalrank', 2, W]];
    }
    // 往期熱門：不限時間，多抓「最多播放」和較舊的熱門影片
    const P = `&pubtime_begin_s=1&pubtime_end_s=${cut}`;
    return [['click', 1, ''], ['click', 2, ''], ['click', 3, ''], ['click', 4, ''], ['click', 1, P], ['click', 2, P]];
  }

  async function fetchPick(kw, pool = new Map()) {
    const jobs = [];
    PICK_SOURCES.forEach(([order, pages]) => pages.forEach((p) => jobs.push([order, p, ''])));
    const { ok, lastErr } = await fetchJobs(kw, pool, jobs, true);
    // 「綜合」頁上方的 UP主卡片（例如官方帳號）裡的影片不在一般搜尋結果裡，另外抓
    try {
      const j = await (await fetch(`https://api.bilibili.com/x/web-interface/search/all/v2?keyword=${encodeURIComponent(kw)}&page=1`, { credentials: 'include' })).json();
      for (const card of j.data?.result || []) {
        if (card.result_type !== 'bili_user') continue;
        for (const u of card.data || []) for (const r of u.res || []) {
          if (!r.bvid || pool.has(r.bvid)) continue;
          pool.set(r.bvid, { upCard: true, base: true, v: { type: 'video', bvid: r.bvid, title: r.title, pubdate: r.pubdate, pic: r.pic, play: r.play,
            video_review: r.dm, favorites: r.fav, like: 0, duration: r.duration, author: u.uname, hit_columns: ['author'] } });
        }
      }
    } catch (_) {}
    if (!ok) throw lastErr || new Error('搜尋失敗');
    return pool;
  }

  const scoreVideo = (kw) => (item) => {
    const v = item.v;
    const play = Math.max(0, Number(v.play) || 0);
    const ageDays = Math.max(0.05, (Date.now() / 1000 - (v.pubdate || 0)) / 86400);
    const perDay = play / (ageDays + 1);
    const hits = v.hit_columns || [];
    const k = plain(kw);
    // 關鍵字出現在標題最可靠；只有「標籤」符合的常常是不相關的熱門影片，給低分
    let rel = 0.25;
    if (k && plain(v.title).includes(k)) rel = 1;
    else if (hits.includes('title')) rel = 0.9;
    else if (item.upCard) rel = 0.85; // 搜尋到的 UP主（多半是官方）自己的影片
    else if (hits.includes('author')) rel = 0.5;
    else if (hits.includes('description')) rel = 0.45;
    else if (hits.includes('tag')) rel = 0.35;
    if (item.relRank != null) rel += 0.12 * (1 - Math.min(item.relRank, 60) / 60); // B站覺得相關的再加一點
    const engage = play ? Math.min(((Number(v.like) || 0) + 2 * (Number(v.favorites) || 0)) / play, 0.15) : 0;
    const penalty = play < 500 ? 1.2 : play < 2000 ? 0.5 : 0;
    // 近期熱門分數：每天平均播放（只算 45 天內的影片）
    const trend = ageDays <= 45 ? Math.log10(perDay + 1) + 2.6 * rel + 4 * engage - penalty : -Infinity;
    // 長青分數：總播放數
    const ever = Math.log10(play + 1) + 2.6 * rel + 4 * engage - penalty;
    const score = 0.5 * Math.log10(play + 1) + 0.8 * Math.log10(perDay + 1) + 2.6 * rel + 4 * engage - penalty;
    const chip = ageDays <= 14 && perDay >= 2000 ? ['hot', '近期熱門'] : play >= 1e6 ? ['big', '百萬播放'] : play >= 1e5 ? ['big', '高播放'] : null;
    return { v, play, ageDays, perDay, rel, score, trend, ever, chip, base: !!item.base };
  };

  // 綜合熱度：「近期熱門」和「播放數本來就高」兩條清單輪流各放一支，兩種好影片都會排在前面
  function interleave(list) {
    const trend = list.filter((x) => x.trend > -Infinity && x.perDay >= 300 && x.rel >= 0.45).sort((a, b) => b.trend - a.trend);
    const ever = list.filter((x) => x.rel >= 0.45 && x.play >= 2000).sort((a, b) => b.ever - a.ever);
    const out = [], seen = new Set();
    const push = (x) => { if (x && !seen.has(x.v.bvid)) { seen.add(x.v.bvid); out.push(x); return true; } return false; };
    let i = 0, j = 0;
    while (i < trend.length || j < ever.length) {
      while (i < trend.length && !push(trend[i++]));
      while (j < ever.length && !push(ever[j++]));
    }
    list.slice().sort((a, b) => b.score - a.score).forEach(push); // 剩下的（不太相關、播放很少）放最後
    return out;
  }
  // 精選：上面的交錯排法。近期熱門：45 天內，依每天平均播放。往期熱門：不限時間，依總播放。一週內：7 天內，依播放。
  const PICK_SORTS = {
    score: ['精選', '近期熱門與往期熱門交錯', (list) => interleave(list.filter((x) => x.base))],
    recent: ['近期熱門', `近 ${RECENT_DAYS} 天內，依每天平均播放`, (list) => list
      .filter((x) => x.ageDays <= RECENT_DAYS && x.rel >= 0.45 && x.play >= 1000).sort((a, b) => b.trend - a.trend)],
    past: ['往期熱門', '不限時間，依總播放', (list) => list
      .filter((x) => x.rel >= 0.45 && x.play >= 2000).sort((a, b) => b.play - a.play)],
    week: ['一週內', '7 天內發布，依播放數', (list) => list
      .filter((x) => x.ageDays <= 7 && x.rel >= 0.45).sort((a, b) => b.play - a.play)],
  };
  let pickSort = 'score';
  let pickState = null; // { kw, pool, loaded: Set(分支) }
  const scoredList = () => [...pickState.pool.values()].map(scoreVideo(pickState.kw));

  function ago(days, ts) {
    if (days < 1 / 24) return '剛剛';
    if (days < 1) return Math.floor(days * 24) + '小時前';
    if (days < 30) return Math.floor(days) + '天前';
    const d = new Date(ts * 1000);
    return days < 365 ? `${d.getMonth() + 1}-${d.getDate()}` : `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  function drawPick(panel) {
    const [, hint, rank] = PICK_SORTS[pickSort];
    const sorted = rank(scoredList());
    const loading = pickSort !== 'score' && !pickState.loaded.has(pickSort);
    panel.innerHTML = `<div class="bl-head"><span>共 ${sorted.length} 支影片 · ${hint}${loading ? ' · 載入更多中…' : ''}</span><div class="bl-sorts">${
      Object.entries(PICK_SORTS).map(([k, [name]]) => `<button data-sort="${k}" class="${k === pickSort ? 'on' : ''}">${name}</button>`).join('')
    }</div></div><div class="bl-grid"></div>`;
    panel.querySelectorAll('.bl-sorts button').forEach((b) => b.addEventListener('click', () => { pickSort = b.dataset.sort; drawPick(panel); loadBranch(panel); }));
    panel.querySelector('.bl-grid').innerHTML = sorted.length ? sorted.map((x, i) => {
      const v = x.v;
      return `<a href="https://www.bilibili.com/video/${esc(v.bvid)}" target="_blank" rel="noopener">
        <div class="bl-cover"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(https(v.pic))}@412w_232h_1c.webp" onerror="this.onerror=null;this.src=this.src.replace(/@.*$/,'')">
          ${x.chip ? `<span class="bl-badge ${x.chip[0]}">${x.chip[1]}</span>` : ''}<span class="bl-rank">#${i + 1}</span>
          <div class="bl-stats"><span>▶ ${fmtNum(x.play)}　彈 ${fmtNum(Number(v.video_review) || 0)}</span><span>${esc(v.duration)}</span></div></div>
        <div class="bl-title">${keepEm(v.title)}</div>
        <div class="bl-up"><span>${esc(v.author)}</span><span>· ${ago(x.ageDays, v.pubdate)}</span></div>
      </a>`;
    }).join('') : (loading ? '' : '<div class="bl-msg">這個分類沒有符合的影片</div>');
  }

  // 切到「近期熱門／往期熱門」時，第一次會多抓那個分支專屬的資料
  async function loadBranch(panel) {
    const st = pickState, kind = pickSort;
    if (!st || kind === 'score' || st.loaded.has(kind)) return;
    st.loaded.add(kind);
    await fetchJobs(st.kw, st.pool, branchJobs(kind));
    if (pickState === st && pickSort === kind && document.contains(panel)) drawPick(panel);
  }

  async function renderPick(panel) {
    const kw = kwNow();
    if (panel.dataset.kw === kw) return;
    panel.dataset.kw = kw;
    panel.innerHTML = '<div class="bl-msg">正在整理搜尋結果…</div>';
    try {
      const pool = await fetchPick(kw);
      if (panel.dataset.kw !== kw) return;
      if (!pool.size) { panel.innerHTML = '<div class="bl-msg">沒有找到影片</div>'; return; }
      pickState = { kw, pool, loaded: new Set() };
      drawPick(panel);
      loadBranch(panel);
    } catch (e) {
      panel.dataset.kw = '';
      panel.innerHTML = `<div class="bl-msg">載入失敗：${esc(e.message)}（點上面的「綜合」看 B站原本的結果）</div>`;
    }
  }

  // ---- 直播：依「xx人看過」排序 ----
  async function fetchLive(kw) {
    const rooms = new Map();
    for (let page = 1; page <= 5; page++) {
      // search_type=live 才有「xx人看過」（watched_show），跟 App 顯示的數字一樣
      const d = await searchApi('live', kw, 'online', page).catch((e) => { if (page === 1) throw e; return null; });
      const list = d?.result?.live_room || [];
      for (const r of list) if (r.live_status === 1) rooms.set(r.roomid, r);
      if (!list.length || page >= (d?.pageinfo?.live_room?.numPages || 1)) break;
    }
    const views = (r) => r.watched_show?.num ?? r.online ?? 0;
    return [...rooms.values()].sort((a, b) => views(b) - views(a) || (b.online || 0) - (a.online || 0));
  }

  async function renderLive(panel) {
    const kw = kwNow();
    if (panel.dataset.kw === kw) return;
    panel.dataset.kw = kw;
    panel.innerHTML = '<div class="bl-msg">載入直播中…</div>';
    try {
      const rooms = await fetchLive(kw);
      if (panel.dataset.kw !== kw) return;
      if (!rooms.length) { panel.innerHTML = '<div class="bl-msg">現在沒有相關的直播</div>'; return; }
      panel.innerHTML = `<div class="bl-head"><span>共 ${rooms.length} 個直播中</span><span>依觀看人數排序</span></div><div class="bl-grid"></div>`;
      panel.querySelector('.bl-grid').innerHTML = rooms.map((r, i) => {
        const watched = r.watched_show?.text_large || (r.watched_show?.num != null ? r.watched_show.num + '人看過' : '');
        return `<a href="https://live.bilibili.com/${r.roomid}" target="_blank" rel="noopener">
          <div class="bl-cover"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(https(r.user_cover || r.cover))}">
            <span class="bl-badge">直播中</span><span class="bl-rank">#${i + 1}</span>
            <div class="bl-stats"><span>${esc(watched)}</span><span>人氣 ${fmtNum(r.online || 0)}</span></div></div>
          <div class="bl-title">${keepEm(r.title)}</div>
          <div class="bl-up"><img loading="lazy" referrerpolicy="no-referrer" src="${esc(https(r.uface))}"><span>${keepEm(r.uname)}</span>${r.cate_name ? `<span>· ${keepEm(r.cate_name)}</span>` : ''}</div>
        </a>`;
      }).join('');
    } catch (e) {
      panel.dataset.kw = '';
      panel.innerHTML = `<div class="bl-msg">直播載入失敗：${esc(e.message)}</div>`;
    }
  }

  function makeTab(nav, id, text, after) {
    const tpl = nav.children[0];
    const li = tpl.cloneNode(true);
    li.id = id;
    li.classList.add('bilipad-tab');
    li.classList.remove('vui_tabs--nav-item-active');
    li.querySelector('.vui_tabs--nav-text').textContent = text;
    li.querySelector('.vui_tabs--nav-num')?.remove();
    after.after(li);
    return li;
  }

  function showTab(t) {
    setTab(t);
    const p = t && $(`#bilipad-${t}-panel`);
    if (p) (t === 'pick' ? renderPick : renderLive)(p);
  }

  function liveTab() { // 每 0.7 秒檢查一次搜尋頁
    if (location.hostname !== 'search.bilibili.com') return;
    const nav = $('.search-tabs .vui_tabs--nav');
    const content = $('.search-content--gray');
    if (!nav || !content || !nav.children.length) return;
    if (!searchCssAdded) { const st = document.createElement('style'); st.textContent = SEARCH_CSS; document.head.appendChild(st); searchCssAdded = true; }

    for (const t of ['pick', 'live']) {
      if (!$(`#bilipad-${t}-panel`)) {
        const p = document.createElement('div');
        p.id = `bilipad-${t}-panel`;
        p.className = 'bp-panel';
        content.parentElement.insertBefore(p, content);
      }
    }

    if (!$('#bilipad-pick-tab')) {
      const items = [...nav.children];
      items.forEach((li) => { if (!li.classList.contains('bilipad-tab') && li.textContent.trim().startsWith('直播')) li.style.display = 'none'; });
      const first = items[0];
      const pick = makeTab(nav, 'bilipad-pick-tab', '精選', first);
      const anchor = items.find((x) => /^番[剧劇]/.test(x.textContent.trim())) || pick;
      const live = makeTab(nav, 'bilipad-live-tab', '直播', anchor);
      for (const [li, t] of [[pick, 'pick'], [live, 'live']]) {
        li.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const p = $(`#bilipad-${t}-panel`);
          if (p) p.dataset.kw = ''; // 再點一次就重新整理
          showTab(t);
        }, true);
      }
      nav.addEventListener('click', (e) => { if (!e.target.closest('.bilipad-tab')) setTab(null); }, true);
    }

    // 換了關鍵字：在「綜合／影片」頁就自動切到「精選」，其他頁維持原樣
    const kw = kwNow();
    if (kw !== searchKw) {
      searchKw = kw;
      const auto = pickDefault && /\/(all|video)(\/|$)/.test(location.pathname);
      showTab(auto ? 'pick' : null);
    } else if (curTab()) {
      showTab(curTab());
    }
  }

  // ---- WBI 簽名（B站新版 API 要的參數簽名）----
  function md5(str) {
    const s = unescape(encodeURIComponent(str));
    const K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    const n = ((s.length + 8) >> 6) + 1, W = new Array(n * 16).fill(0);
    for (let i = 0; i < s.length; i++) W[i >> 2] |= s.charCodeAt(i) << ((i % 4) * 8);
    W[s.length >> 2] |= 0x80 << ((s.length % 4) * 8);
    W[n * 16 - 2] = s.length * 8;
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let o = 0; o < W.length; o += 16) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        const t = d; d = c; c = b;
        const x = (a + f + K[i] + W[o + g]) | 0, r = S[(i >> 4) * 4 + (i % 4)];
        b = (b + ((x << r) | (x >>> (32 - r)))) | 0; a = t;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((sh) => ((v >>> sh) & 255).toString(16).padStart(2, '0')).join('')).join('');
  }
  const WBI_TAB = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52];
  let wbiKey = null;
  async function getWbiKey() {
    if (wbiKey && wbiKey.t > Date.now() - 3600e3) return wbiKey.k;
    const j = await (await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' })).json();
    const name = (u) => (u || '').split('/').pop().split('.')[0];
    const raw = name(j.data?.wbi_img?.img_url) + name(j.data?.wbi_img?.sub_url);
    wbiKey = { t: Date.now(), k: WBI_TAB.map((i) => raw[i]).join('').slice(0, 32) };
    return wbiKey.k;
  }
  async function wbiQuery(params) {
    const key = await getWbiKey();
    const p = { ...params, wts: Math.floor(Date.now() / 1000) };
    const q = Object.keys(p).sort().map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(p[k]).replace(/[!'()*]/g, ''))}`).join('&');
    return q + '&w_rid=' + md5(q + key);
  }

  // ---- 留言排序：在留言區上方加「預設／熱門／最近」 ----
  // 自己抓留言、排好順序，再交給 B站原本的留言元件顯示，所以圖示、按讚、回覆、展開都跟原本一樣。
  // 熱門：讚數高的在前；讚不多但回覆很多的也往前排。最近：一天內的留言，依讚數排。
  const CMT_KEY = 'bilipad-cmt-sort';
  let cmtSort = localStorage.getItem(CMT_KEY) || 'default';
  const CMT_SORTS = { default: '預設', hot: '熱門', recent: '最近' };
  const CMT_CSS = `
    #bilipad-cbar{display:flex;align-items:center;gap:8px;margin:8px 0 12px;flex-wrap:wrap}
    #bilipad-cbar button{border:none;background:#f1f2f3;color:#61666d;font:13px -apple-system,sans-serif;padding:6px 14px;border-radius:16px;-webkit-tap-highlight-color:transparent}
    #bilipad-cbar button.on{background:#dff6fd;color:#00aeec;font-weight:500}
    #bilipad-cbar .note{color:#9499a0;font-size:12px}
  `;
  let cmtCssAdded = false, cmtState = null; // { key, sort, list|null, applied, appliedLen }

  async function videoAid() {
    const m = location.pathname.match(/\/video\/(BV\w+|av(\d+))/i);
    if (!m) return null;
    if (m[2]) return Number(m[2]);
    const j = await (await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${m[1]}`, { credentials: 'include' })).json();
    return j.data?.aid || null;
  }

  // 抓一頁留言（mode 2 = 依時間，3 = 依熱度）；新版要 WBI 簽名，失敗就改用舊的介面
  async function replyPage(aid, mode, offset) {
    try {
      const q = await wbiQuery({ oid: aid, type: 1, mode, pagination_str: JSON.stringify({ offset: offset || '' }), plat: 1, web_location: 1315875 });
      const j = await (await fetch('https://api.bilibili.com/x/v2/reply/wbi/main?' + q, { credentials: 'include' })).json();
      if (j.code === 0) return j.data;
    } catch (_) {}
    if (offset) return null;
    const j = await (await fetch(`https://api.bilibili.com/x/v2/reply/main?type=1&oid=${aid}&mode=${mode}&next=0&ps=20`, { credentials: 'include' })).json();
    if (j.code !== 0) throw new Error(j.message || String(j.code));
    return j.data;
  }

  async function fetchComments(aid, sort, onProgress) {
    const mode = sort === 'hot' ? 3 : 2;
    const since = Date.now() / 1000 - 86400;
    const seen = new Map();
    let offset = '', top = [];
    for (let page = 0; page < (sort === 'hot' ? 8 : 15); page++) {
      const d = await replyPage(aid, mode, offset);
      if (!d) break;
      if (page === 0) top = d.top_replies || [];
      const list = d.replies || [];
      list.forEach((r) => seen.set(r.rpid, r));
      onProgress?.(seen.size);
      offset = d.cursor?.pagination_reply?.next_offset;
      if (!list.length || d.cursor?.is_end || !offset) break;
      if (sort === 'recent' && list[list.length - 1].ctime < since) break; // 已經抓到一天以前了
    }
    let out = [...seen.values()];
    if (sort === 'recent') {
      out = out.filter((r) => r.ctime >= since).sort((a, b) => b.like - a.like || b.rcount - a.rcount || b.ctime - a.ctime);
    } else {
      // 讚數為主；回覆數也算進去，讚不高但很多人回的會往上排
      const hot = (r) => Math.log10(r.like + 1) + 0.7 * Math.log10(r.rcount + 1);
      out.sort((a, b) => hot(b) - hot(a));
      const topIds = new Set(top.map((r) => r.rpid));
      out = [...top, ...out.filter((r) => !topIds.has(r.rpid))]; // 置頂留言放最前面
    }
    return out;
  }

  const cmtNote = (t) => { const n = $('#bilipad-cbar .note'); if (n) n.textContent = t; };

  async function loadComments() {
    const key = location.pathname + '|' + cmtSort;
    if (cmtState?.key === key) return;
    if (cmtState?.key?.split('|')[0] !== location.pathname) { const bc = $('#commentapp bili-comments'); if (bc) bc.__bpOrig = null; }
    const st = cmtState = { key, sort: cmtSort, list: null };
    cmtNote('載入留言中…');
    try {
      const aid = await videoAid();
      if (!aid) throw new Error('找不到影片編號');
      const list = await fetchComments(aid, st.sort, (n) => { if (cmtState === st) cmtNote(`載入留言中…（${n} 則）`); });
      if (cmtState !== st) return;
      st.list = list;
      cmtNote(st.sort === 'recent'
        ? (list.length ? `一天內的留言 ${list.length} 則，依讚數排` : '一天內沒有新留言')
        : `前 ${list.length} 則熱門留言，依讚數和回覆數排`);
      applyComments();
    } catch (e) {
      if (cmtState === st) { cmtState = null; cmtNote('留言載入失敗：' + e.message); }
    }
  }

  // 把排好的清單放進 B站的留言元件；它自己往下載入更多時，新的接在後面（「最近」只留一天內的）
  function applyComments() {
    const bc = $('#commentapp bili-comments');
    const st = cmtState;
    if (!bc || !st?.list) return;
    if (bc.list === st.applied && bc.list?.length === st.appliedLen) return;
    if (!bc.__bpOrig && bc.list !== st.applied) bc.__bpOrig = bc.list; // 原本的順序，切回「預設」用
    const mine = new Set(st.list.map((r) => r.rpid));
    const since = Date.now() / 1000 - 86400;
    const extra = (bc.list || []).filter((r) => r && !mine.has(r.rpid) && (st.sort !== 'recent' || r.ctime >= since));
    st.applied = [...st.list, ...extra];
    st.appliedLen = st.applied.length;
    bc.list = st.applied;
  }

  function restoreComments() {
    const bc = $('#commentapp bili-comments');
    if (bc?.__bpOrig && cmtState?.applied && bc.list === cmtState.applied) bc.list = bc.__bpOrig;
    if (bc) bc.__bpOrig = null;
  }

  // ---- 熱門／最近模式下的留言圖片：自己的看圖器（左右滑動切換、可以存到相簿） ----
  function openViewer(pics, index) {
    closeViewer();
    const urls = pics.map((p) => https(p.img_src));
    const box = document.createElement('div');
    box.id = 'bilipad-viewer';
    box.innerHTML = urls.map((u) => `<div class="bv-slide"><img referrerpolicy="no-referrer" src="${esc(u)}"></div>`).join('');
    const bar = document.createElement('div');
    bar.id = 'bilipad-viewer-bar';
    bar.innerHTML = '<button data-a="close">✕ 關閉</button><span class="bv-count"></span><button data-a="save">儲存圖片</button>';
    document.body.append(box, bar);
    const cur = () => Math.round(box.scrollLeft / box.clientWidth);
    const count = () => { bar.querySelector('.bv-count').textContent = urls.length > 1 ? `${cur() + 1} / ${urls.length}` : ''; };
    box.scrollLeft = index * box.clientWidth;
    count();
    box.addEventListener('scroll', count, { passive: true });
    box.addEventListener('click', (e) => { if (e.target === box || e.target.classList.contains('bv-slide')) closeViewer(); });
    bar.addEventListener('click', async (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'close') closeViewer();
      if (a !== 'save') return;
      const url = urls[cur()];
      try { // 用分享選單存圖（iPad 上選「儲存影像」）
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], url.split('/').pop().split('?')[0] || 'image.jpg', { type: blob.type || 'image/jpeg' });
        if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
        const a2 = document.createElement('a');
        a2.href = URL.createObjectURL(blob); a2.download = file.name; a2.click();
        setTimeout(() => URL.revokeObjectURL(a2.href), 10000);
      } catch (err) {
        if (err?.name !== 'AbortError') window.open(url, '_blank'); // 不行的話開新分頁，長按圖片也能存
      }
    });
  }
  function closeViewer() { $('#bilipad-viewer')?.remove(); $('#bilipad-viewer-bar')?.remove(); }

  window.addEventListener('click', (e) => {
    if (cmtSort === 'default' || !/\/video\//.test(location.pathname)) return;
    const path = e.composedPath();
    const img = path.find((n) => n.tagName === 'IMG');
    const pr = path.find((n) => n.tagName === 'BILI-COMMENT-PICTURES-RENDERER');
    if (!img || !pr || !pr.list?.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const idx = [...pr.shadowRoot.querySelectorAll('img')].indexOf(img);
    openViewer(pr.list, Math.max(0, idx));
  }, true);

  function commentTick() {
    if (!/\/video\//.test(location.pathname)) return;
    const app = $('#commentapp');
    if (!app) return;
    if (!cmtCssAdded) { const s = document.createElement('style'); s.textContent = CMT_CSS; document.head.appendChild(s); cmtCssAdded = true; }
    let bar = $('#bilipad-cbar');
    if (!bar || bar.parentElement !== app) {
      bar?.remove();
      bar = document.createElement('div');
      bar.id = 'bilipad-cbar';
      bar.innerHTML = Object.entries(CMT_SORTS).map(([k, n]) => `<button data-sort="${k}">${n}</button>`).join('') + '<span class="note"></span>';
      app.prepend(bar);
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        restoreComments();
        cmtSort = b.dataset.sort;
        localStorage.setItem(CMT_KEY, cmtSort);
        cmtState = null; // 再點一次就重新整理
        cmtNote('');
        commentTick();
      });
    }
    bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.sort === cmtSort));
    if (cmtSort === 'default') return;
    loadComments();
    applyComments();
  }

  // ---- 事件 ----
  const onRotate = () => { userOverride = false; expected = null; hideBubble(); setTimeout(tick, 300); };
  if (landscape.addEventListener) landscape.addEventListener('change', onRotate);
  else landscape.addListener(onRotate);
  window.addEventListener('orientationchange', onRotate);

  setInterval(tick, 700);
  tick();
})();
