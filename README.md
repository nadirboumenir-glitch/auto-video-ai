# AUTO VIDEO AI · FOOTBALL ZONE

| Fichier | Rôle |
|---|---|
| `index.html` | Structure : onglets Tableau de bord, Radar, Créer, Studio, Chaînes, Paramètres |
| `style.css` | Apparence mobile |
| `app.js` | Logique, découpée en 8 blocs numérotés |
| `sw.js` | Service worker (cache hors ligne, réseau d'abord) |
| `manifest.webmanifest` | Installation PWA |
| `scripts/radar.py` | Collecte, dédoublonne et date les actualités |
| `football-trends.json` | Tendances, écrit par le workflow |
| `.github/workflows/radar.yml` | Met à jour les tendances toutes les heures |

Flux : **Radar** (choisir un sujet) → **Créer** (script) → **Studio** (voix, micro, vidéo) → **Chaînes** (pack, validation humaine, publication manuelle).
Rien n'est publié sans validation. Aucune clé secrète dans cette page.
