"""Collecte les actualités football (RSS) et écrit football-trends.json."""
import json, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

FEEDS = {
    "Google Tendances DZ": "https://trends.google.com/trending/rss?geo=DZ",
    "Google Actu FR": "https://news.google.com/rss/search?q=football+when:1d&hl=fr&gl=DZ&ceid=DZ:fr",
    "الهداف": "https://news.google.com/rss/search?q=site%3Aelheddaf.com%20when%3A7d&hl=ar&gl=DZ&ceid=DZ:ar",
    "L'Équipe": "https://www.lequipe.fr/rss/actu_rss_Football.xml",
    "BBC": "https://feeds.bbci.co.uk/sport/football/rss.xml",
    "Guardian": "https://www.theguardian.com/football/rss",
}
TREND_NS = "{https://trends.google.com/trending/rss}"
FOOT = re.compile(r"\b(football|foot|fifa|mondial|ligue)\b|كرة|مونديال|الدوري", re.I)
RUMOUR = re.compile(r"\b(gossip|rumou?rs?|rumeurs?|linked|mercato|pisté)\b|إشاعة|شائعة", re.I)
MAX_AGE = timedelta(days=7)

def parse(source, data, now):
    stories = []
    for item in ET.fromstring(data).findall(".//item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        if source == "Google Tendances DZ":
            if not FOOT.search(" ".join(item.itertext())):
                continue
            link = item.findtext(f".//{TREND_NS}news_item_url") or link
        if not title or not link.startswith(("https://", "http://")):
            continue
        date = None
        try:
            date = parsedate_to_datetime(item.findtext("pubDate") or "")
            if date.tzinfo is None:
                date = date.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            pass
        if date and now - date > MAX_AGE:
            continue
        story = {"source": source, "title": title, "url": link}
        if date:
            story["date"] = date.isoformat()
        if RUMOUR.search(title):
            story["rumour"] = True
        stories.append(story)
    return stories[:20]

def dedupe(stories):
    seen, unique = set(), []
    for s in stories:
        keys = {s["url"], re.sub(r"\W+", "", s["title"].lower())}
        if not keys & seen:
            unique.append(s)
        seen |= keys
    return unique

def main():
    now = datetime.now(timezone.utc)
    results = []
    for source, url in FEEDS.items():
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "AUTO-VIDEO-AI/1.0"})
            results += parse(source, urllib.request.urlopen(req, timeout=20).read(), now)
        except Exception as e:
            print(f"Source indisponible: {source}: {e}")
    stories = dedupe(results)
    if not stories:
        sys.exit("Aucun article : l'ancien fichier est conservé.")
    with open("football-trends.json", "w", encoding="utf-8") as f:
        json.dump({"updated_at": now.isoformat(), "stories": stories}, f, ensure_ascii=False, indent=2)
    print("Articles récupérés:", len(stories))

if __name__ == "__main__":
    main()
