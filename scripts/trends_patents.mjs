// 米国の公開出願（PatentsView の最終版・2024-12-31・CC BY 4.0・Zenodo）の題と要旨を分野の語で数え、data/trends/patents.json に書く。
// 元データは更新されないので、語を変えたときだけ手で回す。標準入力から TSV を読む: node trends_patents.mjs titles|abstracts < file.tsv
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
const OUT = 'data/trends/patents.json', TMP = '/tmp/patents_ids.json', pass = process.argv[2];
const cfg = JSON.parse(readFileSync('trends/fields.json', 'utf8'));
// 論文と同じ検索語（"a b" OR c）を正規表現にする。語の区切りで合わせ、複数形と - / 空白の違いは許す
export const toRe = (q) => new RegExp(`\\b(?:${q.split(/\s+OR\s+/).map((t) => t.replace(/"/g, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[- ]+/g, '[- ]').replace(/y$/, '(?:y|ie)')).join('|')})(?:s|es)?\\b`, 'i');
const res = cfg.fields.map((f) => [f.id, toRe(f.query)]);
if (pass === 'titles' || pass === 'abstracts') {
  const hit = pass === 'abstracts' && existsSync(TMP) ? JSON.parse(readFileSync(TMP, 'utf8')) : { fields: Object.fromEntries(res.map(([id]) => [id, []])), totals: {} };
  const sets = Object.fromEntries(res.map(([id]) => [id, new Set(hit.fields[id])]));
  const totals = hit.totals;
  let cur = null, n = 0, head = null;
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (!head) { head = line; console.error(`header: ${line.slice(0, 300)}`); continue; }
    const m = line.match(/^"?(\d{11})"?\t/); // 公開番号は 年 4 桁 + 7 桁。本文の途中で改行された行は前の番号に付ける
    if (m) { cur = m[1]; n++; if (pass === 'titles') { const y = cur.slice(0, 4); totals[y] = (totals[y] || 0) + 1; } }
    if (!cur) continue;
    for (const [id, re] of res) if (re.test(line)) sets[id].add(cur);
  }
  console.error(`${pass}: ${n} records`);
  if (!n) { console.error('no record matched the id pattern'); process.exit(1); }
  if (pass === 'titles') { writeFileSync(TMP, JSON.stringify({ fields: Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, [...s]])), totals })); process.exit(0); }
  const ys = Object.keys(totals).map(Number).filter((y) => y >= 2001 && y <= 2024).sort();
  const fields = cfg.fields.map((f) => { const counts = {}; for (const y of ys) counts[y] = 0; for (const id of sets[f.id]) { const y = +id.slice(0, 4); if (y in counts) counts[y]++; } return { id: f.id, query: f.query, counts }; });
  mkdirSync('data/trends', { recursive: true });
  writeFileSync(OUT, JSON.stringify({ source: 'PatentsView final release 2024-12-31 (USPTO), CC BY 4.0, https://zenodo.org/records/15783125', unit: 'US pre-grant published applications, by publication year, matched on title or abstract', built_at: new Date().toISOString(), first_year: ys[0], last_year: ys[ys.length - 1], complete_through: ys[ys.length - 1], totals: Object.fromEntries(ys.map((y) => [y, totals[y]])), fields }, null, 1) + '\n');
  for (const f of fields) console.error(`${f.id.padEnd(20)} ${Object.values(f.counts).reduce((a, b) => a + b, 0)}`);
}
