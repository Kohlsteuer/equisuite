# Automatische Tests

Prüfen die App gegen lokale Firebase-Emulatoren. Die echte Datenbank wird nie berührt.

- `rules.mjs`: Security Rules aus `firestore.rules`
- `push-function.mjs`: Netlify Function für Push (Google ist durch eine Attrappe ersetzt)
- `booking-function.mjs`: Netlify Function zum Buchen, auch mit gleichzeitigen Buchungen
- `reminder-function.mjs`: geplante Netlify Function „Brauchst du den Platz noch?“
- `feedback-function.mjs`: Netlify Function für Feedback
- `tests/`: Abläufe im Browser (Kalender, Buchen, Warteliste, Pferde, Push, Nachfrage, Feedback)

Auf GitHub laufen sie bei jedem Pull Request und jeder Änderung an `main`.

## Lokal ausführen

Benötigt Node 22 und Java 17 oder 21.

```
npm ci
cd e2e
npm ci
npx playwright install chromium
npm test
```

Nicht abgedeckt ist die echte Zustellung eines Push auf ein Handy. Dafür gibt es in der App den Test-Push.
