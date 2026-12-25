// 技術分野の動き: 集計済みの JSON を読んで描くだけ（外部の部品は使わない）
'use strict';
const NS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const S = { sel: [], slot: {}, from: 2010, year: null, mode: 'share', align: false, heat: 'peak', hm: 'papers' };
let P, N, E, T, D, FC, F = {}, MET = {}; // papers / news / events / id → field
const SLOTS = ['--s1', '--s2', '--s3'], MAXSEL = 3, WIN = 3, MINC = 20, TAKEOFF = 1000;

const svg = (tag, a = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]); for (const c of kids) e.append(c); return e; };
const el = (tag, a = {}, ...kids) => { const e = document.createElement(tag); for (const k in a) if (a[k] != null) { if (k === 'class') e.className = a[k]; else e.setAttribute(k, a[k]); } for (const c of kids) e.append(c); return e; };
const css = (v) => getComputedStyle($('.viz-root')).getPropertyValue(v).trim();
const dark = () => false; // 端末の設定によらず明るい画面で出す
const num = (n) => Math.round(n).toLocaleString('ja-JP');
const compact = (n) => (n >= 1e4 ? `${+(n / 1e4).toPrecision(2)}万` : num(n));
const pct = (g, d = 0) => `${g >= 0 ? '+' : '−'}${Math.abs(g * 100).toFixed(d)}%`;
const tw = (s, fs = 11) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? fs : fs * 0.58), 0);
const color = (id) => (id in S.slot ? `var(${SLOTS[S.slot[id]]})` : 'var(--mute)');
const cnt = (f, y) => f.counts[y] ?? 0;
const growth = (c, y) => { const a = c[y - WIN], b = c[y]; return a >= MINC && b >= MINC ? (b / a) ** (1 / WIN) - 1 : null; };
const years = (to = P.complete_through) => { const a = []; for (let y = S.from; y <= to; y++) a.push(y); return a; };
function ticks(lo, hi, n = 5) {
  const span = hi - lo || 1, step0 = 10 ** Math.floor(Math.log10(span / n)), m = span / n / step0;
  const step = step0 * (m >= 5 ? 10 : m >= 2 ? 5 : m >= 1 ? 2 : 1), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(10));
  return out;
}

