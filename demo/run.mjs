// 在模擬的 B站頁面上跑真正的 bilipad.user.js：用觸控操作、檢查結果，並重拍 docs/images 的展示圖。
// 所有請求都在本機攔截，不會連到 B站，也不會用到任何帳號。
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync } from 'node:fs';
import { DMS, NATIVE, api, cover } from './data.mjs';
const at = (p) => new URL(p, import.meta.url);
const file = (p) => readFileSync(at(p));
const path = (p) => decodeURIComponent(at(p).pathname).replace(/^\/(?=[A-Z]:)/i, '');
mkdirSync(at('./out/'), { recursive: true });
const IMG = path('../docs/images/');
const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let failed = 0;
const check = (name, ok, got = '') => { if (!ok) failed++; console.log(ok ? '通過' : '失敗', name, ok ? '' : got); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(url, html, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1.5, hasTouch: true, locale: 'zh-TW', ...opts });
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url()), headers = { 'access-control-allow-origin': new URL(url).origin, 'access-control-allow-credentials': 'true' };
    if (u.hostname === 'api.bilibili.com') { const body = api(u.href); return body == null ? r.abort() : r.fulfill({ body, headers }); }
    if (u.hostname.endsWith('hdslb.com')) return r.fulfill({ body: cover(+u.pathname.match(/\d+/)[0]), contentType: 'image/svg+xml' });
    if (u.pathname === '/demo.mp4') return r.fulfill({ body: file('./demo.mp4'), contentType: 'video/mp4' });
    if (r.request().isNavigationRequest()) return r.fulfill({ body: file(html), contentType: 'text/html; charset=utf-8' });
    return r.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check('頁面沒有錯誤', false, e.message));
  await page.addInitScript((d) => { window.DEMO_DMS = d.DMS; window.DEMO_NATIVE = d.NATIVE; }, { DMS, NATIVE });
  await page.goto(url);
  await page.addScriptTag({ content: file('../bilipad.user.js').toString() });
  const cdp = await ctx.newCDPSession(page);
  // 觸控：同時畫一個圓點，展示圖才看得出手指點哪裡
  const dot = (x, y, on) => page.evaluate(([x, y, on]) => { let d = document.querySelector('#demo-dot'); if (!d) { d = document.createElement('div'); d.id = 'demo-dot'; d.style.cssText = 'position:fixed;width:44px;height:44px;margin:-22px;border-radius:50%;background:rgba(255,255,255,.55);border:2px solid #fff;z-index:2147483647;pointer-events:none;transition:opacity .25s'; document.body.append(d); } d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.opacity = on ? 1 : 0; }, [x, y, on]);
  const down = async (x, y) => { await dot(x, y, true); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); };
  const up = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await dot(x, y, false); };
  const tap = async (x, y, n = 1) => { for (let i = 0; i < n; i++) { if (i) await wait(90); await down(x, y); await wait(40); await up(x, y); } };
  const shot = (name, height = 820) => page.screenshot({ path: IMG + name + '.png', clip: { x: 0, y: 0, width: 1180, height } });
  const v = () => page.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, paused: v.paused, rate: v.playbackRate }; });
  const noctl = () => page.evaluate(() => document.querySelector('.bpx-player-container').classList.contains('bilipad-noctl'));
  return { ctx, page, down, up, tap, shot, v, noctl };
}
const VIDEO = 'https://www.bilibili.com/video/BVdemo';

async function player() {
  const p = await open(VIDEO, './player.html');
  await p.page.waitForFunction(() => document.querySelector('video').currentTime > 10.2);
  check('新影片維持一般大小', await p.page.evaluate(() => document.querySelector('.bpx-player-container').dataset.screen === 'normal'));
  await p.page.tap('#bilipad-btn');
  check('⛶ 進入網頁全螢幕', await p.page.evaluate(() => document.querySelector('.bpx-player-container').dataset.screen === 'web'));
  await wait(900);
  await p.tap(590, 600); check('播放中點一下收起控制列', await p.noctl());
  await wait(900);
  const a = await p.v(); await p.tap(1000, 560, 4); await wait(120); await p.shot('seek'); await wait(600); const b = await p.v();
  check('右邊連點 4 下前進 15 秒', b.t - a.t > 14 && b.t - a.t < 18, b.t - a.t); check('跳轉後繼續播放', !b.paused);
  await wait(900); await p.tap(180, 560, 2); await wait(500); const c = await p.v(); check('左邊點兩下倒退 5 秒', b.t - c.t > 2 && b.t - c.t < 5, b.t - c.t);
  check('跳轉不會叫出控制列', await p.noctl());
  await wait(900); await p.tap(590, 560, 2); await wait(900); check('中間點兩下暫停', (await p.v()).paused); check('暫停時控制列出現', !(await p.noctl()));
  await wait(400); await p.tap(590, 560, 2); await wait(900); check('再點兩下繼續播放', !(await p.v()).paused); check('繼續播放後控制列收起', await p.noctl());
  await p.page.evaluate(() => { window.plays = 0; document.querySelector('video').addEventListener('play', () => plays++); });
  await p.tap(1000, 560, 2); await wait(60); await p.tap(590, 560, 2); await wait(1100);
  check('跳轉後馬上暫停，不會又自己播放', (await p.v()).paused && (await p.page.evaluate(() => plays)) === 0);
  await p.tap(590, 560, 2); await wait(900);
  await p.down(590, 560); await wait(800);
  check('長按二倍速', (await p.v()).rate === 2); check('彈幕同步加速', await p.page.evaluate(() => [...document.querySelectorAll('.bili-danmaku-x-dm')].every((e) => e.getAnimations().every((a) => a.playbackRate === 2))));
  await p.shot('speed'); await p.up(590, 560); await wait(300); check('放開恢復原速', (await p.v()).rate < 1.01);
  await wait(900);
  const box = await p.page.evaluate(() => { for (const e of document.querySelectorAll('.bili-danmaku-x-dm')) { const r = e.getBoundingClientRect(); if (r.left > 420 && r.right < 900 && r.top > 90) return { x: r.left + r.width / 2, y: r.top + 15 }; } return null; });
  await p.tap(box.x, box.y); await wait(700);
  check('點彈幕找得到讚數', (await p.page.textContent('#bilipad-bubble .like')) === '128'); await p.shot('danmaku');
  await p.ctx.close();
}

