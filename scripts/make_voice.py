"""Génère un MP3 + SRT avec Edge TTS à partir du corps d'une issue GitHub.
Format du corps :
voice: ar-DZ-IsmaelNeural
rate: +0%
pitch: +0Hz
id: 1703230000000
---
Texte à lire...
"""
import asyncio, os, re, sys, glob
import edge_tts

ALLOWED_VOICES = {
    "fr-FR-HenriNeural", "en-US-GuyNeural", "en-GB-RyanNeural",
    "ar-SA-HamedNeural", "ar-DZ-IsmaelNeural",
    "fr-FR-DeniseNeural", "en-US-JennyNeural", "ar-SA-ZariyahNeural", "ar-DZ-AminaNeural",
}
MAX_CHARS = 3000
KEEP_LAST = 20

def fail(msg):
    print("ERREUR:", msg)
    sys.exit(1)

body = os.environ.get("ISSUE_BODY", "").replace("\r\n", "\n")
if "\n---\n" not in body:
    fail("séparateur --- introuvable dans l'issue")
head, text = body.split("\n---\n", 1)
meta = {}
for line in head.splitlines():
    if ":" in line:
        k, v = line.split(":", 1)
        meta[k.strip().lower()] = v.strip()

voice = meta.get("voice", "")
rate = meta.get("rate", "+0%")
pitch = meta.get("pitch", "+0Hz")
vid = meta.get("id", "")
text = text.strip()

if voice not in ALLOWED_VOICES: fail("voix non autorisée: " + voice)
if not re.fullmatch(r"[+-]\d{1,2}%", rate): fail("vitesse invalide")
if not re.fullmatch(r"[+-]\d{1,3}Hz", pitch): fail("tonalité invalide")
if not re.fullmatch(r"\d{10,16}", vid): fail("identifiant invalide")
if not text: fail("texte vide")
if len(text) > MAX_CHARS: fail("texte trop long (max %d caractères)" % MAX_CHARS)

async def main():
    os.makedirs("voices", exist_ok=True)
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    sub = edge_tts.SubMaker()
    with open("voices/%s.mp3" % vid, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] in ("WordBoundary", "SentenceBoundary"):
                sub.feed(chunk)
    with open("voices/%s.srt" % vid, "w", encoding="utf-8") as f:
        f.write(sub.get_srt())

asyncio.run(main())

if os.path.getsize("voices/%s.mp3" % vid) < 1000:
    fail("MP3 vide : Edge TTS n'a rien renvoyé")

# Garde seulement les 20 derniers MP3 (identifiants = horodatages, tri par nom)
mp3s = sorted(glob.glob("voices/*.mp3"))
for old in mp3s[:-KEEP_LAST]:
    os.remove(old)
    srt = old[:-4] + ".srt"
    if os.path.exists(srt): os.remove(srt)
print("OK voices/%s.mp3" % vid)