// ---- 吹き出し ----
const tip = $('#tip');
function showTip(ev, html) {
  tip.innerHTML = html; tip.hidden = false;
  const r = tip.getBoundingClientRect(), x = Math.min(ev.clientX + 14, innerWidth - r.width - 8), y = ev.clientY + 16 + r.height > innerHeight ? ev.clientY - r.height - 12 : ev.clientY + 16;
  tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${Math.max(8, y)}px`;
}
const hideTip = () => { tip.hidden = true; };
const hover = (node, html) => { node.addEventListener('pointermove', (ev) => showTip(ev, html())); node.addEventListener('pointerleave', hideTip); };
const sw = (id) => `<i class="sw" style="background:${color(id)}"></i>`;

// ---- 選ぶ ----
function toggle(id) {
  if (id in S.slot) { delete S.slot[id]; S.sel = S.sel.filter((x) => x !== id); }
  else {
    if (S.sel.length >= MAXSEL) delete S.slot[S.sel.shift()];
    const used = new Set(Object.values(S.slot)); S.slot[id] = [0, 1, 2].find((i) => !used.has(i)); S.sel.push(id);
  }
  render();
}
function seg(node, opts, get, set) {
  node.replaceChildren(...opts.map(([v, label]) => { const b = el('button', { type: 'button', 'aria-pressed': String(get() === v) }, label); b.onclick = () => { set(v); render(); }; return b; }));
}
function chips() {
  const out = [];
  for (const g of P.groups) {
    out.push(el('span', { class: 'g' }, g.ja));
    for (const f of P.fields.filter((f) => f.group === g.id)) {
      const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(f.id in S.slot) });
      if (f.id in S.slot) b.append(el('i', { class: 'sw', style: `background:${color(f.id)}` }));
      b.append(f.ja); b.onclick = () => toggle(f.id); out.push(b);
    }
  }
  $('#chips').replaceChildren(...out);
}

// ---- 要約 ----
function tiles() {
  const y = P.complete_through, rows = P.fields.map((f) => ({ f, g: growth(f.counts, y) })).filter((r) => r.g != null).sort((a, b) => b.g - a.g);
  const big = [...P.fields].sort((a, b) => cnt(b, y) - cnt(a, y))[0];
  const t = (l, v, d) => el('div', { class: 'tile' }, el('div', { class: 'l' }, l), el('div', { class: 'v' }, v), el('div', { class: 'd' }, d));
  const out = [];
  if (rows.length) out.push(t(`いちばん伸びている分野（${y} 年まで）`, rows[0].f.ja, `論文数が年平均 ${pct(rows[0].g)}（直近 ${WIN} 年）`));
  if (big) out.push(t(`いちばん論文が多い分野（${y} 年）`, big.ja, `${num(cnt(big, y))} 本`));
  if (rows.length > 1) { const r = rows[rows.length - 1]; out.push(t(`いちばん伸びが弱い分野（${y} 年まで）`, r.f.ja, `論文数が年平均 ${pct(r.g)}（直近 ${WIN} 年）`)); }
  $('#tiles').replaceChildren(...out);
}

// ---- ① 位置図 ----
function scatter() {
  const box = $('#scatter'), W = Math.max(300, box.clientWidth), H = Math.min(460, Math.max(300, W * 0.52)), m = { l: 46, r: 16, t: 14, b: 34 };
  const yMin = Math.max(P.first_year + WIN, S.from), yMax = P.complete_through;
  S.year = Math.min(yMax, Math.max(yMin, S.year ?? yMax));
  const sl = $('#year'); sl.min = yMin; sl.max = yMax; sl.value = S.year; $('#yearOut').textContent = `${S.year} 年`;
  // 軸は全期間で固定する（年を動かしても目盛りが変わらない）
  let cLo = Infinity, cHi = 0, gLo = -0.1, gHi = 0.3;
  for (const f of P.fields) for (let y = yMin; y <= yMax; y++) { const c = cnt(f, y), g = growth(f.counts, y); if (g == null) continue; cLo = Math.min(cLo, c); cHi = Math.max(cHi, c); gLo = Math.min(gLo, g); gHi = Math.max(gHi, g); }
  if (!cHi) { box.replaceChildren(el('p', { class: 'err' }, 'データがありません')); return; }
  gLo = Math.max(-0.5, gLo); // 縦は倍率の対数の目盛り（+100% と −50% が同じ幅）。数倍に伸びる分野があっても他がつぶれない
  const lx0 = Math.floor(Math.log10(cLo)), lx1 = Math.ceil(Math.log10(cHi));
  const X = (c) => m.l + ((Math.log10(c) - lx0) / (lx1 - lx0)) * (W - m.l - m.r);
  const L = (v) => Math.log(1 + v), y0 = gLo - 0.03, y1 = gHi * 1.12 + 0.03;
  const yt = [-0.4, -0.2, 0, 0.25, 0.5, 1, 2, 4, 8, 16].filter((v) => v >= y0 && v <= y1);
  const Y = (g) => m.t + (1 - (L(Math.max(y0, Math.min(g, y1))) - L(y0)) / (L(y1) - L(y0))) * (H - m.t - m.b);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${S.year} 年の論文数と伸び率` });
  for (const v of yt) { g.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--axis)' : 'var(--grid)' })); g.append(Object.assign(svg('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }), { textContent: pct(v) })); }
  for (let p = lx0; p <= lx1; p++) { const x = X(10 ** p); g.append(svg('line', { x1: x, x2: x, y1: m.t, y2: H - m.b, stroke: 'var(--grid)' })); g.append(Object.assign(svg('text', { x, y: H - m.b + 15, 'text-anchor': p === lx1 ? 'end' : 'middle' }), { textContent: compact(10 ** p) })); }
  g.append(Object.assign(svg('text', { x: W - m.r, y: H - 4, 'text-anchor': 'end' }), { textContent: '1 年の論文数（対数の目盛り）→' }));
  // 全論文の伸び（基準の線）
  const tg = growth(P.totals, S.year);
  if (tg != null) { g.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(tg), y2: Y(tg), stroke: 'var(--text2)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' })); g.append(Object.assign(svg('text', { x: W - m.r - 2, y: Y(tg) - 5, 'text-anchor': 'end' }), { textContent: `全分野の論文 ${pct(tg)}` })); }
  const pts = P.fields.map((f) => ({ f, c: cnt(f, S.year), g: growth(f.counts, S.year) })).filter((p) => p.g != null);
  pts.sort((a, b) => (a.f.id in S.slot) - (b.f.id in S.slot));
  for (const p of pts.filter((p) => p.f.id in S.slot)) { // 尾
    const tr = []; for (let y = S.year - 5; y <= S.year; y++) { const gg = growth(p.f.counts, y); if (gg != null && y >= P.first_year + WIN) tr.push(`${X(cnt(p.f, y)).toFixed(1)},${Y(gg).toFixed(1)}`); }
    if (tr.length > 1) g.append(svg('polyline', { points: tr.join(' '), fill: 'none', stroke: color(p.f.id), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.45 }));
  }
  const placed = [];
  const fits = (b) => b.x0 >= m.l && b.x1 <= W - 2 && b.y0 >= 2 && !placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
  for (const p of pts) placed.push({ x0: X(p.c) - 8, x1: X(p.c) + 8, y0: Y(p.g) - 8, y1: Y(p.g) + 8 });
  const labels = [];
  for (const p of [...pts].reverse()) { // 選んだ分野の名前を先に置く
    const on = p.f.id in S.slot, w = tw(p.f.ja) + 4, x = X(p.c), y = Y(p.g);
    for (const [dx, dy, anchor] of [[10, 4, 'start'], [-10, 4, 'end'], [0, -11, 'middle'], [0, 19, 'middle']]) {
      const x0 = anchor === 'start' ? x + dx : anchor === 'end' ? x + dx - w : x - w / 2, b = { x0, x1: x0 + w, y0: y + dy - 10, y1: y + dy + 3 };
      if (!fits(b)) continue;
      placed.push(b); labels.push(Object.assign(svg('text', { x: x + dx, y: y + dy, 'text-anchor': anchor, class: on ? 'strong' : null }), { textContent: p.f.ja })); break;
    }
  }
  for (const p of pts) {
    const on = p.f.id in S.slot;
    const c = svg('circle', { cx: X(p.c), cy: Y(p.g), r: on ? 7 : 5, fill: color(p.f.id), stroke: 'var(--surface)', 'stroke-width': 2, style: 'cursor:pointer' });
    const hit = svg('circle', { cx: X(p.c), cy: Y(p.g), r: 14, fill: 'transparent', style: 'cursor:pointer', tabindex: 0, role: 'button', 'aria-label': `${p.f.ja} ${num(p.c)} 本 ${pct(p.g)}` });
    hover(hit, () => `<b>${p.f.ja}</b>（${S.year} 年）<div class="r"><span>論文数</span><span>${num(p.c)} 本</span></div><div class="r"><span>直近 ${WIN} 年の年平均</span><span>${pct(p.g)}</span></div>`);
    hit.onclick = () => toggle(p.f.id); hit.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(p.f.id); } };
    g.append(c, hit);
  }
  g.append(...labels);
  box.replaceChildren(g);
}

