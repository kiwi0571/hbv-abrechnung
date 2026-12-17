// Supabase Edge Function „delete-user“ (nur für die Geschäftsstelle)
//
// action "status": liefert zu allen Konten, ob die E-Mail-Adresse bestätigt ist und wann die letzte Anmeldung war.
// action "delete": löscht ein Konto von jemandem, der nicht mehr für den HBV tätig ist oder unvollständig angelegt wurde.
//   Gelöscht werden: Anmeldung (auth.users), Profil, Entwürfe und alle Dateien, die nicht zu einer eingereichten
//   Abrechnung gehören. Eingereichte Abrechnungen bleiben wegen der Aufbewahrungspflicht mit ihren Belegen erhalten.
//   Jede Löschung wird mit Grund in public.user_deletions protokolliert.
//
// SUPABASE_URL, SUPABASE_ANON_KEY und SUPABASE_SERVICE_ROLE_KEY stellt Supabase selbst bereit.

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const BUCKET = "belege";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Nur POST-Anfragen." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return json({ error: "Nicht angemeldet." }, 401);
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: caller } = await admin.from("profiles").select("role, blocked, data").eq("id", user.id).single();
  if (caller?.role !== "admin" || caller?.blocked) return json({ error: "Nur für die Geschäftsstelle." }, 403);

  let body: { action?: string; userId?: string; reason?: string };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }

  // ---------------------------------------------------------------- Status aller Konten
  if (body.action === "status") {
    const users: { id: string; confirmed: boolean; lastSignIn: string | null }[] = [];
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return json({ error: error.message }, 500);
      for (const u of data.users) users.push({ id: u.id, confirmed: !!u.email_confirmed_at, lastSignIn: u.last_sign_in_at ?? null });
      if (data.users.length < 1000) break;
    }
    return json({ users });
  }

  if (body.action !== "delete") return json({ error: "Unbekannte Aktion." }, 400);

  // ---------------------------------------------------------------- Konto löschen
  const userId = String(body.userId ?? "");
  const reason = String(body.reason ?? "").trim();
  if (!UUID.test(userId)) return json({ error: "Ungültiges Konto." }, 400);
  if (!reason) return json({ error: "Bitte einen Grund angeben." }, 400);
  if (userId === user.id) return json({ error: "Das eigene Konto kann nicht gelöscht werden." }, 400);

  const { data: target } = await admin.from("profiles").select("id, email, role, data").eq("id", userId).maybeSingle();
  const { data: authData } = await admin.auth.admin.getUserById(userId);
  const authUser = authData?.user ?? null;
  if (!target && !authUser) return json({ error: "Konto nicht gefunden." }, 404);
  if (target?.role === "admin") return json({ error: "Konten der Geschäftsstelle können hier nicht gelöscht werden." }, 400);

  // Abrechnungen: Entwürfe werden gelöscht, alles Eingereichte bleibt
  const { data: claims, error: ce } = await admin.from("claims").select("id, status").eq("user_id", userId);
  if (ce) return json({ error: ce.message }, 500);
  const drafts = (claims ?? []).filter((c) => c.status === "entwurf").map((c) => c.id as string);
  const kept = new Set((claims ?? []).filter((c) => c.status !== "entwurf").map((c) => c.id as string));

  // Dateien in der Ablage {userId}/…: alles außer den Ordnern eingereichter Abrechnungen entfernen
  const files: string[] = [];
  const walk = async (prefix: string, depth: number) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const e of data ?? []) {
        const path = `${prefix}/${e.name}`;
        if (e.id === null) { if (depth < 4) await walk(path, depth + 1); } // Ordner
        else files.push(path);
      }
      if (!data || data.length < 1000) break;
    }
  };
  try { await walk(userId, 0); } catch (e) { return json({ error: "Ablage nicht lesbar: " + (e as Error).message }, 500); }
  const toRemove = files.filter((p) => !kept.has(p.split("/")[1] ?? ""));
  for (let i = 0; i < toRemove.length; i += 100) {
    const { error } = await admin.storage.from(BUCKET).remove(toRemove.slice(i, i + 100));
    if (error) return json({ error: "Dateien nicht gelöscht: " + error.message }, 500);
  }

  if (drafts.length) {
    const { error } = await admin.from("claims").delete().in("id", drafts);
    if (error) return json({ error: "Entwürfe nicht gelöscht: " + error.message }, 500);
  }

  // Anmeldung löschen; das Profil folgt über „on delete cascade“
  if (authUser) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) return json({ error: "Anmeldung nicht gelöscht: " + error.message }, 500);
  }
  await admin.from("profiles").delete().eq("id", userId); // falls es ein Profil ohne Anmeldung gab

  const p = (target?.data ?? {}) as Record<string, string>;
  const c = (caller?.data ?? {}) as Record<string, string>;
  const name = [p.nachname, p.vorname].filter(Boolean).join(", ");
  const email = target?.email || authUser?.email || "";
  const { error: le } = await admin.from("user_deletions").insert({
    user_id: userId, name, email, reason, kept_claims: kept.size, deleted_drafts: drafts.length,
    deleted_by: user.id, deleted_by_name: [c.vorname, c.nachname].filter(Boolean).join(" "),
  });
  return json({ ok: true, keptClaims: kept.size, deletedDrafts: drafts.length, deletedFiles: toRemove.length, logError: le?.message ?? null });
});
