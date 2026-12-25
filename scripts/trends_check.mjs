// 集計の形の検査。落ちたら commit しない
import { readFileSync, existsSync } from 'node:fs';
const bad = [];
const cfg = JSON.parse(readFileSync('trends/fields.json', 'utf8'));
const ok = ['id', 'group', 'ja', 'en', 'query', 'match', 'company'];
const ids = new Set(), groups = new Set(cfg.groups.map((g) => g.id));
for (const f of cfg.fields) {
  for (const k of Object.keys(f)) if (!ok.includes(k)) bad.push(`fields.json: 置かない項目 ${k}`);
  if (ids.has(f.id)) bad.push(`fields.json: id の重複 ${f.id}`); ids.add(f.id);
  if (!groups.has(f.group)) bad.push(`fields.json: group が無い ${f.id}`);
  if (/[,|]/.test(f.query)) bad.push(`fields.json: query に , や | は使えない ${f.id}`);
  try { new RegExp(f.match.join('|'), 'i'); } catch { bad.push(`fields.json: match が正規表現でない ${f.id}`); }
}
for (const e of JSON.parse(readFileSync('trends/events.json', 'utf8')).events) {
  if (!Number.isInteger(e.year) || !e.ja) bad.push(`events.json: 形が違う ${JSON.stringify(e).slice(0, 60)}`);
  for (const id of e.fields) if (!ids.has(id)) bad.push(`events.json: 分野が無い ${id}`);
}
const key = process.env.OPENALEX_API_KEY;
const contact = process.env.SEC_USER_AGENT; // SEC へ名乗る連絡先。公開するファイルに入っていたら止める
for (const f of ['data/trends/papers.json', 'data/trends/news.json', 'data/trends/patents.json', 'data/trends/funding.json', 'data/trends/forecast.json']) {
  if (!existsSync(f)) continue;
  const t = readFileSync(f, 'utf8');
  if (key && t.includes(key)) bad.push(`${f}: 鍵が入っている`);
  if (contact && (t.includes(contact) || contact.split(/\s+/).some((w) => w.includes('@') && t.includes(w)))) bad.push(`${f}: 連絡先が入っている`);
  if (f.endsWith('funding.json') && /[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)) bad.push(`${f}: メールアドレスらしい文字`);
  if (/api_key|authorization|bearer /i.test(t)) bad.push(`${f}: 鍵らしい文字`);
  const j = JSON.parse(t);
  if (f.endsWith('papers.json')) for (const x of j.fields) for (const [y, n] of Object.entries(x.counts)) if (!/^\d{4}$/.test(y) || !Number.isInteger(n) || n < 0) bad.push(`${f}: 数が変 ${x.id} ${y}`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('ok');
