// 公開フィードを取り、重複を除き、抜粋して data/<日付>.json に書く。外部の依存も鍵も使わない
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const MAX = 400, KEEP_DAYS = 7;
const srcs = [...readFileSync('sources.yaml', 'utf8').matchAll(/\{id:\s*([\w-]+),\s*url:\s*(\S+?)\}/g)].map((m) => ({ id: m[1], url: m[2] }));
const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const dec = (s = '') => ent(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };
const link = (x) => { const a = x.match(/<link[^>]*href="([^"]+)"/i); return a ? a[1] : dec(tag(x, 'link')); };
const norm = (u) => { try { const x = new URL(u); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^utm_/.test(k)) x.searchParams.delete(k); return x.toString(); } catch { return u; } };
const cut = (s) => { const t = dec(s); if (t.length <= MAX) return t; const p = t.slice(0, MAX); const i = Math.max(p.lastIndexOf('。'), p.lastIndexOf('. ')); return (i > 100 ? p.slice(0, i + 1) : p) + '…'; };
const today = new Date().toISOString().slice(0, 10);
const seen = new Set();
if (existsSync('data')) for (const f of readdirSync('data').filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f) && f !== `${today}.json`).sort().slice(-KEEP_DAYS)) for (const it of JSON.parse(readFileSync(`data/${f}`, 'utf8')).items) seen.add(it.id);
// 同じ日の 2 回目以降は、先の回の分を残して足す（GitHub の定時は遅れ・抜けがあるので 1 日に数回回す）
const items = existsSync(`data/${today}.json`) ? JSON.parse(readFileSync(`data/${today}.json`, 'utf8')).items : [], errors = [];
for (const it of items) seen.add(it.id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: { 'user-agent': 'tech-news/1.0 (+github actions)' }, signal: AbortSignal.timeout(30000) });
    if (r.ok) { const t = await r.text(); if (/<(item|entry)[\s>]/i.test(t) || i === 2) return t; }
    else if (![429, 503].includes(r.status) || i === 2) throw new Error(`HTTP ${r.status}`);
    await sleep(15000 * (i + 1)); // 断られた・空だったら間を置いて取り直す
  }
}
let prevHost = '';
for (const s of srcs) {
  try {
    const host = new URL(s.url).host; if (host === prevHost) await sleep(5000); prevHost = host; // 同じサイトへは間を空ける
    const xml = await get(s.url);
    const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
    for (const b of blocks) {
      const url = norm(link(b)); if (!url) continue;
      const id = createHash('sha1').update(url).digest('hex').slice(0, 12);
      if (seen.has(id)) continue; seen.add(id);
      const d = dec(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
      const t = Date.parse(d);
      items.push({ id, title: dec(tag(b, 'title')), url, source: s.id, published: Number.isNaN(t) ? null : new Date(t).toISOString(), excerpt: cut((tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).replace(/^[\s\S]*?Abstract:\s*/, (m) => (/arXiv:\S+ Announce Type/.test(m) ? '' : m))) });
    }
  } catch (e) { errors.push({ source: s.id, error: String(e.message || e).slice(0, 200) }); }
}
const out = { date: today, fetched_at: new Date().toISOString(), errors, items };
writeFileSync(`data/${today}.json`, JSON.stringify(out, null, 1) + '\n');
const files = readdirSync('data').filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().slice(-3);
writeFileSync('data/latest.json', JSON.stringify({ latest: `${today}.json`, recent: files.map((f) => ({ file: f, count: JSON.parse(readFileSync(`data/${f}`, 'utf8')).items.length })) }, null, 1) + '\n');
console.log(`${items.length} items (day total), ${errors.length} errors`);
