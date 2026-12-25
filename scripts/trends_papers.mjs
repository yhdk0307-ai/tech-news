// 分野ごとの年別の論文数を OpenAlex から取り、data/trends/papers.json に書く。
// 鍵（OPENALEX_API_KEY）は任意。あれば Authorization ヘッダで送る（URL・ログに出さない）
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
const API = 'https://api.openalex.org/works', OUT = 'data/trends/papers.json', FIRST = 2000, MIN_DAYS = 6;
const cfg = JSON.parse(readFileSync('trends/fields.json', 'utf8'));
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
const now = new Date(), thisYear = now.getUTCFullYear();
const prevOf = (f) => prev?.fields?.find((p) => p.id === f.id && p.query === f.query);
if (prev && !process.env.FORCE && now - Date.parse(prev.fetched_at) < MIN_DAYS * 864e5 && cfg.fields.every(prevOf) && cfg.fields.length === prev.fields.length && !prev.errors?.length) {
  // 取り直さない。名前や社名の語だけ変わったときは、その写しだけ直す
  const next = { ...prev, groups: cfg.groups, fields: cfg.fields.map((f) => ({ ...prevOf(f), ja: f.ja, en: f.en, group: f.group, company: f.company || [] })) };
  if (JSON.stringify(next) !== JSON.stringify(prev)) writeFileSync(OUT, JSON.stringify(next, null, 1) + '\n');
  console.log(`skip: fetched ${prev.fetched_at} (within ${MIN_DAYS} days)`); process.exit(0);
}
const key = process.env.OPENALEX_API_KEY || '';
const headers = { 'user-agent': 'tech-news-trends/1.0 (+github actions)', ...(key ? { authorization: `Bearer ${key}` } : {}) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let cost = 0;
async function call(params) {
  const u = new URL(API);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  for (let i = 0; i < 4; i++) {
    let r;
    try { r = await fetch(u, { headers, signal: AbortSignal.timeout(60000) }); } catch (e) { if (i === 3) throw new Error(`network: ${e.name}`); await sleep(10000 * (i + 1)); continue; }
    if (r.ok) { const j = await r.json(); cost += j.meta?.cost_usd || 0; return j; }
    if (r.status === 429 || r.status >= 500) { await sleep(20000 * (i + 1)); continue; }
    const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e;
  }
  const e = new Error('HTTP 429/5xx (retries exhausted)'); e.busy = true; throw e;
}
const BASE = `from_publication_date:${FIRST}-01-01`;
const byYear = (j) => {
  const o = {};
  for (const g of j.group_by || []) { const y = +g.key; if (y >= FIRST && y <= thisYear) o[y] = g.count; }
  return o;
};
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
// 題と要旨だけを探す指定を先に試し、通らなければ次の書き方へ
const MODES = [
  ['search.title_and_abstract', (q) => ({ 'search.title_and_abstract': q, filter: BASE })],
  ['title_and_abstract.search', (q) => ({ filter: `title_and_abstract.search:${q},${BASE}` })],
  ['search', (q) => ({ search: q, filter: BASE })],
];
const errors = [];
let totals;
try { totals = byYear(await call({ filter: BASE, group_by: 'publication_year' })); if (!sum(totals)) throw new Error('empty totals'); }
catch (e) { if (!prev) { console.error(`totals failed: ${e.message}`); process.exit(1); } totals = prev.totals; errors.push({ id: '_totals', error: e.message }); }
const total = sum(totals), fields = [];
let first = 0, busy = false; // 断られ続けたら（1 日の枠切れなど）残りは前回の値のままにして、次の回に取り直す
for (const f of cfg.fields) {
  const base = { id: f.id, ja: f.ja, en: f.en, group: f.group, query: f.query, company: f.company || [] };
  let done = null, last = busy ? 'skipped (service busy or daily budget used)' : '';
  for (let k = 0; k < MODES.length && !done && !busy; k++) {
    const [name, build] = MODES[(first + k) % MODES.length];
    try {
      const counts = byYear(await call({ ...build(f.query), group_by: 'publication_year' }));
      const s = sum(counts);
      if (!s) { last = `${name}: empty`; continue; }
      if (s > total * 0.5) { last = `${name}: search was ignored`; continue; } // 検索が効かず全件が返った
      done = { ...base, mode: name, fetched_at: now.toISOString(), counts }; first = (first + k) % MODES.length;
    } catch (e) { last = `${name}: ${e.message}`; if (e.busy) busy = true; if (e.status !== 400 && e.status !== 403 && e.status !== 404) break; }
  }
  if (done) fields.push(done);
  else { errors.push({ id: f.id, error: last.slice(0, 120) }); const p = prevOf(f); if (p) fields.push({ ...p, ...base }); }
  await sleep(300);
}
if (!fields.length) { console.error(`no field fetched: ${errors.map((e) => e.error).join(' / ')}`); process.exit(1); }
mkdirSync('data/trends', { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: 'OpenAlex (https://openalex.org), CC0', fetched_at: now.toISOString(), first_year: FIRST, last_year: thisYear, complete_through: thisYear - 1, groups: cfg.groups, totals, fields, errors }, null, 1) + '\n');
console.log(`${fields.length} fields, ${errors.length} errors, cost $${cost.toFixed(4)}${key ? ' (with key)' : ' (no key)'}`);
for (const e of errors) console.log(`  ${e.id}: ${e.error}`);
