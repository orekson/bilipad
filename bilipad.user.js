// ==UserScript==
// @name         BiliPad 橫屏全螢幕
// @namespace    bilipad
// @version      1.3.0
// @description  iPad Safari 看 B站網頁版：一鍵網頁全螢幕、長按影片二倍速（彈幕同步加速）、往下滑影片固定在上方不變小視窗、點彈幕停住並可按讚／複製、新影片不再自動靜音，接近 HD 版 App 的手感。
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
    /* 往下滑看留言時，影片固定在上方（頂端留給 B站的導覽列） */
    #playerWrap:has(.bpx-player-container[data-screen="normal"]),
    #playerWrap:has(.bpx-player-container[data-screen="wide"]),
    #playerWrap:has(.bpx-player-container[data-screen="mini"]){position:sticky!important;top:var(--bilipad-top,64px);z-index:100}
    .left-container:has(#playerWrap){overflow:visible!important}
    .bpx-player-video-area{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
    #bilipad-speed{position:absolute;left:50%;top:14%;transform:translateX(-50%);z-index:200;
      background:rgba(0,0,0,.6);color:#fff;padding:6px 14px;border-radius:16px;
      font:600 15px -apple-system,sans-serif;pointer-events:none}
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

  // ---- 浮動按鈕：點一下切換全螢幕，長按切換自動模式 ----
  const btn = document.createElement('button');
  btn.id = 'bilipad-btn';
  btn.innerHTML = '⛶<span class="dot"></span>';
  btn.setAttribute('aria-label', '切換網頁全螢幕（長按切換自動模式）');
  btn.style.display = 'none';
  const refreshBtn = () => btn.classList.toggle('off', !auto);
  refreshBtn();

  let pressTimer, longPressed = false;
  btn.addEventListener('touchstart', () => {
    longPressed = false;
    pressTimer = setTimeout(() => {
      longPressed = true;
      auto = !auto;
      localStorage.setItem(AUTO_KEY, auto ? 'on' : 'off');
      userOverride = false;
      expected = null;
      refreshBtn();
      toast(auto ? '自動模式：開（橫拿自動全螢幕）' : '自動模式：關（維持一般大小）');
      tick();
    }, 600);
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
    watchMini();
    headerOffset();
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

  function startFast() {
    const v = video();
    if (!v || v.paused || !touch) return;
    touch.fast = true;
    touch.prevRate = v.playbackRate;
    v.playbackRate = SPEED; // 只改一次速度，不經過播放器（播放器的 API 會連改兩次，比較容易卡）
    fastDm = SPEED;
    syncDanmakuSpeed();
    const area = $('.bpx-player-video-area');
    if (area && !$('#bilipad-speed')) {
      const b = document.createElement('div');
      b.id = 'bilipad-speed';
      b.textContent = `▶▶ ${SPEED} 倍速中`;
      area.appendChild(b);
    }
  }
  function stopFast() {
    const v = video();
    if (v && touch && touch.fast && v.playbackRate !== (touch.prevRate || 1)) v.playbackRate = touch.prevRate || 1;
    if (fastDm !== 1) { fastDm = 1; syncDanmakuSpeed(); }
    $('#bilipad-speed')?.remove();
  }

  // 彈幕是用 CSS 動畫在跑，跟影片速度無關，要自己把動畫一起加速
  let fastDm = 1, dmLoop = 0;
  function syncDanmakuSpeed() {
    cancelAnimationFrame(dmLoop);
    const apply = () => {
      for (const el of document.querySelectorAll('.bili-danmaku-x-dm')) {
        for (const a of el.getAnimations()) if (a.playbackRate !== fastDm) a.playbackRate = fastDm;
      }
    };
    apply();
    if (fastDm !== 1) { // 加速期間新冒出來的彈幕也要跟上
      const loop = () => { apply(); dmLoop = requestAnimationFrame(loop); };
      dmLoop = requestAnimationFrame(loop);
    }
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

  window.addEventListener('touchstart', (e) => {
    unmuteNow();
    if ($('#bilipad-bubble') && !e.target.closest?.('#bilipad-bubble')) hideBubble();
    if (e.touches.length !== 1 || !e.target.closest?.('.bpx-player-video-area')) return;
    if (e.target.closest('.bpx-player-control-wrap, .bpx-player-sending-area, #bilipad-btn')) return;
    const t = e.touches[0];
    touch = { x: t.clientX, y: t.clientY, fast: false, prevRate: 1 };
    touch.timer = setTimeout(startFast, 450);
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

  function currentOid() {
    const segs = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('seg.so'));
    for (let i = segs.length - 1; i >= 0; i--) { const o = oidOf(segs[i]); if (o) return o; }
    const st = window.__INITIAL_STATE__;
    return String(st?.videoData?.cid ?? st?.epInfo?.cid ?? st?.cid ?? '');
  }

  async function danmakuFor(oid) {
    const segUrls = [...new Set(performance.getEntriesByType('resource').map((r) => r.name)
      .filter((n) => n.includes('seg.so') && oidOf(n) === oid))];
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

  // ---- 往下滑不要變成右下角小視窗 ----
  let miniObs = null, miniTarget = null;
  function watchMini() {
    const c = $('.bpx-player-container');
    if (!c || c === miniTarget) return;
    miniTarget = c;
    miniObs?.disconnect();
    const fix = () => {
      if (c.dataset.screen !== 'mini') return;
      const v = video();
      const wasPlaying = v && !v.paused;
      $('.bpx-player-mini-close')?.click(); // 播放器自己的「關閉小視窗」，會回到原位置
      if (wasPlaying) setTimeout(() => { if (v.paused && !v.ended) v.play().catch(() => {}); }, 150);
    };
    miniObs = new MutationObserver(fix);
    miniObs.observe(c, { attributes: true, attributeFilter: ['data-screen'] });
    fix();
  }
  function headerOffset() { // 影片固定的位置：B站上方導覽列的正下方
    const h = $('.bili-header__bar');
    const r = h && h.getBoundingClientRect();
    const top = r && getComputedStyle(h).position === 'fixed' && r.bottom > 0 ? Math.round(r.bottom) : 0;
    document.documentElement.style.setProperty('--bilipad-top', top + 'px');
  }

  // ---- 事件 ----
  const onRotate = () => { userOverride = false; expected = null; hideBubble(); setTimeout(tick, 300); };
  if (landscape.addEventListener) landscape.addEventListener('change', onRotate);
  else landscape.addListener(onRotate);
  window.addEventListener('orientationchange', onRotate);

  setInterval(tick, 700);
  tick();
})();
