# Einrichtung des HBV-Abrechnungsportals

Diese Schritte sind einmalig nötig. Zugangsdaten (Mail-Passwort, geheime Schlüssel) gehören **nur** in die Supabase-Einstellungen, nie in Dateien dieses Repositorys.

## 1. Supabase-Projekt vorbereiten

**Erledigt:** Das Projekt „HBV Abrechnung“ (Frankfurt, ID `qnuqtvbztdkhjxqonhcn`) ist angelegt. Tabellen, Zugriffsregeln, der private Speicher `belege` und die Mailfunktion `send-claim` sind eingespielt. Adresse und öffentlicher Schlüssel stehen in `app/config.js`.

Für ein neues Projekt: beide Dateien aus `supabase/migrations/` nacheinander im **SQL Editor** ausführen und `app/config.js` anpassen.

## 2. Anmeldung und Bestätigungsmails

1. **Authentication → Sign In / Providers → Email**: „Confirm email“ einschalten.
2. **Authentication → URL Configuration**:
   - Site URL: `https://abrechnung.hbv-basketball.de/`
   - Redirect URLs: `https://abrechnung.hbv-basketball.de/` und für die Übergangszeit `https://kiwi0571.github.io/hbv-abrechnung/`
   - `app/config.js` braucht dafür keine Änderung: Die Seite verwendet für alle Links die Adresse, unter der sie aufgerufen wird.
   - Redirect URLs: dieselbe Adresse eintragen
3. **Authentication → Emails → SMTP Settings** („Enable custom SMTP“). Ohne eigenes SMTP verschickt Supabase Bestätigungsmails nur an Mitglieder des Supabase-Teams.
   - Sender email: `rechnungen@hbv-basketball.de`
   - Sender name: `HBV Abrechnung`
   - Host: `hbv-basketball.de`
   - Port: `465`
   - Username: `rechnungen@hbv-basketball.de`
   - Password: das Postfach-Passwort (selbst eintragen)
4. **Authentication → Emails → Templates**: deutsche Texte eintragen, zum Beispiel
   - *Confirm signup*, Betreff „Bitte bestätige deine E-Mail-Adresse“:
     `<p>Hallo,</p><p>bitte bestätige deine E-Mail-Adresse für das HBV-Abrechnungsportal:</p><p><a href="{{ .ConfirmationURL }}">E-Mail-Adresse bestätigen</a></p><p>Viele Grüße<br>Hessischer Basketball Verband</p>`
   - *Reset password*, Betreff „Passwort zurücksetzen“:
     `<p>Hallo,</p><p>über diesen Link kannst du ein neues Passwort für das HBV-Abrechnungsportal festlegen:</p><p><a href="{{ .ConfirmationURL }}">Neues Passwort festlegen</a></p><p>Wenn du das nicht angefordert hast, ignoriere diese E-Mail.</p>`

## 3. Mailversand der Abrechnungen

1. Die Funktion `send-claim` ist bereits eingespielt. Bei Änderungen erneut deployen, z. B. mit der Supabase CLI: `supabase functions deploy send-claim`.
2. **Edge Functions → Secrets** anlegen (noch offen, nur hier steht das Postfach-Passwort):

   | Name | Wert |
   |---|---|
   | `SMTP_HOST` | `hbv-basketball.de` |
   | `SMTP_PORT` | `465` |
   | `SMTP_USER` | `rechnungen@hbv-basketball.de` |
   | `SMTP_PASS` | Postfach-Passwort (selbst eintragen) |
   | `MAIL_FROM` | `HBV Abrechnung <rechnungen@hbv-basketball.de>` |

Jede eingereichte Abrechnung geht dann als **eine** PDF-Datei (Abrechnung und alle Belege) an die Adresse, die im Backend unter „Einstellungen“ steht (Standard `rechnungen@hbv-basketball.de`). Die einreichende Person bekommt eine Kopie.

## 4. Geschäftsstelle freischalten

1. Auf der Seite mit der Adresse der Geschäftsstelle registrieren und die E-Mail bestätigen.
2. Im **SQL Editor** ausführen (Adresse anpassen):
   ```sql
   update public.profiles set role = 'admin' where email = 'geschaeftsstelle@hbv-basketball.de';
   ```
3. Abmelden und neu anmelden: Das Backend mit Abrechnungen, DATEV-Export, Nutzern, Sätzen, Sondersätzen, Kontenplan und Einstellungen erscheint.
4. Unter „Einstellungen“ die Bankverbindung des HBV und die Tour Stops eintragen.

## 5. Veröffentlichung über GitHub

