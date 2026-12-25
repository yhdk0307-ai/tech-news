// Pages に置く形を _site/ に組み立てる（画面 + 集計済みの JSON）
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
rmSync('_site', { recursive: true, force: true });
cpSync('site', '_site', { recursive: true });
mkdirSync('_site/data', { recursive: true });
for (const [from, to] of [['data/trends/papers.json', 'papers.json'], ['data/trends/news.json', 'news.json'], ['trends/events.json', 'events.json'], ['data/trends/patents.json', 'patents.json'], ['data/trends/funding.json', 'funding.json'], ['data/trends/forecast.json', 'forecast.json']]) if (existsSync(from)) cpSync(from, `_site/data/${to}`);
console.log('built _site');
