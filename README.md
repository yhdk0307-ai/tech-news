# tech-news

Daily digest of public RSS/Atom feeds (robotics, AI, software, maritime and engineering news, arXiv listings).
A GitHub Actions job fetches the feeds in `sources.yaml` once a day, removes duplicates, keeps a short excerpt,
and writes `data/YYYY-MM-DD.json`. No API keys, no scoring. Titles and excerpts belong to their publishers; follow the links for the full text.