async function menu() {
  const p = await open(VIDEO, './player.html');
  await p.page.waitForSelector('#bilipad-btn:visible'); await wait(900);
  const b = await p.page.locator('#bilipad-btn').boundingBox(); await p.down(b.x + 22, b.y + 22); await wait(750); await p.up(b.x + 22, b.y + 22); await wait(400);
  check('長按 ⛶ 打開設定', await p.page.isVisible('#bilipad-menu')); await p.shot('settings'); await p.ctx.close();
}

async function comments() {
  const p = await open(VIDEO, './player.html');
  const names = () => p.page.evaluate(() => document.querySelector('bili-comments').list.map((r) => r.member.uname));
  const before = await names();
  await p.page.tap('#bilipad-cbar [data-sort=hot]'); await wait(900);
  const hot = await names(); check('熱門：回覆多的會往前', hot.indexOf('阿哲') < hot.indexOf('早起的人') && hot[0] === '小滿', hot);
  await p.page.evaluate(() => document.querySelector('#commentapp').scrollIntoView()); await p.shot('comments');
  await p.page.tap('#bilipad-cbar [data-sort=recent]'); await wait(900); const rec = await names();
  check('最近：有排序', rec[0] === '早起的人' && rec.length >= 2, rec); check('最近：只留一天內', rec.every((n) => ['早起的人', '七七'].includes(n)), rec);
  await p.page.tap('#bilipad-cbar [data-sort=default]'); await wait(300); check('預設：恢復原本順序', String(await names()) === String(before));
  await p.ctx.close();
}

async function search() {
  const p = await open('https://search.bilibili.com/all?keyword=%E8%B2%93%E5%92%AA', './search.html');
  const ready = () => p.page.waitForFunction(() => document.querySelector('#bilipad-pick-panel .bl-title') && !document.querySelector('#bilipad-pick-panel').textContent.includes('載入更多中'));
  const titles = () => p.page.$$eval('#bilipad-pick-panel .bl-title', (e) => e.map((x) => x.textContent));
  await ready(); await wait(400); const t = await titles(); check('精選：低播放的新片排最後', t.slice(-3).every((x) => /我家的|睡覺|今天的/.test(x)), t.slice(-3)); await p.shot('search');
  for (const [k, first] of [['recent', '第一次看到雪'], ['past', '十年'], ['week', '第一次看到雪']]) { await p.page.tap(`#bilipad-pick-panel [data-sort=${k}]`); await ready(); await wait(200); check(`搜尋分支 ${k}`, (await titles())[0].includes(first), (await titles())[0]); }
  await p.page.tap('#bilipad-live-tab'); await p.page.waitForSelector('#bilipad-live-panel .bl-title'); await wait(300);
  check('直播：觀看最多的排第一', (await p.page.textContent('#bilipad-live-panel .bl-title')).includes('窗邊')); await p.shot('live', 400); await p.ctx.close();
}

async function film() { // 錄一段手勢操作，之後可用 ffmpeg 轉成 GIF（需要先跑 npx playwright-core install ffmpeg）
  const p = await open(VIDEO, './player.html', { deviceScaleFactor: 1, recordVideo: { dir: path('./out/'), size: { width: 1180, height: 820 } } });
  await p.page.waitForFunction(() => document.querySelector('video').currentTime > 10.2); await wait(500);
  await p.page.tap('#bilipad-btn'); await wait(1200); await p.tap(590, 600); await wait(1100);
  await p.tap(1000, 560, 4); await wait(1500); await p.tap(180, 560, 2); await wait(1500);
  await p.down(590, 560); await wait(2000); await p.up(590, 560); await wait(900);
  await p.tap(590, 560, 2); await wait(1400); await p.tap(590, 560, 2); await wait(1000);
  await p.ctx.close(); await p.page.video().saveAs(path('./out/gestures.webm'));
}

for (const f of [player, menu, comments, search]) await f();
if (process.argv.includes('--film')) await film();
await browser.close();
console.log(failed ? `${failed} 項失敗` : '全部通過'); process.exit(failed ? 1 : 0);
