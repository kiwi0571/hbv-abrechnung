/* Verbindung zur Supabase-Datenbank.
   supabaseUrl und supabaseAnonKey stehen im Supabase-Dashboard unter
   Project Settings → API (Project URL und der öffentliche „anon“- bzw. „publishable“-Schlüssel).
   Der öffentliche Schlüssel darf hier stehen: Die Daten schützt die Datenbank selbst über ihre Zugriffsregeln.
   Niemals den „service_role“-Schlüssel und kein Mail-Passwort in diese Datei eintragen. */
window.HBV_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  /* Name der Supabase-Funktion, die die Abrechnungen per E-Mail verschickt */
  functionName: 'send-claim',
  /* Adresse, unter der die Seite erreichbar ist. Leer lassen = aktuelle Adresse verwenden. */
  siteUrl: ''
};
