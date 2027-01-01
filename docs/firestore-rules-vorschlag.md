# Vorschlag: gehärtete Firestore-Rules

`firestore.rules.proposed` ist ein Entwurf. **Er ist nicht aktiv.** `firebase.json`/Deploy nutzen weiter `firestore.rules`. Nichts wurde veröffentlicht.

## Geschlossene Lücken
| # | Lücke (Live-Regeln) | Vorschlag |
|---|---|---|
| 1 | Jeder kann `users` anlegen und am eigenen Dokument `role`, `approved`, `termsAccepted`, `unlimitedAdvanceBooking` beliebig setzen (Selbst-Beförderung zum Manager) | Anlegen nur mit eigener UID, ohne Sonderrechte, `approved` nur `false` (oder bei aktiver Auto-Freigabe für Nicht-Manager `true`). Ändern: `role` und `unlimitedAdvanceBooking` gesperrt, `approved` nur auf `false` oder per Auto-Freigabe (nicht für Manager) |
| 2 | Jeder angemeldete Nutzer kann `coRiders` eines fremden Pferdes überschreiben (sich selbst freigeben) | Fremde dürfen nur den eigenen Eintrag mit `status: 'pending'` neu anlegen |
| 3 | Buchungen können im Namen anderer angelegt werden | `userId` muss der angemeldete Nutzer sein (Manager ausgenommen) |
| 4 | Nicht freigegebene Konten lesen `users`, `bookings`, `horses`, `waitlist` | Lesen nur für freigegebene Nutzer (eigenes Nutzerdokument immer lesbar, weil die App es beim Login braucht) |

## Bewusst nicht geändert
- `notifications` anlegen darf weiter jeder angemeldete Nutzer: Die App erzeugt Benachrichtigungen für andere im Browser. Das sauber zu lösen braucht eine Cloud Function.
- Die ausgeblendeten Buchungen (Vorausbuchung) sind weiter nur im Browser versteckt; echter Schutz bräuchte ein getrenntes Dokument/eine Function.

## Getestet
`docs/firestore-rules-test.mjs` (Firestore-Emulator): 35 Fälle, alle legitimen App-Abläufe (Registrierung, Login-Zeitstempel, Tokens, Nutzungsbedingungen, Reitbeteiligung anfragen/genehmigen/entfernen, Buchen, Stornieren, Warteliste, Manager-Aktionen) bleiben erlaubt.
Die aktuellen Live-Regeln lassen 13 der Angriffsfälle durch, der Vorschlag blockt alle.

Ausführen: `firebase emulators:exec --only firestore --project demo-r "node docs/firestore-rules-test.mjs firestore.rules.proposed"`

## Risiken vor dem Veröffentlichen
- Die Prüfung `isApproved()` kostet je Anfrage eine zusätzliche Lesung des eigenen Nutzerdokuments (abgerechnet einmal pro Abfrage, nicht pro Dokument).
- Bestehende Konten ohne `termsAccepted`/`approved` verlieren Lesezugriff (die App meldet sie ohnehin ab).
- Vor dem Veröffentlichen in der Firebase-Konsole unter „Rules-Playground“ oder mit der Vorschau-Funktion prüfen. Rollback: vorherige Version in der Rules-Versionsliste der Konsole wiederherstellen.
