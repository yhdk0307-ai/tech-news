// 米 SEC の Form D（私募の届け出）の四半期データから、社名に分野の語を含む会社の新しい届け出を数え、data/trends/funding.json に書く。
// 取得済みの四半期は取り直さない（直近 2 つだけ取り直す）。展開に unzip を使う
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const OUT = 'data/trends/funding.json', FIRST = 2008, TMP = '/tmp/formd';
const cfg = JSON.parse(readFileSync('trends/fields.json', 'utf8'));
const res = cfg.fields.filter((f) => f.company?.length).map((f) => [f.id, new RegExp(f.company.join('|'), 'i')]); // 社名の語が無い分野は数えない
const sig = JSON.stringify(cfg.fields.map((f) => [f.id, f.company]));
let prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
if (prev && prev.sig !== sig) prev = null; // 語を変えたら全部取り直す
// SEC は自動取得に連絡先つきの User-Agent を求める。連絡先はリポジトリの秘密（SEC_USER_AGENT）に置き、無ければリポジトリの URL を名乗る
const UA = process.env.SEC_USER_AGENT || `tech-news-trends (+https://github.com/${process.env.GITHUB_REPOSITORY || 'unknown'})`;
const now = new Date(), qNow = `${now.getUTCFullYear()}q${Math.floor(now.getUTCMonth() / 3) + 1}`;
const all = []; for (let y = FIRST; y <= now.getUTCFullYear(); y++) for (let q = 1; q <= 4; q++) if (`${y}q${q}` < qNow) all.push(`${y}q${q}`);
const quarters = { ...(prev?.quarters || {}) };
const redo = new Set(all.slice(-2));
const todo = all.filter((q) => !quarters[q] || redo.has(q));
// 連絡先はヘッダで送る（コマンドの引数に置かない）。エラーの文とログからは必ず取り除く
const clean = (t) => { let x = String(t ?? '').replace(/\s+/g, ' '); if (process.env.SEC_USER_AGENT) x = x.split(process.env.SEC_USER_AGENT).join('[contact]'); return x.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[contact]').slice(0, 160); };
async function download(url, to) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
function table(dir, name) {
  const p = walk(dir).find((p) => p.toUpperCase().endsWith(`${name}.TSV`)); if (!p) throw new Error(`${name}.tsv not found`);
  const lines = readFileSync(p, 'latin1').split(/\r?\n/), head = lines[0].split('\t').map((h) => h.trim().toUpperCase());
  return { head, rows: lines.slice(1).filter(Boolean).map((l) => l.split('\t')) };
}
const col = (t, ...names) => { for (const n of names) { const i = t.head.indexOf(n); if (i >= 0) return i; } throw new Error(`column ${names[0]} not found in ${t.head.join(',').slice(0, 200)}`); };
const errors = []; let shown = false, got = 0;
for (const q of todo) {
  rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
  let ok = false, last = '';
  for (const [dir, suf] of [['structureddata', '_d'], ['structureddata', '_d_0'], ['datastandardsinnovation', '_d'], ['datastandardsinnovation', '_d_0']]) {
    try {
      await download(`https://www.sec.gov/files/${dir}/data/form-d-data-sets/${q}${suf}.zip`, `${TMP}/q.zip`);
      execFileSync('unzip', ['-o', '-q', `${TMP}/q.zip`, '-d', TMP], { stdio: 'ignore' }); ok = true; break;
    } catch (e) { last = /^HTTP \d+$/.test(e.message) ? e.message : `failed: ${clean(e.name)}`; await sleep(400); }
  }
  if (!ok) { errors.push({ quarter: q, error: last }); if (!got) break; continue; } // 最初の四半期から取れないなら、続けても同じなので止める
  try {
    const sub = table(TMP, 'FORMDSUBMISSION'), iss = table(TMP, 'ISSUERS'), off = table(TMP, 'OFFERING');
    if (!shown) { shown = true; console.log(`columns: ${sub.head.join(',')} | ${iss.head.join(',')} | ${off.head.slice(0, 30).join(',')}`); }
    const a = col(sub, 'ACCESSIONNUMBER'), t = col(sub, 'SUBMISSIONTYPE');
    const fresh = new Set(sub.rows.filter((r) => r[t]?.trim() === 'D').map((r) => r[a])); // 訂正（D/A）は数えない
    const oa = col(off, 'ACCESSIONNUMBER'), og = col(off, 'INDUSTRYGROUPTYPE'), os = col(off, 'TOTALAMOUNTSOLD');
    const offer = new Map(off.rows.map((r) => [r[oa], [r[og] || '', Number(r[os]) || 0]]));
    const ia = col(iss, 'ACCESSIONNUMBER'), ie = col(iss, 'ENTITYNAME'), ip = iss.head.indexOf('IS_PRIMARYISSUER_FLAG');
    const d = { all: [0, 0], fields: {} }, seen = new Set();
    for (const r of iss.rows) {
      const acc = r[ia]; if (!fresh.has(acc) || seen.has(acc)) continue;
      if (ip >= 0 && !/^(Y|YES|1|TRUE)$/i.test((r[ip] || '').trim())) continue;
      seen.add(acc);
      const [grp, sold] = offer.get(acc) || ['', 0];
      if (/pooled investment fund/i.test(grp)) continue; // ファンドは除く（事業をする会社だけ）
      d.all[0]++; d.all[1] += sold;
      for (const [id, re] of res) if (re.test(r[ie] || '')) { const v = (d.fields[id] ||= [0, 0]); v[0]++; v[1] += sold; }
    }
    if (!d.all[0]) throw new Error('no rows counted');
    quarters[q] = d; got++;
  } catch (e) { errors.push({ quarter: q, error: clean(e.message) }); }
  await sleep(300);
}
rmSync(TMP, { recursive: true, force: true });
if (!Object.keys(quarters).length) { console.error(clean(`nothing fetched: ${errors.slice(0, 3).map((e) => `${e.quarter} ${e.error}`).join(' / ')}`)); process.exit(1); }
mkdirSync('data/trends', { recursive: true });
writeFileSync(OUT, JSON.stringify({ source: 'SEC Form D data sets (https://www.sec.gov/dera/data/form-d)', unit: 'new Form D notices (not amendments), pooled investment funds excluded, issuer name matched; [count, total amount sold in USD]', updated_at: now.toISOString(), sig, quarters: Object.fromEntries(Object.entries(quarters).sort()), errors }, null, 1) + '\n');
console.log(`${got} quarters fetched, ${Object.keys(quarters).length} stored, ${errors.length} errors`);
for (const e of errors.slice(0, 8)) console.log(clean(`  ${e.quarter}: ${e.error}`));