// ---- ② 推移 ----
function lineChart() {
  const box = $('#line'), W = Math.max(300, box.clientWidth), H = Math.min(380, Math.max(260, W * 0.42));
  const ids = S.sel.filter((id) => F[id]);
  $('#legend').replaceChildren(...ids.map((id) => { const s = el('span'); s.innerHTML = `${sw(id)}${F[id].ja}`; return s; }), el('span', { class: 'm' }, `破線は ${P.last_year} 年（集計の途中）`));
  if (!ids.length) { box.replaceChildren(el('p', { class: 'err' }, '分野を選ぶと、ここに推移が出ます。')); $('#events').replaceChildren(); return; }
  const val = (f, y) => { const c = f.counts[y]; if (c == null) return null; if (S.mode === 'share') return P.totals[y] ? (c / P.totals[y]) * 100 : null; if (S.mode === 'index') { let mx = 0; for (let k = P.first_year; k <= P.complete_through; k++) mx = Math.max(mx, cnt(f, k)); return mx ? (c / mx) * 100 : null; } return c; };
  const fmt = (v) => (S.mode === 'count' ? `${num(v)} 本` : S.mode === 'share' ? `${v.toFixed(v < 1 ? 3 : 2)}%` : v.toFixed(0));
  const t0 = (f) => { for (let y = P.first_year; y <= P.complete_through; y++) if (cnt(f, y) >= TAKEOFF) return y; return null; };
  const series = ids.map((id) => {
    const f = F[id], base = S.align ? t0(f) : 0, pts = [];
    if (S.align && base == null) return { id, f, pts, base };
    for (let y = S.align ? base : S.from; y <= P.last_year; y++) { const v = val(f, y); if (v != null) pts.push({ x: y - base, y, v, part: y > P.complete_through }); }
    return { id, f, pts, base };
  });
  const all = series.flatMap((s) => s.pts);
  if (!all.length) { box.replaceChildren(el('p', { class: 'err' }, `選んだ分野は、まだ年 ${num(TAKEOFF)} 本に届いていません。`)); $('#events').replaceChildren(); return; }
  const xLo = Math.min(...all.map((p) => p.x)), xHi = Math.max(...all.map((p) => p.x)), vHi = Math.max(...all.map((p) => p.v));
  const yt = ticks(0, vHi, 5), top = Math.max(vHi, yt[yt.length - 1]);
  const lab = (v) => (S.mode === 'count' ? compact(v) : S.mode === 'share' ? `${+v.toPrecision(3)}%` : String(v));
  const endW = W > 560 ? Math.max(...series.map((s) => tw(s.f.ja))) + 14 : 12;
  const m = { l: Math.max(...yt.map((v) => tw(lab(v)))) + 14, r: endW, t: S.align ? 12 : 30, b: 34 };
  const X = (x) => m.l + ((x - xLo) / (xHi - xLo || 1)) * (W - m.l - m.r), Y = (v) => m.t + (1 - v / top) * (H - m.t - m.b);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': '選んだ分野の推移' });
  for (const v of yt) { g.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? 'var(--axis)' : 'var(--grid)' })); g.append(Object.assign(svg('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }), { textContent: lab(v) })); }
  const stepX = Math.max(1, Math.ceil((xHi - xLo) / Math.max(2, Math.floor((W - m.l - m.r) / 52))));
  for (let x = xLo; x <= xHi; x++) if ((x - xLo) % stepX === 0) g.append(Object.assign(svg('text', { x: X(x), y: H - m.b + 15, 'text-anchor': 'middle' }), { textContent: S.align ? `${x} 年目` : x }));
  g.append(Object.assign(svg('text', { x: W - m.r, y: H - 4, 'text-anchor': 'end' }), { textContent: S.align ? `論文が年 ${num(TAKEOFF)} 本を超えた年を 0 年目とした年数 →` : '' }));
  // 出来事
  const evs = S.align ? [] : E.filter((e) => e.year >= S.from && e.year <= P.last_year && e.fields.some((id) => id in S.slot)).sort((a, b) => a.year - b.year);
  const byYear = new Map(); for (const e of evs) (byYear.get(e.year) || byYear.set(e.year, []).get(e.year)).push(e);
  let n = 0; const list = [];
  for (const [y, arr] of byYear) {
    n++; g.append(svg('line', { x1: X(y), x2: X(y), y1: m.t - 6, y2: H - m.b, stroke: 'var(--axis)' }));
    g.append(svg('circle', { cx: X(y), cy: m.t - 15, r: 9, fill: 'var(--surface)', stroke: 'var(--axis)' }), Object.assign(svg('text', { x: X(y), y: m.t - 11, 'text-anchor': 'middle' }), { textContent: n }));
    for (const e of arr) { const li = el('li'); li.innerHTML = `<span class="n">${n}</span><span class="y">${y}</span><span>${e.fields.filter((id) => id in S.slot).map((id) => sw(id)).join('')}${e.ja}</span>`; list.push(li); }
  }
  $('#events').replaceChildren(...list);
  const ends = [];
  for (const s of series) {
    if (!s.pts.length) continue;
    const full = s.pts.filter((p) => !p.part), d = (a) => a.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
    if (full.length > 1) g.append(svg('path', { d: d(full), fill: 'none', stroke: color(s.id), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const part = s.pts.filter((p) => p.part), lastFull = full[full.length - 1];
    if (part.length && lastFull) { g.append(svg('path', { d: d([lastFull, ...part]), fill: 'none', stroke: color(s.id), 'stroke-width': 2, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' })); const q = part[part.length - 1]; g.append(svg('circle', { cx: X(q.x), cy: Y(q.v), r: 4, fill: 'var(--surface)', stroke: color(s.id), 'stroke-width': 2 })); }
    if (lastFull) { g.append(svg('circle', { cx: X(lastFull.x), cy: Y(lastFull.v), r: 4.5, fill: color(s.id), stroke: 'var(--surface)', 'stroke-width': 2 })); const e = s.pts[s.pts.length - 1]; ends.push({ s, x: X(e.x), y: Y(e.v) }); }
  }
  if (W > 560) { // 線の右端に名前。重なるときは上下にずらして細い線でつなぐ
    ends.sort((a, b) => a.y - b.y); let prev = -99;
    for (const e of ends) { const ly = Math.max(e.y, prev + 14); prev = ly; if (ly - e.y > 2) g.append(svg('line', { x1: e.x + 6, x2: e.x + 11, y1: e.y, y2: ly, stroke: 'var(--axis)' })); g.append(Object.assign(svg('text', { x: e.x + 12, y: ly + 4, class: 'strong' }), { textContent: e.s.f.ja })); }
  }
  // 十字線
  const cross = svg('line', { y1: m.t - 6, y2: H - m.b, stroke: 'var(--text2)', visibility: 'hidden' }), dots = svg('g');
  const hit = svg('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, fill: 'transparent' });
  hit.addEventListener('pointermove', (ev) => {
    const r = g.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W, x = Math.round(xLo + ((px - m.l) / (W - m.l - m.r)) * (xHi - xLo));
    if (x < xLo || x > xHi) return;
    cross.setAttribute('x1', X(x)); cross.setAttribute('x2', X(x)); cross.setAttribute('visibility', 'visible'); dots.replaceChildren();
    const rows = series.map((s) => { const p = s.pts.find((p) => p.x === x); if (!p) return ''; dots.append(svg('circle', { cx: X(x), cy: Y(p.v), r: 4.5, fill: color(s.id), stroke: 'var(--surface)', 'stroke-width': 2 })); return `<div class="r">${sw(s.id)}<span>${s.f.ja}${S.align ? `（${p.y}）` : ''}</span><span>${fmt(p.v)}${p.part ? '（途中）' : ''}</span></div>`; }).join('');
    const ev2 = byYear.get(x);
    showTip(ev, `<b>${S.align ? `${x} 年目` : `${x} 年`}</b>${rows}${ev2 ? `<div class="m">${ev2.map((e) => e.ja).join('<br>')}</div>` : ''}`);
  });
  hit.addEventListener('pointerleave', () => { hideTip(); cross.setAttribute('visibility', 'hidden'); dots.replaceChildren(); });
  g.append(cross, dots, hit);
  box.replaceChildren(g);
}

// ---- 指標（論文・特許・資金）を同じ形にそろえる ----
const MIN_TOTAL = 30; // 全期間でこれより少ない分野は「データなし」にする
function buildMetrics() {
  const mk = (label, unit, first, complete, totals, counts) => ({ label, unit, first, complete, totals, counts, none: new Set(P.fields.filter((f) => Object.values(counts[f.id] || {}).reduce((a, b) => a + b, 0) < MIN_TOTAL).map((f) => f.id)) });
  MET = { papers: mk('論文', '本', P.first_year, P.complete_through, P.totals, Object.fromEntries(P.fields.map((f) => [f.id, f.counts]))) };
  if (T?.fields?.length) MET.patents = mk('特許', '件', T.first_year, T.complete_through, T.totals, Object.fromEntries(T.fields.map((f) => [f.id, f.counts])));
  if (D?.quarters) {
    const qs = Object.keys(D.quarters).sort(), totals = {}, counts = {}, nq = {};
    for (const q of qs) { const y = +q.slice(0, 4), d = D.quarters[q]; nq[y] = (nq[y] || 0) + 1; totals[y] = (totals[y] || 0) + d.all[0]; for (const [id, v] of Object.entries(d.fields)) (counts[id] ||= {})[y] = (counts[id][y] || 0) + v[0]; }
    const ys = Object.keys(nq).map(Number).sort(), full = ys.filter((y) => nq[y] === 4);
    for (const f of P.fields) { counts[f.id] ||= {}; for (const y of ys) counts[f.id][y] ||= 0; }
    if (full.length) MET.funding = Object.assign(mk('資金調達', '件', full[0], full[full.length - 1], totals, counts), { lastQ: qs[qs.length - 1] });
  }
}
const mshare = (m, id, y) => (m.totals[y] ? (m.counts[id]?.[y] ?? 0) / m.totals[y] : null);

// ---- ③ 論文・特許・資金の順番 ----
const DASH = { papers: null, patents: '7 4', funding: '1.5 5' };
function order() {
  const box = $('#order'), ids = S.sel.filter((id) => F[id]), keys = Object.keys(MET);
  $('#orderLegend').innerHTML = keys.map((k) => `<span><svg width="30" height="10"><line x1="1" x2="29" y1="5" y2="5" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" ${DASH[k] ? `stroke-dasharray="${DASH[k]}"` : ''}/></svg>${MET[k].label}</span>`).join('') + '<span class="m">それぞれのピークを 100 とした高さ（全体に占める割合で計算）</span>';
  if (!ids.length) { box.replaceChildren(el('p', { class: 'err' }, '分野を選ぶと、ここに出ます。')); return; }
  const x0 = S.from, x1 = Math.max(...keys.map((k) => MET[k].complete));
  const out = [];
  for (const id of ids) {
    const W = Math.max(280, Math.min(520, box.clientWidth / Math.min(ids.length, box.clientWidth > 900 ? 3 : box.clientWidth > 600 ? 2 : 1) - 16)), H = 200, m = { l: 30, r: 20, t: 8, b: 22 };
    const X = (y) => m.l + ((y - x0) / (x1 - x0 || 1)) * (W - m.l - m.r), Y = (v) => m.t + (1 - v / 100) * (H - m.t - m.b);
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${F[id].ja} の論文・特許・資金` });
    for (const v of [0, 50, 100]) { g.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v ? 'var(--grid)' : 'var(--axis)' })); g.append(Object.assign(svg('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }), { textContent: v })); }
    const step = Math.max(1, Math.ceil((x1 - x0) / Math.max(2, Math.floor((W - m.l - m.r) / 48))));
    for (let y = x0; y <= x1; y++) if ((y - x0) % step === 0) g.append(Object.assign(svg('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }), { textContent: y }));
    const facts = [], ser = {};
    for (const k of keys) {
      const M = MET[k];
      if (M.none.has(id)) { facts.push(`<span><b>${M.label}</b> データなし</span>`); continue; }
      let mx = 0, py = null; for (let y = M.first; y <= M.complete; y++) { const v = mshare(M, id, y); if (v > mx) { mx = v; py = y; } }
      if (!mx) { facts.push(`<span><b>${M.label}</b> データなし</span>`); continue; }
      const pts = []; let rise = null;
      for (let y = M.first; y <= M.complete; y++) { const v = (mshare(M, id, y) / mx) * 100; if (rise == null && v >= 25) rise = y; if (y >= x0) pts.push({ y, v, n: M.counts[id][y] ?? 0 }); }
      ser[k] = pts;
      if (pts.length > 1) g.append(svg('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.y).toFixed(1)},${Y(p.v).toFixed(1)}`).join(''), fill: 'none', stroke: color(id), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': DASH[k] }));
      if (py >= x0) g.append(svg('circle', { cx: X(py), cy: Y(100), r: 4, fill: color(id), stroke: 'var(--surface)', 'stroke-width': 2 }));
      facts.push(`<span><b>${M.label}</b> 立ち上がり ${rise === M.first ? `${rise} 年より前` : `${rise} 年`}・ピーク ${py} 年${py === M.complete ? '（最新）' : ''}</span>`);
    }
    const cross = svg('line', { y1: m.t, y2: H - m.b, stroke: 'var(--text2)', visibility: 'hidden' }), hit = svg('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, fill: 'transparent' });
    hit.addEventListener('pointermove', (ev) => {
      const r = g.getBoundingClientRect(), y = Math.round(x0 + ((((ev.clientX - r.left) / r.width) * W - m.l) / (W - m.l - m.r)) * (x1 - x0)); if (y < x0 || y > x1) return;
      cross.setAttribute('x1', X(y)); cross.setAttribute('x2', X(y)); cross.setAttribute('visibility', 'visible');
      showTip(ev, `<b>${F[id].ja}</b>（${y} 年）${keys.map((k) => { const p = ser[k]?.find((p) => p.y === y); return `<div class="r"><span>${MET[k].label}</span><span>${p ? `${num(p.n)} ${MET[k].unit}・${p.v.toFixed(0)}` : '—'}</span></div>`; }).join('')}`);
    });
    hit.addEventListener('pointerleave', () => { hideTip(); cross.setAttribute('visibility', 'hidden'); });
    g.append(cross, hit);
    const h3 = el('h3'); h3.innerHTML = `${sw(id)}${F[id].ja}`;
    const fx = el('div', { class: 'facts' }); fx.innerHTML = facts.join('');
    out.push(el('div', { class: 'panel' }, h3, g, fx));
  }
  box.replaceChildren(...out);
}

// ---- ④ 先の見通し（論文の割合。過去の似た動きから幅で出す）----
const times = (x) => `${x.toFixed(2)} 倍`, errp = (e) => `±${Math.round((Math.exp(e) - 1) * 100)}%`;
function forecast() {
  const box = $('#fc'), ids = S.sel.filter((id) => F[id]);
  if (!FC?.fields) { $('#s4').hidden = true; $('#fcNav').hidden = true; return; }
  const O = FC.overall?.[3], T0 = FC.origin;
  $('#fcSum').innerHTML = O ? `過去の各年を起点にやり直した結果（3 年先・全分野で ${O.n} 回）: 外れ方の中央値は、この方法 ${errp(O.analog)}、「今のまま横ばい」${errp(O.flat)}、「直近 3 年の伸びが続く」${errp(O.trend)}。実際の値が幅に入ったのは ${Math.round(O.hit * 100)}% でした。` : '';
  if (!ids.length) { box.replaceChildren(el('p', { class: 'err' }, '分野を選ぶと、ここに出ます。')); return; }
  const out = [];
  for (const id of ids) {
    const fc = FC.fields.find((x) => x.id === id), f = F[id], h3 = el('h3'); h3.innerHTML = `${sw(id)}${f.ja}`;
    if (!fc?.forecast?.length) { out.push(el('div', { class: 'panel' }, h3, el('p', { class: 'err' }, '見通しなし（年ごとの件数が少ない、または似た例が足りない）'))); continue; }
    const W = Math.max(280, Math.min(520, box.clientWidth / Math.min(ids.length, box.clientWidth > 900 ? 3 : box.clientWidth > 600 ? 2 : 1) - 16)), H = 210, m = { l: 34, r: 20, t: 10, b: 22 };
    const sh = (y) => (P.totals[y] && f.counts[y] ? f.counts[y] / P.totals[y] : null), base = sh(T0), x0 = T0 - 8, x1 = T0 + fc.forecast.length;
    const hist = []; for (let y = x0; y <= T0; y++) { const v = sh(y); if (v != null) hist.push({ y, v: (v / base) * 100 }); }
    const band = fc.forecast.map((p) => ({ y: p.year, lo: p.lo * 100, mid: p.mid * 100, hi: p.hi * 100 }));
    const top = Math.max(...hist.map((p) => p.v), ...band.map((p) => p.hi)) * 1.05, yt = ticks(0, top, 4);
    const X = (y) => m.l + ((y - x0) / (x1 - x0)) * (W - m.l - m.r), Y = (v) => m.t + (1 - v / top) * (H - m.t - m.b);
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${f.ja} の見通し` });
    for (const v of yt) { g.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v ? 'var(--grid)' : 'var(--axis)' })); g.append(Object.assign(svg('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }), { textContent: v })); }
    const step = Math.max(1, Math.ceil((x1 - x0) / Math.max(2, Math.floor((W - m.l - m.r) / 48))));
    for (let y = x0; y <= x1; y++) if ((y - x0) % step === 0) g.append(Object.assign(svg('text', { x: X(y), y: H - 6, 'text-anchor': 'middle' }), { textContent: y }));
    g.append(svg('line', { x1: X(T0), x2: X(T0), y1: m.t, y2: H - m.b, stroke: 'var(--axis)' }));
    const edge = [{ y: T0, lo: 100, mid: 100, hi: 100 }, ...band];
    g.append(svg('path', { d: `${edge.map((p, i) => `${i ? 'L' : 'M'}${X(p.y).toFixed(1)},${Y(p.hi).toFixed(1)}`).join('')}${[...edge].reverse().map((p) => `L${X(p.y).toFixed(1)},${Y(p.lo).toFixed(1)}`).join('')}Z`, fill: color(id), opacity: 0.14 }));
    g.append(svg('path', { d: edge.map((p, i) => `${i ? 'L' : 'M'}${X(p.y).toFixed(1)},${Y(p.mid).toFixed(1)}`).join(''), fill: 'none', stroke: color(id), 'stroke-width': 2, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' }));
    g.append(svg('path', { d: hist.map((p, i) => `${i ? 'L' : 'M'}${X(p.y).toFixed(1)},${Y(p.v).toFixed(1)}`).join(''), fill: 'none', stroke: color(id), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    g.append(svg('circle', { cx: X(T0), cy: Y(100), r: 4, fill: color(id), stroke: 'var(--surface)', 'stroke-width': 2 }));
    const cross = svg('line', { y1: m.t, y2: H - m.b, stroke: 'var(--text2)', visibility: 'hidden' }), hit = svg('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, fill: 'transparent' });
    hit.addEventListener('pointermove', (ev) => {
      const r = g.getBoundingClientRect(), y = Math.round(x0 + ((((ev.clientX - r.left) / r.width) * W - m.l) / (W - m.l - m.r)) * (x1 - x0)); if (y < x0 || y > x1) return;
      cross.setAttribute('x1', X(y)); cross.setAttribute('x2', X(y)); cross.setAttribute('visibility', 'visible');
      const b = band.find((p) => p.y === y), hp = hist.find((p) => p.y === y);
      showTip(ev, `<b>${f.ja}</b>（${y} 年）${b ? `<div class="r"><span>見通しの幅</span><span>${b.lo.toFixed(0)}〜${b.hi.toFixed(0)}</span></div><div class="r"><span>中央</span><span>${b.mid.toFixed(0)}</span></div>` : hp ? `<div class="r"><span>実績（${T0} 年 = 100）</span><span>${hp.v.toFixed(0)}</span></div><div class="r"><span>論文数</span><span>${num(f.counts[y])} 本</span></div>` : ''}`);
    });
    hit.addEventListener('pointerleave', () => { hideTip(); cross.setAttribute('visibility', 'hidden'); });
    g.append(cross, hit);
    const p3 = fc.forecast.find((p) => p.h === 3) || fc.forecast[fc.forecast.length - 1], b = fc.backtest?.[3], facts = [];
    facts.push(`<span><b>${p3.year} 年</b> ${T0} 年の ${times(p3.lo)}〜${times(p3.hi)}（中央 ${times(p3.mid)}）</span>`);
    facts.push(`<span><b>似た例</b> ${fc.analogs.slice(0, 3).map((a) => `${F[a.id]?.ja || a.id} ${a.year} 年`).join('、')}${fc.far ? '。ただし、過去にここまで近い動きの例はありません' : ''}</span>`);
    if (b) { const best = Math.min(b.flat, b.trend); facts.push(`<span><b>過去の当たり</b> 3 年先 ${b.n} 回の外れ方: この方法 ${errp(b.analog)}・横ばい ${errp(b.flat)}・伸びが続く ${errp(b.trend)}。${b.analog < best ? '単純な見込みより良い' : '<u>単純な見込みより良くない</u>'}（幅に入ったのは ${Math.round(b.hit * 100)}%）</span>`); }
    else facts.push('<span><b>過去の当たり</b> 確かめられる年数が足りません</span>');
    const fx = el('div', { class: 'facts wide' }); fx.innerHTML = facts.join('');
    out.push(el('div', { class: 'panel' }, h3, g, fx));
  }
  box.replaceChildren(...out);
}

// ---- ⑤ 色分け表 ----
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
function ramp(stops, t) { const x = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)); return mix(stops[i], stops[i + 1], x - i); }
function heat() {
  const M = MET[S.hm] || MET.papers, ys = years(M.complete).filter((y) => y >= M.first);
  const box = $('#heat'), W = Math.max(300, box.clientWidth), lw = Math.min(170, Math.max(92, W * 0.26)), rh = 20, gap = 2, gh = 20, top = 18;
  const cw = (W - lw) / ys.length, dk = dark();
  const seq = dk ? ['#0e2a4f', '#0e3d7e', '#1757ac', '#257de0', '#6aabf1', '#b6d5f8'] : ['#f0f6f3', '#cfe8dc', '#9fd3bb', '#4fa884', '#1f6f50', '#0e3a29'];
  const mid = '#f3f5f3', up = '#1f6f50', dn = '#dd8a1c', CL = 0.5;
  const c0 = (f, y) => M.counts[f.id]?.[y] ?? 0, sh = (f, y) => (M.totals[y] ? c0(f, y) / M.totals[y] : 0); // 全体の増減をならすため、全体に占める割合で色を付ける
  const yoy = (f, y) => (c0(f, y - 1) >= MINC && c0(f, y) >= MINC && sh(f, y - 1) ? sh(f, y) / sh(f, y - 1) - 1 : null);
  const fill = (f, y) => {
    if (S.heat === 'peak') { let mx = 0; for (let k = M.first; k <= M.complete; k++) mx = Math.max(mx, sh(f, k)); return mx ? ramp(seq, sh(f, y) / mx) : mid; }
    const r0 = yoy(f, y); if (r0 == null) return null; const r = Math.max(-CL, Math.min(CL, r0)); return mix(mid, r >= 0 ? up : dn, Math.abs(r) / CL);
  };
  let H = top; const rows = [];
  for (const grp of P.groups) { rows.push({ grp, y: H }); H += gh; for (const f of P.fields.filter((f) => f.group === grp.id)) { rows.push({ f, y: H }); H += rh; } }
  const g = svg('svg', { viewBox: `0 0 ${W} ${H + 4}`, width: W, height: H + 4, role: 'img', 'aria-label': '分野と年の色分け表' });
  const stepX = Math.max(1, Math.ceil(30 / cw));
  ys.forEach((y, i) => { if ((y - ys[0]) % stepX === 0) g.append(Object.assign(svg('text', { x: lw + i * cw + cw / 2, y: 12, 'text-anchor': 'middle' }), { textContent: cw * stepX < 36 ? `'${String(y).slice(2)}` : y })); });
  for (const r of rows) {
    if (r.grp) { g.append(Object.assign(svg('text', { x: 0, y: r.y + 14 }), { textContent: r.grp.ja })); continue; }
    const f = r.f, on = f.id in S.slot;
    if (on) g.append(svg('circle', { cx: 5, cy: r.y + rh / 2, r: 4, fill: color(f.id) }));
    let name = f.ja; while (tw(name, 11.5) > lw - 18 && name.length > 3) name = `${name.slice(0, -2)}…`;
    const t = Object.assign(svg('text', { x: 14, y: r.y + 14, class: on ? 'strong' : null, style: 'cursor:pointer' }), { textContent: name }); t.onclick = () => toggle(f.id); g.append(t);
    if (M.none.has(f.id)) { g.append(svg('rect', { x: lw + gap / 2, y: r.y + gap / 2, width: W - lw - gap, height: rh - gap, fill: 'var(--wash)' }), Object.assign(svg('text', { x: lw + 8, y: r.y + 14 }), { textContent: 'データなし' })); continue; }
    ys.forEach((y, i) => {
      const c = fill(f, y), rect = svg('rect', { x: lw + i * cw + gap / 2, y: r.y + gap / 2, width: Math.max(1, cw - gap), height: rh - gap, fill: c || 'var(--wash)', style: 'cursor:pointer' });
      hover(rect, () => { const r = yoy(f, y); return `<b>${f.ja}</b>（${y} 年）<div class="r"><span>${M.label}</span><span>${num(c0(f, y))} ${M.unit}</span></div><div class="r"><span>全体に占める割合</span><span>${(sh(f, y) * 100).toFixed(3)}%</span></div>${r != null ? `<div class="r"><span>割合の前年比</span><span>${pct(r)}</span></div>` : ''}`; });
      rect.onclick = () => toggle(f.id); g.append(rect);
    });
  }
  box.replaceChildren(g);
  const lg = $('#heatLegend');
  if (S.heat === 'peak') lg.innerHTML = `<span>少ない</span><i style="background:linear-gradient(90deg,${seq.join(',')})"></i><span>その分野のピーク（全体に占める割合）</span>`;
  else lg.innerHTML = `<span>−${CL * 100}% 以下</span><i style="background:linear-gradient(90deg,${dn},${mid},${up})"></i><span>+${CL * 100}% 以上（割合の前年比）</span>`;
}

// ---- ④ ニュース ----
function news() {
  const box = $('#news'), days = Object.keys(N.days || {}).sort().slice(-14);
  if (!days.length) { box.replaceChildren(el('p', { class: 'err' }, 'まだ集計がありません。')); return; }
  $('#newsSub').textContent = `${days[0]} 〜 ${days[days.length - 1]} の ${days.length} 日分。公開フィードの題と抜粋に分野の語が出た件数です（ニュース記事と arXiv の新着論文）。`;
  const rows = P.fields.map((f) => { let p = 0, n = 0; for (const d of days) { const v = N.days[d].fields[f.id]; if (v) { p += v[0]; n += v[1]; } } return { f, p, n, t: p + n }; }).filter((r) => r.t).sort((a, b) => b.t - a.t);
  const W = Math.max(300, box.clientWidth), lw = Math.min(190, Math.max(100, W * 0.3)), rh = 24, mx = Math.max(...rows.map((r) => r.t)), bw = W - lw - 64;
  const g = svg('svg', { viewBox: `0 0 ${W} ${rows.length * rh + 4}`, width: W, height: rows.length * rh + 4, role: 'img', 'aria-label': '分野ごとの件数' });
  rows.forEach((r, i) => {
    const y = i * rh, on = r.f.id in S.slot, w = Math.max(2, (r.t / mx) * bw);
    let name = r.f.ja; while (tw(name, 11.5) > lw - 18 && name.length > 3) name = `${name.slice(0, -2)}…`;
    if (on) g.append(svg('circle', { cx: 5, cy: y + rh / 2, r: 4, fill: color(r.f.id) }));
    g.append(Object.assign(svg('text', { x: 14, y: y + 16, class: on ? 'strong' : null }), { textContent: name }));
    g.append(svg('path', { d: `M${lw},${y + 6}h${Math.max(0, w - 4)}a4,4 0 0 1 4,4v4a4,4 0 0 1 -4,4h${-Math.max(0, w - 4)}z`, fill: 'var(--s1)' }));
    g.append(Object.assign(svg('text', { x: lw + w + 6, y: y + 16, class: 'strong' }), { textContent: num(r.t) }));
    const hit = svg('rect', { x: 0, y, width: W, height: rh, fill: 'transparent', style: 'cursor:pointer' });
    hover(hit, () => `<b>${r.f.ja}</b><div class="r"><span>ニュース記事</span><span>${num(r.n)} 件</span></div><div class="r"><span>新着論文（arXiv）</span><span>${num(r.p)} 件</span></div>`);
    hit.onclick = () => toggle(r.f.id); g.append(hit);
  });
  box.replaceChildren(g);
  const out = [];
  for (const id of S.sel) {
    const hs = (N.headlines || {})[id] || [], d = el('div'), h3 = el('h3'); h3.innerHTML = `${sw(id)}${F[id].ja} の新しい記事`;
    const ul = el('ul');
    for (const x of hs) { const a = el('a', { href: x.url, rel: 'noopener noreferrer', target: '_blank' }, x.title); ul.append(el('li', {}, a, el('span', { class: 'm' }, `（${x.source}・${x.date.slice(5).replace('-', '/')}）`))); }
    if (!hs.length) ul.append(el('li', { class: 'm' }, 'この期間の記事はありません。'));
    d.append(h3, ul); out.push(d);
  }
  $('#heads').replaceChildren(...out);
}

// ---- 数え方・表 ----
function notes() {
  const day = (P.fetched_at || '').slice(0, 10), mk = (h) => { const li = el('li'); li.innerHTML = h; return li; };
  const names = Object.values(MET).map((m) => m.label).join('・');
  $('#orderTitle').textContent = `${names}の順番`; $('#orderSub').textContent = `選んだ分野ごとに、${names}のどれが先に動いたかを見ます。丸はそれぞれのピークの年です。${MET.funding ? '資金調達は、会社が投資家から新しくお金を集めたときの米国での届け出の件数です（会社の資金力ではありません）。社名に分野の語がある会社だけを数えています。' : ''}`; $('#orderNav').textContent = names;
  $('#fresh').textContent = `${names}・ニュース・出来事で、分野の盛り上がりを見る。論文数は ${day} 取得、${P.first_year}〜${P.last_year} 年。`;
  $('#notes').replaceChildren(
    mk(`論文数の出典は <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">OpenAlex</a>（CC0）。${day} に取得しました。分野ごとの検索語が題か要旨に出る文献を、出版年ごとに数えています（論文のほか、プレプリント・書籍の章なども含みます）。`),
    mk(`直近の年の数字は後から変わります。${P.last_year} 年は集計の途中で、${P.complete_through} 年も収録が遅れている分が後から足されます。伸び率は ${P.complete_through} 年までで計算しています。`),
    mk(`データベース全体の収録数も年によって大きく変わります（全分野の合計は ${P.complete_through - 1} 年 ${compact(P.totals[P.complete_through - 1])} 本、${P.complete_through} 年 ${compact(P.totals[P.complete_through])} 本、${P.last_year} 年 ${compact(P.totals[P.last_year])} 本）。論文数だけで見ると、どの分野も伸びて見える年があります。01 は破線（全分野の論文の伸び）より上かどうかで、02〜05 は「全論文に占める割合」で見てください。`),
    mk(`伸び率は、直近 ${WIN} 年の論文数の年平均の伸びです（${WIN} 年前も ${MINC} 本以上ある分野だけ）。`),
    mk('分野は検索語で決めているので、1 本の論文が複数の分野に入ることがあります。語の選び方で数は変わります（検索語は下の表）。'),
    mk('ニュースと新着論文の件数は、このリポジトリが毎日集めている公開フィードから数えています。集め始めてからの日数が短く、取得の時刻によって当日分は少なく出ます。'),
    mk('出来事は、広く知られたものを年の単位で手作業でまとめたものです。網羅はしていません。論文数の動きとの因果を示すものでもありません。'),
    mk(`色分け表は、全論文に占める割合で色を付けています。「ピーク比」は、その分野の割合がいちばん高かった年を最大にしています（${P.first_year}〜${P.complete_through} 年の中で）。`),
  );
  if (MET.patents) $('#notes').append(mk(`特許の出典は米国特許商標庁の <a href="https://zenodo.org/records/15783125" target="_blank" rel="noopener noreferrer">PatentsView 最終版（2024-12-31）</a>（CC BY 4.0）。米国で公開された特許出願のうち、題か要旨に論文と同じ検索語が出るものを、公開された年ごとに数えています（${T.first_year}〜${T.last_year} 年）。出願から公開まで約 1 年半かかるので、実際の動きより遅れて見えます。配布元の更新が止まっているため、${T.last_year} 年より後はありません。米国以外の出願は入っていません。`));
  if (MET.funding) $('#notes').append(mk(`資金調達（会社が投資家から新しく集めたお金）の出典は米国証券取引委員会の <a href="https://www.sec.gov/dera/data/form-d" target="_blank" rel="noopener noreferrer">Form D データ</a>（私募での資金調達の届け出）。データは ${MET.funding.lastQ.replace('q', ' 年 第 ')} 四半期まで取得していますが、グラフと表は 4 つの四半期がそろった年（${MET.funding.first}〜${MET.funding.complete} 年）だけを使っています。社名に分野の語を含む会社の、新しい届け出の件数です（訂正とファンドは除く）。社名だけで拾うので、数は実際よりかなり少なく、関係のない会社も混ざります。論文・特許と範囲がそろう語だけを使い、そろえられない分野は「データなし」にしています（語は下の表）。届け出をしない調達と、米国以外の調達は入りません。全期間で ${MIN_TOTAL} 件に届かない分野は「データなし」にしています。件数が年に数十件より少ない分野は、年ごとの上下が大きく出ます。`));
  if (FC?.fields) $('#notes').append(mk(`04 の見通しは、論文の「全論文に占める割合」について、直近 ${FC.window} 年の伸び方がいちばん似ている過去の例（ほかの分野・ほかの年）を ${FC.k} つ選び、その後の実際の動きの ${FC.band[0] * 100}〜${FC.band[1] * 100}% の範囲を幅として出しています。起点は ${FC.origin} 年で、先は 5 年までです。割合で計算するので、データベース全体の件数の増減は直接には入りませんが、収録される文献の種類が変わると割合も動きます。特許（${T?.last_year ?? 2024} 年まで）と資金調達は見通しに使っていません。過去の動きの当てはめで、当たる保証はありません。`));
  if (MET.patents || MET.funding) $('#notes').append(mk('03 の「立ち上がり」は、全体に占める割合が、その分野のピークの 25% に初めて届いた年です。論文・特許・資金調達は数え方も国の範囲も違うので、順番は目安として見てください。'));
  const tbl = (M, node) => { const ys2 = []; for (let y = M.first; y <= M.complete; y++) ys2.push(y); const t2 = el('table'); t2.append(el('tr', {}, el('th', {}, '分野'), ...ys2.map((y) => el('th', {}, String(y)))), ...P.fields.map((f) => el('tr', {}, el('td', {}, f.ja), ...ys2.map((y) => el('td', {}, M.none.has(f.id) ? '' : num(M.counts[f.id]?.[y] ?? 0))))), el('tr', {}, el('td', {}, '全体'), ...ys2.map((y) => el('td', {}, num(M.totals[y] ?? 0))))); node.replaceChildren(t2); };
  for (const [k, sel] of [['patents', '#tablePat'], ['funding', '#tableFund']]) { if (MET[k]) tbl(MET[k], $(sel)); else $(sel).closest('details').hidden = true; }
  if (P.errors?.length) $('#notes').append(mk(`今回取得できなかった分野があり、前回の値を表示しています: ${P.errors.map((e) => F[e.id]?.ja || e.id).join('、')}`));
  const ys = []; for (let y = P.first_year; y <= P.last_year; y++) ys.push(y);
  const t = el('table'), hr = el('tr', {}, el('th', {}, '分野'), ...ys.map((y) => el('th', {}, y === P.last_year ? `${y}（途中）` : String(y))));
  t.append(hr, ...P.fields.map((f) => el('tr', {}, el('td', {}, f.ja), ...ys.map((y) => el('td', {}, f.counts[y] != null ? num(f.counts[y]) : '')))), el('tr', {}, el('td', {}, '全分野'), ...ys.map((y) => el('td', {}, P.totals[y] != null ? num(P.totals[y]) : ''))));
  $('#table').replaceChildren(t);
  const q = el('table'); q.append(el('tr', {}, el('th', {}, '分野'), el('th', {}, '検索語（論文と特許の題・要旨）'), el('th', {}, '資金調達で社名から拾う語（正規表現）')), ...P.fields.map((f) => el('tr', {}, el('td', {}, f.ja), el('td', { class: 'q' }, f.query), el('td', { class: 'q' }, MET.funding && !MET.funding.none.has(f.id) ? (f.company || []).join(' ／ ') : 'データなし'))));
  $('#queries').replaceChildren(q);
}

function render() {
  hideTip();
  seg($('#fromSeg'), [[2000, '2000 年〜'], [2010, '2010 年〜'], [2015, '2015 年〜']], () => S.from, (v) => { S.from = v; });
  seg($('#modeSeg'), [['share', '全論文に占める割合'], ['count', '論文数'], ['index', 'ピーク = 100']], () => S.mode, (v) => { S.mode = v; });
  seg($('#alignSeg'), [[false, '年で並べる'], [true, '立ち上がりをそろえる']], () => S.align, (v) => { S.align = v; });
  seg($('#hmSeg'), Object.keys(MET).map((k) => [k, MET[k].label]), () => S.hm, (v) => { S.hm = v; });
  seg($('#heatSeg'), [['peak', 'ピーク比'], ['yoy', '前の年との比']], () => S.heat, (v) => { S.heat = v; });
  chips(); scatter(); lineChart(); order(); forecast(); heat(); news();
}

async function main() {
  const get = (f) => fetch(`data/${f}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  [P, N, E, T, D, FC] = await Promise.all(['papers', 'news', 'events', 'patents', 'funding', 'forecast'].map((f) => get(`${f}.json`)));
  if (!P?.fields?.length) { $('#fresh').textContent = 'まだ集計がありません。最初の集計が終わると表示されます。'; return; }
  N ||= { days: {} }; E = E?.events || []; F = Object.fromEntries(P.fields.map((f) => [f.id, f]));
  for (const id of ['gen_ai', 'blockchain', 'additive']) if (F[id]) { S.slot[id] = S.sel.length; S.sel.push(id); }
  buildMetrics(); tiles(); notes(); render();
  $('#year').addEventListener('input', (e) => { S.year = +e.target.value; scatter(); });
  let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; render(); } });
}
main();
