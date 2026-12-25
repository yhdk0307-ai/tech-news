// data/<日付>.json の題と抜粋を分野の語で数え、data/trends/news.json に書く（日ごとの件数と新しい見出し）
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
const OUT = 'data/trends/news.json', HEAD = 6;
const cfg = JSON.parse(readFileSync('trends/fields.json', 'utf8'));
const res = cfg.fields.map((f) => [f.id, new RegExp(f.match.join('|'), 'i')]);
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { days: {} };
const today = new Date().toISOString().slice(0, 10);
const days = { ...prev.days }, heads = Object.fromEntries(res.map(([id]) => [id, []]));
for (const f of readdirSync('data').filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()) {
  const j = JSON.parse(readFileSync(`data/${f}`, 'utf8')), date = f.slice(0, 10);
  const d = { paper: 0, news: 0, fields: {} };
  for (const it of j.items || []) {
    const kind = /^arxiv-/.test(it.source) ? 'paper' : 'news';
    d[kind]++;
    const text = `${it.title || ''} ${it.excerpt || ''}`;
    for (const [id, re] of res) {
      if (!re.test(text)) continue;
      (d.fields[id] ||= [0, 0])[kind === 'paper' ? 0 : 1]++;
      if (kind === 'news') heads[id].push({ date, title: (it.title || '').slice(0, 160), url: it.url, source: it.source });
    }
  }
  if (date === today) d.partial = true;
  days[date] = d;
}
const headlines = Object.fromEntries(Object.entries(heads).map(([id, a]) => [id, a.sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, HEAD)]));
mkdirSync('data/trends', { recursive: true });
writeFileSync(OUT, JSON.stringify({ updated_at: new Date().toISOString(), note: 'counts per day: fields[id] = [arXiv listings, news articles]', days: Object.fromEntries(Object.entries(days).sort()), headlines }, null, 1) + '\n');
console.log(`${Object.keys(days).length} days`);