1. Repository `hbv-abrechnung` auf GitHub anlegen und diesen Ordner hochladen (Zweig `main`).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Jeder Push auf `main` veröffentlicht den Ordner `app/` automatisch (Workflow `.github/workflows/pages.yml`). Alle früheren Stände bleiben in der Commit-Historie.
4. Eigene Adresse `abrechnung.hbv-basketball.de` (eingerichtet seit 14.12.2026):
   - Die Subdomain liegt auf dem Homepage-Server (Plesk, betreut von MyByte Media) mit eigenem Let's-Encrypt-Zertifikat.
   - Plesk holt das Repository über seine Git-Funktion. Auf GitHub ist unter Settings → Webhooks der Plesk-Webhook eingetragen (nur Push-Ereignis). Jeder Push auf `main` aktualisiert die Seite dort nach wenigen Sekunden.
   - Das Hauptverzeichnis der Subdomain zeigt auf den Ordner `app/`. Konzept, Mockup, Datenbankskripte und Notizen sind dort nicht abrufbar.
   - In Supabase ist die Adresse wie in Schritt 2.2 eingetragen.
   - Die GitHub-Adresse `kiwi0571.github.io/hbv-abrechnung/` wird weiter mitveröffentlicht, leitet aber automatisch auf `abrechnung.hbv-basketball.de` um (Skript im Kopf von `index.html` und `anleitung.html`). Pfad und Anmelde-Token aus älteren Bestätigungsmails bleiben dabei erhalten.

## 6. Auf der Homepage einbinden

Einfachste Variante: auf hbv-basketball.de einen Menüpunkt oder Button „Abrechnung“ mit Link auf die Seitenadresse anlegen. Die Abrechnenden bekommen denselben Link per E-Mail.

## 7. Prüfungsebene (ab Dezember 2026)

Die Geschäftsstelle kann einzelne Abrechnungen zur sachlichen Prüfung an eine Prüfperson weiterleiten, zum Beispiel an die SR-Ausbildung. Die Prüfperson sieht nur diese Abrechnungen mit ihren Belegen, setzt den Haken „Sachlich richtig“ und gibt sie frei oder beanstandet sie mit Begründung. Danach steht die Abrechnung in der Liste der Geschäftsstelle als „geprüft“ oder „beanstandet“. Die abrechnende Person sieht davon nichts, ihr Status bleibt „versendet“.

Einmalig einrichten, in dieser Reihenfolge:

1. **Datenbank:** `supabase/migrations/20261217000000_pruefungsebene.sql` im **SQL Editor** ausführen. Das Skript legt die Tabelle `claim_reviews` an und erweitert die Zugriffsregeln. Vorhandene Daten bleiben unverändert, und das Skript kann gefahrlos mehrfach laufen.
2. **Mailfunktion:** `send-claim` neu deployen (`supabase functions deploy send-claim`). Sie verschickt jetzt auch „Bitte prüfen“ an die Prüfperson und das Ergebnis an das Rechnungspostfach. Optional legt das Secret `SITE_URL` die Adresse für den Link in der Prüfungsmail fest. Standard ist `https://abrechnung.hbv-basketball.de/`.
3. **Webseite:** Der Push auf `main` veröffentlicht die neue Seite. Läuft die Seite schon, bevor Schritt 1 erledigt ist, funktioniert alles wie bisher, und der Dialog „Zur Prüfung“ weist auf das fehlende Skript hin.
4. **Prüfpersonen eintragen:** im Backend unter **Einstellungen → Prüfpersonen** Name, Funktion und E-Mail-Adresse eintragen und speichern.
5. **Prüfpersonen informieren:** Sie registrieren sich im Portal mit **genau der eingetragenen E-Mail-Adresse**, falls sie noch kein Konto haben. Daran erkennt das Portal sie. Eine Bankverbindung müssen sie dafür nicht hinterlegen.

So funktioniert es im Alltag:

- **Weiterleiten:** In der Abrechnungsliste auf „Zur Prüfung“ klicken, eine Prüfperson wählen, optional einen Hinweis eintragen und auf „Weiterleiten und benachrichtigen“ klicken. Die Prüfperson bekommt eine E-Mail ohne Anhang mit einem Link zum Portal.
- **Zurückholen oder umleiten:** „Prüfung verwalten“ → „Prüfung zurückholen“. Danach kann die Abrechnung an eine andere Person gehen. Eine Erinnerungsmail lässt sich dort ebenfalls senden.
- **Ergebnis:** Nach der Freigabe bekommt das Rechnungspostfach eine Mail „Geprüft: Abrechnung …“ mit der PDF samt Prüfvermerk. Bei einer Beanstandung kommt die Mail „Beanstandet: Abrechnung …“ mit der Begründung und ohne Anhang.
- **Prüfvermerk:** Nur Abrechnungen, die weitergeleitet wurden, tragen einen Prüfvermerk, und zwar in der PDF, die die Geschäftsstelle im Portal öffnet, und in der Mail an das Rechnungspostfach. PDFs, die an die abrechnende Person gehen (Eingangsbestätigung, korrigierte Abrechnung), enthalten keinen Prüfvermerk.
- **Auszahlen:** Ist eine Prüfung noch offen oder wurde die Abrechnung beanstandet, verlangt „Als ausgezahlt markieren“ einen zweiten Klick.
- **Rechte:** Prüfpersonen können keine Beträge ändern. In ihrer PDF-Vorschau ist die IBAN gekürzt. Die Regeln dafür stehen in der Datenbank, nicht nur auf der Webseite.

