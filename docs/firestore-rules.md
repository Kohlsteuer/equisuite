# Gehärtete Firestore-Rules

Die Regeln stehen in `firestore.rules`. Veröffentlicht werden sie von Hand in der Firebase Console, nicht durch einen Deploy. Die Spalte „Lücke“ beschreibt den Stand davor.

## Geschlossene Lücken
| # | Lücke (Live-Regeln) | Vorschlag |
|---|---|---|
| 1 | Jeder kann `users` anlegen und am eigenen Dokument `role`, `approved`, `termsAccepted`, `unlimitedAdvanceBooking` beliebig setzen (Selbst-Beförderung zum Manager) | Anlegen nur mit eigener UID, ohne Sonderrechte, `approved` nur `false` (oder bei aktiver Auto-Freigabe für Nicht-Manager `true`). Ändern: `role` und `unlimitedAdvanceBooking` gesperrt, `approved` nur auf `false` oder per Auto-Freigabe (nicht für Manager) |
| 2 | Jeder angemeldete Nutzer kann `coRiders` eines fremden Pferdes überschreiben (sich selbst freigeben) | Fremde dürfen nur den eigenen Eintrag mit `status: 'pending'` neu anlegen |
| 3 | Buchungen können im Namen anderer angelegt werden | `userId` muss der angemeldete Nutzer sein (Manager ausgenommen) |
| 4 | Nicht freigegebene Konten lesen `users`, `bookings`, `horses`, `waitlist` | Lesen nur für freigegebene Nutzer (eigenes Nutzerdokument immer lesbar, weil die App es beim Login braucht) |

| 5 | Reiter können Buchungen direkt anlegen oder verschieben und so Platzzahl, Frist und Höchstzahl umgehen | Anlegen nur über die Netlify Function `create-booking`. Ändern nur, um einen angebotenen Platz zu bestätigen |

**Reihenfolge:** Punkt 5 erst veröffentlichen, wenn `create-booking` live ist. Vorher kann sonst niemand buchen.

## Bewusst nicht geändert
- `notifications` anlegen darf weiter jeder angemeldete Nutzer: Die App erzeugt Benachrichtigungen für andere im Browser. Das sauber zu lösen braucht eine Cloud Function.
- Die ausgeblendeten Buchungen (Vorausbuchung) sind weiter nur im Browser versteckt; echter Schutz bräuchte ein getrenntes Dokument/eine Function.

## Getestet
`e2e/rules.mjs` (Firestore-Emulator), alle legitimen App-Abläufe (Registrierung, Login-Zeitstempel, Tokens, Nutzungsbedingungen, Reitbeteiligung anfragen/genehmigen/entfernen, Buchen, Stornieren, Warteliste, Manager-Aktionen) bleiben erlaubt.
Die aktuellen Live-Regeln lassen 13 der Angriffsfälle durch, der Vorschlag blockt alle.

Ausführen: siehe `e2e/README.md`

## Risiken vor dem Veröffentlichen
- Die Prüfung `isApproved()` kostet je Anfrage eine zusätzliche Lesung des eigenen Nutzerdokuments (abgerechnet einmal pro Abfrage, nicht pro Dokument).
- Bestehende Konten ohne `termsAccepted`/`approved` verlieren Lesezugriff (die App meldet sie ohnehin ab).
- Vor dem Veröffentlichen in der Firebase-Konsole unter „Rules-Playground“ oder mit der Vorschau-Funktion prüfen. Rollback: vorherige Version in der Rules-Versionsliste der Konsole wiederherstellen.
