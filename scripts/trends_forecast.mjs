// 論文の「全体に占める割合」の先の見通しを、過去の似た動き（ほかの分野・ほかの年）から幅で出し、data/trends/forecast.json に書く。
// 過去の時点からやり直した当たり具合（バックテスト）も一緒に書く。乱数も学習も使わない
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
if (!existsSync('data/trends/papers.json')) { console.log('no papers.json yet'); process.exit(0); }
const P = JSON.parse(readFileSync('data/trends/papers.json', 'utf8'));
const L = 5, K = 8, PER_FIELD = 2, MINC = 30, HS = [1, 2, 3, 4, 5], BT = [1, 3, 5], LO = 0.2, HI = 0.8;
const T = P.complete_through, F0 = P.first_year;
// 割合の対数。件数が少ない年は使わない
const ls = (f, y) => { const c = f.counts[y], t = P.totals[y]; return c >= MINC && t ? Math.log(c / t) : null; };
// y 年までの L 年分の伸び（対数の差）。欠けがあれば null
const shape = (f, y) => { const v = []; for (let k = y - L + 1; k <= y; k++) { const a = ls(f, k - 1), b = ls(f, k); if (a == null || b == null) return null; v.push(b - a); } return v; };
const dist = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length);
const quant = (xs, q) => { const s = [...xs].sort((a, b) => a - b), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i); };
const median = (xs) => (xs.length ? quant(xs, 0.5) : null);
// origin 年の時点で分かっていること（t + h <= origin）だけから、似た例を選ぶ
function analogs(f, origin, h) {
  const me = shape(f, origin); if (!me) return null;
  const cand = [];
  for (const g of P.fields) {
    if (g.id === f.id) continue;
    for (let t = F0 + L; t + h <= origin; t++) { const s = shape(g, t), end = ls(g, t + h), start = ls(g, t); if (!s || end == null) continue; cand.push({ id: g.id, year: t, d: dist(me, s), move: end - start }); }
  }
  cand.sort((a, b) => a.d - b.d);
  const out = [], per = {};
  for (const c of cand) { if ((per[c.id] || 0) >= PER_FIELD) continue; per[c.id] = (per[c.id] || 0) + 1; out.push(c); if (out.length === K) break; }
  return out.length >= 4 ? out : null;
}
const trend = (f, origin) => { const a = ls(f, origin - 3), b = ls(f, origin); return a == null || b == null ? null : (b - a) / 3; };
const r3 = (x) => Math.round(x * 1000) / 1000;
// 距離の目安: 全分野・全年の「いちばん近い例までの距離」の分布
const allD = [];
for (const f of P.fields) for (let o = F0 + L + 3; o <= T; o++) { const a = analogs(f, o, 1); if (a) allD.push(a[0].d); }
const farLine = allD.length ? quant(allD, 0.9) : Infinity;
const fields = [];
const overall = Object.fromEntries(BT.map((h) => [h, { analog: [], flat: [], trend: [], hit: 0, n: 0 }]));
for (const f of P.fields) {
  const out = { id: f.id, origin: T };
  // 見通し（origin = いちばん新しい、そろった年）
  const fc = [];
  for (const h of HS) { const a = analogs(f, T, h); if (!a) break; const m = a.map((x) => x.move); fc.push({ h, year: T + h, lo: r3(Math.exp(quant(m, LO))), mid: r3(Math.exp(quant(m, 0.5))), hi: r3(Math.exp(quant(m, HI))) }); }
  if (fc.length) {
    const a = analogs(f, T, Math.min(3, fc.length));
    out.forecast = fc; out.analogs = a.slice(0, 5).map((x) => ({ id: x.id, year: x.year, d: r3(x.d) })); out.far = a[0].d > farLine;
  }
  // バックテスト: 過去の各年を起点にやり直し、実際の値と比べる（誤差は対数の差の絶対値）
  out.backtest = {};
  for (const h of BT) {
    const e = { analog: [], flat: [], trend: [] }; let hit = 0, n = 0;
    for (let o = F0 + L + 3; o + h <= T; o++) {
      const now = ls(f, o), real = ls(f, o + h), a = analogs(f, o, h), tr = trend(f, o);
      if (now == null || real == null || !a || tr == null) continue;
      const m = a.map((x) => x.move), act = real - now;
      e.analog.push(Math.abs(act - quant(m, 0.5))); e.flat.push(Math.abs(act)); e.trend.push(Math.abs(act - tr * h));
      if (act >= quant(m, LO) && act <= quant(m, HI)) hit++; n++;
    }
    if (n >= 3) { out.backtest[h] = { n, analog: r3(median(e.analog)), flat: r3(median(e.flat)), trend: r3(median(e.trend)), hit: r3(hit / n) }; const O = overall[h]; O.analog.push(...e.analog); O.flat.push(...e.flat); O.trend.push(...e.trend); O.hit += hit; O.n += n; }
  }
  fields.push(out);
}
const sum = Object.fromEntries(BT.map((h) => { const O = overall[h]; return [h, O.n ? { n: O.n, analog: r3(median(O.analog)), flat: r3(median(O.flat)), trend: r3(median(O.trend)), hit: r3(O.hit / O.n) } : null]; }));
writeFileSync('data/trends/forecast.json', JSON.stringify({ built_at: new Date().toISOString(), basis: 'share of all works (OpenAlex), yearly', origin: T, window: L, k: K, band: [LO, HI], note: 'errors are median absolute log differences; hit = share of actual values inside the band', overall: sum, fields }, null, 1) + '\n');
for (const h of BT) if (sum[h]) console.log(`h=${h}: n=${sum[h].n} analog=${sum[h].analog} flat=${sum[h].flat} trend=${sum[h].trend} hit=${sum[h].hit}`);
