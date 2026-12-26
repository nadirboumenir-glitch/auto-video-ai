import sys, unittest
from datetime import datetime, timezone
sys.path.insert(0, "scripts")
import radar

NOW = datetime(2026, 12, 26, tzinfo=timezone.utc)
def item(title, date, link="https://x.test/a"):
    return f"<item><title>{title}</title><link>{link}</link><pubDate>{date}</pubDate></item>"
def feed(*items):
    return f"<rss><channel>{''.join(items)}</channel></rss>".encode()

class RadarTest(unittest.TestCase):
    def test_old_removed_and_rumour_flagged(self):
        got = radar.parse("BBC", feed(item("Saturday gossip", "Fri, 25 Dec 2026 10:00:00 GMT"),
                                      item("Old", "Tue, 01 Dec 2026 10:00:00 GMT")), NOW)
        self.assertEqual([s["title"] for s in got], ["Saturday gossip"])
        self.assertTrue(got[0]["rumour"])
    def test_duplicates(self):
        a = {"url": "u1", "title": "Messi signe !"}
        b = {"url": "u2", "title": "Messi signe"}
        self.assertEqual(radar.dedupe([a, b]), [a])

if __name__ == "__main__":
    unittest.main()
