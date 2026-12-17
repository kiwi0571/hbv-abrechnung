# Bauverlauf HBV-Abrechnungstool

Rekonstruiert am 17.12.2026 aus drei Quellen:
- der Cloud-Sitzung „Abrechnungstool für Schiedsrichter“ vom 17.10.2026
- den 17 Commits im GitHub-Repo `kiwi0571/hbv-abrechnung` (9. bis 14.12.2026)
- dem Bauplan (`bauplan/index.html`) und der Einrichtungsanleitung (`EINRICHTUNG.md`)

Die Chatverläufe der eigentlichen Bauarbeit sind darin **nicht** enthalten. Diese Übersicht zeigt deshalb, *was* gebaut und entschieden wurde, aber nicht die Gespräche dazu. Die Verläufe liegen vermutlich lokal auf dem Computer, an dem gebaut wurde (`.claude/projects/`).

---

## Phase 1: Idee und Lösungsvorschläge (17.10.2026)

**Ausgangsfrage:** Der HBV möchte die Barzahlung an Schiedsrichter in der Halle abschaffen und auf Überweisung umstellen. Gesucht waren Ideen und Alternativen, um die Schiedsrichter zu überzeugen.

**Vorhandene Daten:** Schiedsrichter mit Lizenznummer, Vereinsadressen, Spielplan, Honorarsätze, 0,30 €/km, ein HBV-Server und die WordPress-Homepage.

**Ergebnis der Sitzung:**
- **Argumente für die Schiedsrichter:** Echtzeitüberweisung (SEPA Instant), mehr Sicherheit, weniger Papier, Jahresübersicht, Zahlungsgarantie des Verbands.
- **Drei Zahlungsmodelle:**
  - A: Der Heimverein zahlt per GiroCode.
  - B: Der HBV zahlt zentral und holt sich das Geld per Lastschrift von den Vereinen.
  - C: Umlage bzw. Pool.
  - Empfehlung: mit A starten, B als Rückfallebene.
- Skizze eines Abrechnungstools: Ansetzungen importieren, Quittung vorausfüllen, Bestätigung durch den Verein, Zahlung, Auswertung.
- Einführung über einen Pilot in der Rückrunde.

Mit dieser Sitzung endet der Verlauf, der in der Cloud gespeichert ist.

## Phase 2: Bauplan und klickbarer Mockup (bis 19.10.2026)

Der Bauplan trägt den Stand **19.10.2026, Version 1, Überarbeitung 7**. Er wurde also innerhalb von zwei Tagen siebenmal überarbeitet. Wichtige Weichenstellungen:

- **Ausweitung:** Das Tool ist nicht mehr nur für Schiedsrichter gedacht, sondern für **alle haupt- und ehrenamtlich Mitarbeitenden**. Alle können alle Abrechnungsarten nutzen.
- **Grundlagen:** HBV-Finanzordnung (Mai 2024), Honorarrichtlinien (13.03.2023), SRO §§ 20–22, Kontennachweis zum Jahresabschluss 2025.
- **Ablauf ohne Freigabe im Tool:** Jede Abrechnung geht als PDF an rechnungen@hbv-basketball.de. Geprüft wird in der Geschäftsführung.
- **Positionsarten:**
  - Reisekosten und Auslagen
  - Honorare in den Bereichen A–F
  - Pauschalen nach § 22 FO
  - Eigenbeteiligungen
  - Schiedsrichter 5gegen5 und 3x3
  - Sondersätze
- **Weitere Festlegungen:**
  - Kontierung je Position
  - DATEV-Export als Excel und DATEV-CSV
  - Korrekturen durch die Geschäftsstelle mit Protokoll
- **Geplante Technik damals:** ein WordPress-Plugin auf dem vorhandenen Hosting.
- Ein **klickbarer Mockup** entstand als Testumgebung. Er liegt heute in `testumgebung/` und zeigt den Stand vor dem Umbau.

> Zwischen dem 19.10. und dem 9.12. gibt es keine Spuren im Repo. Das Repo beginnt erst am 9.12.

## Phase 3: Umbau zur eigenständigen Webseite mit Supabase (9.12.2026)

**Richtungswechsel:** Statt des WordPress-Plugins entstand eine **reine statische Webseite mit Supabase** als Datenbank, Anmeldung, Belegspeicher und Mailfunktion.

| Uhrzeit | Commit | Inhalt |
|---|---|---|
| 13:28 | `14f92f8` | **Grundstein:** echte Seite aus dem Mockup mit Registrierung, E-Mail-Bestätigung, Login, Passwort-Reset, Profil, Abrechnungen und Backend der Geschäftsstelle. Supabase-Tabellen mit Zugriffsregeln und privatem Belegspeicher. Alle Belege werden zu **einer** PDF-Datei zusammengefügt. Die Funktion `send-claim` versendet sie per Mail. Dazu GitHub Pages, Einrichtungsanleitung, Bauplan und Mockup (13 Dateien, ca. 3.350 Zeilen). |
| 14:11 | `3e55574` | Eigenes Supabase-Projekt „HBV Abrechnung“ in Frankfurt angelegt, getrennt von „Anmeldung Jugendspielbetrieb“. Sicherheitsprüfung ohne Warnungen. |
| 14:18 | `3081bdb` | Seitenadresse für Bestätigungs- und Passwortlinks eingetragen. |
| 14:39 | `cb9d573` | GitHub-Actions für die Veröffentlichung aktualisiert. |
| 15:13 | `a5bdb11` | **Bebilderte Anleitung** (`anleitung.html`): Registrierung, Profil, Abrechnung, Belege, Absenden, Status, Rechenbeispiele und häufige Fragen, mit Bildschirmfotos. |

