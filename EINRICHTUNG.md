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
4. Eigene Adresse `abrechnung.hbv-basketball.de`:
   1. Beim Domain-Anbieter von hbv-basketball.de (Nameserver cloudpit) einen DNS-Eintrag anlegen: Typ `CNAME`, Name `abrechnung`, Ziel `kiwi0571.github.io`. Einen vorhandenen A-Eintrag für `abrechnung` dafür entfernen.
   2. Im Repository unter Settings → Pages → Custom domain `abrechnung.hbv-basketball.de` eintragen, speichern und nach erfolgreicher DNS-Prüfung „Enforce HTTPS“ anhaken.
   3. In Supabase die Adresse wie in Schritt 2.2 eintragen.
   Die alte Adresse `kiwi0571.github.io/hbv-abrechnung/` leitet danach automatisch auf die neue weiter.

## 6. Auf der Homepage einbinden

Einfachste Variante: auf hbv-basketball.de einen Menüpunkt oder Button „Abrechnung“ mit Link auf die Seitenadresse anlegen. Die Abrechnenden bekommen denselben Link per E-Mail.
