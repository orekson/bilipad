// 展示用的假資料：影片、UP 主、直播、留言、彈幕都是編的
const now = () => Math.floor(Date.now() / 1000), DAY = 86400;
export const DMS = ['好漂亮的日出', '前排', '這個配色我喜歡', '哈哈哈哈', '求背景音樂', '已經看第三遍了', '晚安大家', '構圖絕了', '太陽好圓', '打卡', '山的線條好舒服', '希望有下一集'];

const V = [ // 標題, UP 主, 播放, 幾天前
  ['貓咪第一次看到雪的反應', '雪地日記', 1860000, 3], ['十年貓咪紀錄片：從出生到老去', '慢鏡頭工作室', 9820000, 1400],
  ['貓咪自動餵食器開箱，結果被破解了', '阿木玩器材', 742000, 1.2], ['為什麼貓咪喜歡紙箱？', '三分鐘科普', 6210000, 820],
  ['貓咪踩鍵盤寫出的歌', '隔壁編曲人', 515000, 6], ['一百隻貓咪的午睡時間', '島上生活', 4470000, 600],
  ['貓咪學會開門之後……', '門都沒有', 388000, 12], ['新手養貓咪必看：十個常見錯誤', '獸醫小林', 3150000, 400],
  ['貓咪和掃地機器人的戰爭', '客廳觀察員', 96000, 2], ['貓咪我家的', '路人甲', 37, 0.2], ['貓咪睡覺', '路人乙', 112, 0.5], ['今天的貓咪', '路人丙', 260, 1],
];
const video = ([title, author, play, d], i) => ({ type: 'video', bvid: 'BVdemo' + i, title: title.replace('貓咪', '<em class="keyword">貓咪</em>'), author, play, like: play * 0.06 | 0, favorites: play * 0.02 | 0, video_review: play / 180 | 0,
  pubdate: now() - d * DAY | 0, pic: `//i0.hdslb.com/demo/${i}.jpg`, duration: `${3 + i}:${String(10 + i * 4 % 50)}`, hit_columns: ['title'] });
const L = [['窗邊曬太陽的貓咪們', '島上生活', 12800], ['貓咪中途之家 24 小時', '暖暖之家', 8600], ['邊畫貓咪邊聊天', '隨手塗鴉', 3100], ['貓咪餐廳打烊後', '客廳觀察員', 940]];

const C = [ // 名字, 內容, 讚, 回覆, 幾小時前
  ['小滿', '天空變色那一段我倒回去看了好幾次', 2140, 38, 50], ['阿哲', '大家覺得日出好看還是日落好看？', 96, 512, 30], ['早起的人', '剛看完，今天心情都變好了', 320, 6, 5],
  ['七七', '請問最後的山是怎麼畫的？', 45, 21, 9], ['半杯水', '設成桌布了', 1280, 12, 70], ['路過', '第一', 3, 0, 100],
];
const ago = (h) => h < 24 ? `${h} 小時前` : `${Math.floor(h / 24)} 天前`;
const replies = C.map(([uname, message, like, rcount, h], i) => ({ rpid: i + 1, like, rcount, ctime: now() - h * 3600, ago: ago(h), member: { uname }, content: { message } }));
export const NATIVE = [5, 3, 0, 2, 1, 4].map((i) => replies[i]);

// 彈幕的 protobuf 分段（跟 B站的格式一樣：2=時間 7=內容 12=編號）
const vint = (n) => { const o = []; while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
const str = (f, s) => { const b = Buffer.from(s); return Buffer.concat([vint(f * 8 + 2), vint(b.length), b]); };
const seg = () => Buffer.concat(DMS.map((t, i) => { const m = Buffer.concat([vint(16), vint(8000 + i * 100), str(7, t), str(12, String(9000 + i))]); return Buffer.concat([vint(10), vint(m.length), m]); }));

export function api(url) {
  const u = new URL(url), p = u.pathname, q = u.searchParams, ok = (data) => JSON.stringify({ code: 0, data });
  if (p.endsWith('/search/type')) {
    if (q.get('search_type') === 'live') return ok({ pageinfo: { live_room: { numPages: 1 } }, result: { live_room: L.map(([title, uname, n], i) => ({ roomid: i + 1, live_status: 1, title, uname, online: n * 3, cate_name: '生活', user_cover: `//i0.hdslb.com/demo/${i + 4}.jpg`, uface: `//i0.hdslb.com/demo/${i}.jpg`, watched_show: { num: n, text_large: `${n}人看過` } })).reverse() } });
    const b = +q.get('pubtime_begin_s') || 0, e = +q.get('pubtime_end_s') || Infinity;
    return ok({ result: +q.get('page') > 1 ? [] : V.map(video).filter((v) => v.pubdate >= b && v.pubdate <= e).reverse() });
  }
  if (p.endsWith('/search/all/v2')) return ok({ result: [] });
  if (p.endsWith('/web-interface/view')) return ok({ aid: 1 });
  if (p.endsWith('/web-interface/nav')) return ok({ wbi_img: { img_url: `https://x/${'a1'.repeat(16)}.png`, sub_url: `https://x/${'b2'.repeat(16)}.png` } });
  if (p.endsWith('/reply/wbi/main')) return ok({ replies: q.get('mode') === '2' ? [...replies].sort((a, b) => b.ctime - a.ctime) : replies, cursor: { is_end: true } });
  if (p.endsWith('/seg.so')) return seg();
  if (p.endsWith('/list.so')) return '<i></i>';
  if (p.endsWith('/thumbup/stats')) return ok({ [q.get('ids')]: { likes: 128, user_like: 0 } });
  return null;
}
// 封面：依編號產生的簡單貓咪插圖
export function cover(i) {
  const h = i * 47 % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="hsl(${h} 55% 78%)"/><circle cx="${60 + i * 23 % 200}" cy="45" r="22" fill="hsl(${h + 40} 80% 90%)"/><path d="M0 130Q80 ${95 + i % 3 * 12} 160 130T320 125V180H0Z" fill="hsl(${h + 20} 40% 60%)"/><g fill="hsl(${h + 180} 25% 28%)"><path d="M120 160Q115 85 130 62L146 80H174L190 62Q205 85 200 160Z"/></g><g fill="#fff"><circle cx="146" cy="100" r="6"/><circle cx="174" cy="100" r="6"/></g></svg>`;
}
