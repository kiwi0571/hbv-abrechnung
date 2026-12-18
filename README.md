# HBV-Abrechnungsportal

Webbasiertes Abrechnungstool des Hessischen Basketball Verbands. Haupt- und ehrenamtlich Mitarbeitende registrieren sich, bestätigen ihre E-Mail-Adresse, pflegen ihre Stammdaten und reichen Abrechnungen nach HBV-Finanzordnung, Honorarrichtlinien und Schiedsrichterordnung ein. Jede eingereichte Abrechnung wird mit allen Belegen zu **einer reinen PDF-Datei** zusammengefügt, in Supabase abgelegt und per E-Mail an `rechnungen@hbv-basketball.de` geschickt.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `app/` | Die Webseite (eine HTML-Datei, Logo, `config.js`). Veröffentlicht unter https://abrechnung.hbv-basketball.de (Homepage-Server, automatisch per Webhook bei jedem Push). Die GitHub-Pages-Adresse leitet dorthin um. |
| `supabase/migrations/` | Datenbank-Skript: Tabellen, Zugriffsregeln, Belegspeicher |
| `supabase/functions/send-claim/` | Supabase-Funktion für den E-Mail-Versand per SMTP |
| `bauplan/` | Bauplan und Entscheidungen |
| `testumgebung/` | Klickbarer Mockup (Stand vor dem Umbau) |
| `EINRICHTUNG.md` | Schritt-für-Schritt-Anleitung zur Inbetriebnahme |

## Technik

- Reine statische Seite (HTML, CSS, JavaScript), keine Installation nötig
- Supabase: Anmeldung mit E-Mail-Bestätigung, Datenbank mit Row Level Security, privater Belegspeicher, Edge Function für den Mailversand
- PDF-Erzeugung im Browser mit pdf-lib: Fotos werden in PDF-Seiten umgewandelt, PDF-Belege seitengenau angehängt
- DATEV-Export als Excel-Datei und DATEV-CSV (Backend der Geschäftsstelle)
- Prüfungsebene: Die Geschäftsstelle leitet einzelne Abrechnungen an eingetragene Prüfpersonen weiter, die sie sachlich prüfen und freigeben (siehe `EINRICHTUNG.md`, Abschnitt 7). Anleitung für die Prüfpersonen: `app/anleitung-pruefen.html`
- E-Rechnung: Auf Wunsch entsteht die PDF als ZUGFeRD / Factur-X (EN 16931, PDF/A-3) mit eingebetteten Rechnungsdaten (siehe `EINRICHTUNG.md`, Abschnitt 9). Schriften und Farbprofil dafür liegen in `app/vendor/`.

## Versionen

Jede Änderung wird als Commit auf `main` gespeichert und automatisch veröffentlicht. Ältere Stände lassen sich in GitHub über „History“ ansehen und bei Bedarf wiederherstellen.
