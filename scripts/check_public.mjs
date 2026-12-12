// 公開してよい形かの検査（形だけ）。落ちたら commit しない
import { readFileSync, readdirSync } from 'node:fs';
const bad = [];
const deny = ['tags', 'score', 'rank', 'priority', 'interest', 'keyword'];
for (const f of readdirSync('data').filter((f) => f.endsWith('.json'))) {
  const j = JSON.parse(readFileSync(`data/${f}`, 'utf8'));
  for (const it of j.items || []) {
    for (const k of Object.keys(it)) if (deny.includes(k)) bad.push(`${f}: 置かない項目 ${k}`);
    if ((it.excerpt || '').length > 401) bad.push(`${f}: 抜粋が長い ${it.id}`);
  }
}
const srcText = readFileSync('sources.yaml', 'utf8');
for (const l of srcText.split('\n')) if (/^\s*-/.test(l) && !/^\s*- \{id: [\w-]+, url: https:\/\/\S+\}\s*$/.test(l)) bad.push(`sources.yaml の形が違う: ${l.trim()}`);
if (/(token|secret|password|api[_-]?key)\s*[:=]/i.test(srcText)) bad.push('sources.yaml に鍵らしい文字');
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('ok');
