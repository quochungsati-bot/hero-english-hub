// Cập nhật data/central-news.json từ RSS công khai của centralcons.vn (bản tiếng Anh + tiếng Việt).
// Chạy bởi .github/workflows/central-news.yml (2 lần/ngày). Không cần thư viện ngoài: Node 20 có fetch.
// Chỉ lưu tiêu đề, ngày, link và đoạn trích ngắn (≤ 320 ký tự) của tin công khai, không chép toàn văn.
import { readFile, writeFile } from 'node:fs/promises';

const OUT = 'data/central-news.json';
const FEEDS = [
  ['en', 'https://www.centralcons.vn/en/feed/'],
  ['en', 'https://www.centralcons.vn/en/feed/?paged=2'],
  ['vi', 'https://www.centralcons.vn/feed/'],
];
const KEEP = 60;

const ent = s => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&hellip;/g, '…').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—').replace(/&rsquo;|&lsquo;/g, "'").replace(/&rdquo;|&ldquo;/g, '"');
const strip = s => ent(ent(s)).replace(/<[^>]+>/g, ' ').replace(/The post .*? appeared first on .*$/s, '').replace(/\s+/g, ' ').trim();
const tag = t => {
  const s = t.toLowerCase();
  if (/ground-?breaking|khởi công|commencement/.test(s)) return 'groundbreaking';
  if (/topping[- ]out|cất nóc|top slab|nắp hầm|roof/.test(s)) return 'topping-out';
  if (/hand(ed)?[- ]?over|bàn giao|inaugurat|khánh thành/.test(s)) return 'handover';
  if (/\bwins?\b|\bwon\b|trúng thầu|award(ed)? (the )?(bid|contract)|selected as|signing|ký kết|partnership|hợp tác/.test(s)) return 'contract';
  if (/israel|saudi|taiwan|đài loan|tân bắc|new taipei|cambodia|ksa|overseas|quốc tế|international/.test(s)) return 'international';
  if (/top \d+|ranked|award|honou?r|giải thưởng|vinh danh|best place/.test(s)) return 'award';
  if (/safety|an toàn|esg|green|xanh/.test(s)) return 'hse';
  return 'news';
};

async function getFeed([lang, url]) {
  const r = await fetch(url, { headers: { 'user-agent': 'hero-english-hub-news/1.0 (+github actions)', accept: 'application/rss+xml,text/xml' } });
  if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
  const x = await r.text();
  return [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const it = m[1], g = k => (it.match(new RegExp('<' + k + '[^>]*>([\\s\\S]*?)</' + k + '>')) || [, ''])[1];
    const t = strip(g('title')), d = new Date(strip(g('pubDate')));
    let ex = strip(g('description'));
    if (ex.length > 320) ex = ex.slice(0, 317).replace(/\s+\S*$/, '') + '…';
    return { t, d: isNaN(d) ? '' : d.toISOString().slice(0, 10), url: strip(g('link')), ex, tag: tag(t + ' ' + ex), lang };
  }).filter(i => i.t && i.url.startsWith('https://www.centralcons.vn/'));
}

let old = { items: [] };
try { old = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
const fresh = [];
let ok = 0;
for (const f of FEEDS) {
  try { fresh.push(...await getFeed(f)); ok++; } catch (e) { console.warn('skip', e.message); }
}
if (!ok) { console.error('No feed could be read; keeping the old file.'); process.exit(0); }
const by = new Map();
for (const i of [...old.items, ...fresh]) by.set(i.url, { ...(by.get(i.url) || {}), ...i });
for (const i of by.values()) i.tag = tag(i.t + ' ' + i.ex);
const items = [...by.values()].sort((a, b) => (b.d || '').localeCompare(a.d || '')).slice(0, KEEP);
const same = JSON.stringify(items) === JSON.stringify(old.items);
if (same) { console.log('No change (' + items.length + ' items).'); process.exit(0); }
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), source: 'centralcons.vn RSS', items }, null, 1) + '\n');
console.log('Wrote ' + items.length + ' items; newest: ' + (items[0] && items[0].t));
