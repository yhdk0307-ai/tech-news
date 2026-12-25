# tech-news

Daily digest of public RSS/Atom feeds (robotics, AI, software, maritime and engineering news, arXiv listings).
A GitHub Actions job fetches the feeds in `sources.yaml` once a day, removes duplicates, keeps a short excerpt,
and writes `data/YYYY-MM-DD.json`. No API keys, no scoring. Titles and excerpts belong to their publishers; follow the links for the full text.

## Trends dashboard

`trends.yml` builds a small dashboard on GitHub Pages: yearly paper counts per technology field (OpenAlex, refreshed weekly),
patent and funding counts, counts of matching items in the daily feeds, and a hand-curated list of well-known events.

- `trends/fields.json`: the fields, their OpenAlex search terms and the feed match patterns. `trends/events.json`: the events.
- `scripts/trends_papers.mjs`, `scripts/trends_news.mjs`: write `data/trends/*.json`. `site/`: the static page (no external libraries).
- Patents: `trends-patents` (runs when `trends/fields.json` changes, about 15 minutes) counts US published applications from the final PatentsView release on Zenodo (static, through 2024). Funding: `scripts/trends_funding.mjs` counts new SEC Form D notices whose issuer name matches a field; SEC requires a declared contact, so set the repository secret `SEC_USER_AGENT` (for example `Name contact@example.com`). Without it the funding step is skipped and the page shows no funding data.
- Outlook: `scripts/trends_forecast.mjs` projects each field's share of all works up to five years ahead as a band, from the most similar past growth patterns of other fields, and backtests it against flat and trend baselines (`data/trends/forecast.json`).
- Optional repository secret `OPENALEX_API_KEY` raises the daily OpenAlex budget; one run costs about $0.02 and works without it.
- Preview locally: `node scripts/build_site.mjs && python3 -m http.server -d _site`.