## 8. Konten löschen (ab Dezember 2026)

Die Geschäftsstelle kann unter **Nutzer** mit „Konto löschen“ die Konten von Personen entfernen, die nicht mehr für den HBV tätig sind oder die unvollständig angelegt wurden. Die Liste zeigt dafür zusätzlich, ob die E-Mail-Adresse bestätigt ist und wann die letzte Anmeldung war.

- **Gelöscht werden:** Anmeldung, Profil, Entwürfe und deren Belege. Die Person kann sich danach mit derselben Adresse neu registrieren.
- **Erhalten bleiben:** alle eingereichten Abrechnungen mit Belegen und PDF (Aufbewahrungspflicht). In der Abrechnungsliste steht dann „(Konto gelöscht)“ hinter dem Namen. PDF, Bearbeiten, DATEV-Export und Auszahlen funktionieren weiter, denn Name, Anschrift und Bankverbindung stehen in der Abrechnung selbst.
- **Protokoll:** Jede Löschung wird mit Grund, Datum und Bearbeiter gespeichert und erscheint unter Nutzer → „Gelöschte Konten“.
- **Nicht löschbar:** Konten der Geschäftsstelle und das eigene Konto.

Einmalig einrichten:

1. **Datenbank:** `supabase/migrations/20261218000000_konten_loeschen.sql` im **SQL Editor** ausführen. Das Skript löst die feste Verbindung zwischen Abrechnung und Profil und legt die Tabelle `user_deletions` an.
2. **Funktion:** `supabase functions deploy delete-user` (mit JWT-Prüfung). Sie läuft mit Dienstrechten und prüft selbst, dass nur die Geschäftsstelle sie aufruft.
3. **Webseite:** Push auf `main`. Ist die Funktion noch nicht eingespielt, zeigt die Nutzerliste die Spalte „Letzte Anmeldung“ nicht, und das Löschen meldet einen Fehler. Sonst ändert sich nichts.

## 9. E-Rechnung (ZUGFeRD / Factur-X, ab Dezember 2026)

Auf Wunsch erzeugt das Portal die PDF einer eingereichten Abrechnung als E-Rechnung nach EN 16931: ein Archiv-PDF (PDF/A-3b) mit eingebetteter Datei `factur-x.xml` (ZUGFeRD 2 / Factur-X, Profil EN 16931). DATEV und andere Buchhaltungsprogramme lesen die Daten daraus automatisch.

Einschalten: **Einstellungen → E-Rechnung (ZUGFeRD)** anhaken, Name und Anschrift des HBV eintragen und speichern. Den **Steuerhinweis** bitte mit dem Steuerbüro abstimmen. Datenbank und Edge Functions ändern sich dafür nicht.

Inhalt der E-Rechnung:

- **Absender (Verkäufer):** die abrechnende Person mit Anschrift, E-Mail-Adresse und einer festen Kennung `HBV-<Konto-ID>`.
- **Empfänger (Käufer):** der HBV mit der Anschrift aus den Einstellungen.
- **Positionen:** je Position Art, Beschreibung, Berechnung, Datum und Betrag. Das Konto steht als Kontierungshinweis (BT-133) dabei, das Konto der Abrechnung als BT-19. Eigenbeteiligungen erscheinen als negative Position.
- **Umsatzsteuer:** Kategorie O „nicht steuerbar“ mit dem Steuerhinweis aus den Einstellungen; Steuerbetrag 0,00 €.
- **Zahlung:** SEPA-Überweisung auf die IBAN der Person, Verwendungszweck „Abrechnung <Nummer>“.

Wann **keine** E-Rechnung entsteht: bei Entwürfen, bei einem Saldo zugunsten des HBV (die Person überweist), in der Vorschau für Prüfpersonen mit gekürzter IBAN und wenn die Schriftdateien in `app/vendor/` nicht geladen werden können. Dann entsteht die PDF wie bisher.

Hinweise:

- PDF-Belege werden in der E-Rechnung als Bild eingebunden, weil fremde PDFs die PDF/A-Regeln oft nicht erfüllen. Fotos und Scans werden in RGB umgerechnet.
- Abrechnungen, die vor dem Einschalten eingereicht wurden, behalten ihre gespeicherte PDF. Wird ihre PDF neu erzeugt (Korrektur, Prüfung oder „Mail senden“ nach fehlender PDF), entsteht die E-Rechnung.
- Geprüft mit dem Mustang-Validator 2.27 (veraPDF für PDF/A-3b, EN-16931-Schematron): gültig. Hinweise zu XRechnung betreffen nur Rechnungen an Behörden.
