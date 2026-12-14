/* Verbindung zur Supabase-Datenbank.
   supabaseUrl und supabaseAnonKey stehen im Supabase-Dashboard unter
   Project Settings → API (Project URL und der öffentliche „anon“- bzw. „publishable“-Schlüssel).
   Der öffentliche Schlüssel darf hier stehen: Die Daten schützt die Datenbank selbst über ihre Zugriffsregeln.
   Niemals den „service_role“-Schlüssel und kein Mail-Passwort in diese Datei eintragen. */
window.HBV_CONFIG = {
  supabaseUrl: 'https://qnuqtvbztdkhjxqonhcn.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFudXF0dmJ6dGRraGp4cW9uaGNuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MTczNzgsImV4cCI6MjExMjM5MzM3OH0.0NVeL16fjPoHlPId5gqulq6pVm6Rh8zeisMPCp2_oXE',
  /* Name der Supabase-Funktion, die die Abrechnungen per E-Mail verschickt */
  functionName: 'send-claim',
  /* Adresse für Bestätigungs- und Passwortlinks. Leer = die Adresse, unter der die Seite gerade aufgerufen wird
     (abrechnung.hbv-basketball.de; die alte GitHub-Adresse leitet automatisch dorthin um). */
  siteUrl: ''
};