## Phase 4: Feinschliff nach ersten Rückmeldungen (10. und 11.12.2026)

| Datum | Commit | Inhalt |
|---|---|---|
| 10.12. 17:55 | `a179366` | Datumsfelder lassen sich besser eintippen. „bis“ darf leer bleiben. Neue Funktion „Schiedsrichter/in“ im Profil. Passende Aufwandskonten stehen oben. Die Geschäftsstelle kann **Abrechnungen löschen**, mit Grund, Löschprotokoll und Info-Mail. |
| 10.12. 17:56 | `a3505e6` | Pages-Actions aktualisiert. |
| 10.12. 18:20 | `3a039e4` | Anleitung: 3x3-Beispiel ohne Pause (7,5 Std., 121,00 €). |
| 10.12. 18:23 | `245a368` | Schiedsrichter 3x3: Das Feld „Pausen in Minuten“ wurde entfernt, gerechnet wird ohne Pausenabzug. |
| 11.12. 14:28 | `4b92a2d` | Neue Positionsart **„Tanken“**: Fahrzeug, Kennzeichen, Liter, Betrag, Beleg ist Pflicht. Ein Hinweis erscheint, wenn in derselben Abrechnung auch Kilometergeld steht. |
| 11.12. 15:09 | `1625d5b` | Vorbereitung für die eigene Adresse **abrechnung.hbv-basketball.de**: Die Links passen sich an die aufgerufene Adresse an. DNS über CNAME bei cloudpit. |

## Phase 5: Eigene Adresse und Erweiterungen (14.12.2026)

| Uhrzeit | Commit | Inhalt |
|---|---|---|
| 14:54 | `3d257c3` | Test der automatischen Aktualisierung auf dem Server. |
| 14:55 | `0599ba7` | Veröffentlichung unter **abrechnung.hbv-basketball.de** über den Plesk-Git-Webhook auf dem Homepage-Server dokumentiert. Jeder Push auf `main` ist nach wenigen Sekunden live. |
| 14:59 | `3e92b3f` | Die Anleitung verweist auf die neue Adresse. Die alte GitHub-Adresse leitet automatisch dorthin um. |
| 15:28 | `e325036` | **Drei Erklärungen vor dem Absenden**: wahrheitsgemäße Abrechnung, steuerliche Eigenverantwortung und Kontrollmitteilungen. Jede wird einzeln angehakt. Der Wortlaut wird gespeichert und steht im PDF. |
| 15:53 | `3aad6ef` | Verwaltung: **neue Abrechnungssätze anlegen** mit Bereich, Bezeichnung, Satz, Einheit, Höchstmenge und Gültigkeitsbeginn. Optional mit eigenem Aufwandskonto. |
| 15:56 | `5a27299` | Eigene Abrechnungssätze lassen sich **abschalten und wieder anbieten**. |

---

## Heutiger Aufbau

| Ordner | Inhalt |
|---|---|
| `app/` | Die Webseite (`index.html`, `anleitung.html`, `config.js`, Logo). Läuft unter https://abrechnung.hbv-basketball.de |
| `supabase/migrations/` | Drei Datenbank-Skripte: Grundaufbau, Hilfsfunktionen, Löschprotokoll |
| `supabase/functions/send-claim/` | Mailversand der Abrechnungs-PDFs |
| `bauplan/` | Bauplan und Entscheidungen |
| `testumgebung/` | Mockup, Stand vor dem Umbau |
| `EINRICHTUNG.md` | Schritt-für-Schritt-Einrichtung |

## Offene Punkte laut Dateien

Stand der Dateien. Ob diese Punkte inzwischen außerhalb des Repos erledigt sind, ist hier nicht erkennbar.

- **SMTP-Zugang für den Mailversand:** In `EINRICHTUNG.md` sind die Secrets der Edge Function als „noch offen“ markiert.
- **Bauplan veraltet:** Im Kopf und in den Abschnitten Technik, Sicherheit, Backend und „Vor dem Start“ beschreibt der Bauplan noch die **WordPress-Variante**.
- **Fragen aus dem Bauplan:**
  - Tagegeld für An- und Abreisetage: „ab 8 Stunden“ wörtlich umsetzen oder immer 14 € zahlen?
  - Welche 5gegen5-Einsätze rechnet der HBV selbst ab?
  - Gelten die SRO-Fahrtkosten auch im 3x3?
  - Welche Tour Stops hat die Saison?
- **Mit dem Steuerbüro klären:**
  - Länge der Sachkonten
  - Gegenkonto oder eigene Kreditorenkonten je Person
  - Berater- und Mandantennummer
  - Buchung bei Eingang oder erst bei Zahlung
  - Probeimport der DATEV-CSV
- **Für später vorgesehen:**
  - automatische Kilometerberechnung
  - Jahressummen für Übungsleiter- und Ehrenamtspauschale
  - eigene Kreditorenkonten je Person im DATEV-Export
