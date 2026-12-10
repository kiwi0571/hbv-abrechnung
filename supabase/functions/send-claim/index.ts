// Supabase Edge Function „send-claim“
// Verschickt die eingereichte Abrechnung als eine einzige PDF-Datei (Abrechnung + alle Belege)
// an das Rechnungspostfach und eine Kopie an die einreichende Person.
// Modus "deleted": Hinweis-Mail ohne Anhang, wenn die Geschäftsstelle eine Abrechnung löscht.
//
// Benötigte Secrets (Supabase-Dashboard → Edge Functions → Secrets):
//   SMTP_HOST  z. B. hbv-basketball.de
//   SMTP_PORT  465 (SSL)
//   SMTP_USER  rechnungen@hbv-basketball.de
//   SMTP_PASS  Passwort des Postfachs (nur hier eintragen, nie im Code oder auf GitHub)
//   MAIL_FROM  z. B. "HBV Abrechnung <rechnungen@hbv-basketball.de>"
// SUPABASE_URL, SUPABASE_ANON_KEY und SUPABASE_SERVICE_ROLE_KEY stellt Supabase selbst bereit.

import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import nodemailer from "npm:nodemailer@6.9.16";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const eur = (n: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n || 0);
const safe = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Nur POST-Anfragen." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return json({ error: "Nicht angemeldet." }, 401);
  const admin = createClient(url, service);

  let body: { claimId?: string; mode?: string; reason?: string };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const mode = body.mode === "correction" || body.mode === "deleted" ? body.mode : "submit";

  const { data: claim, error: claimError } = await admin.from("claims").select("*").eq("id", String(body.claimId ?? "")).single();
  if (claimError || !claim) return json({ error: "Abrechnung nicht gefunden." }, 404);
  const { data: caller } = await admin.from("profiles").select("role, blocked").eq("id", user.id).single();
  const isAdmin = caller?.role === "admin" && !caller?.blocked;
  if (!isAdmin && (claim.user_id !== user.id || caller?.blocked)) return json({ error: "Keine Berechtigung." }, 403);
  if (mode !== "submit" && !isAdmin) return json({ error: "Nur die Geschäftsstelle darf das." }, 403);
  if (claim.status === "entwurf") return json({ error: "Die Abrechnung ist noch nicht eingereicht." }, 400);

  const d = claim.data ?? {};
  const snap = d.snapshot ?? {};
  const { data: cfg } = await admin.from("app_config").select("value").eq("key", "settings").maybeSingle();
  const recipient = cfg?.value?.recipient || Deno.env.get("MAIL_TO") || "rechnungen@hbv-basketball.de";
  if (!Deno.env.get("SMTP_HOST") || !Deno.env.get("SMTP_USER") || !Deno.env.get("SMTP_PASS")) {
    const msg = "Der Mailversand ist noch nicht eingerichtet (SMTP-Zugang fehlt in den Supabase-Secrets).";
    if (mode !== "deleted") await admin.from("claims").update({ mail_error: msg }).eq("id", claim.id);
    return json({ error: msg }, 503);
  }
  const from = Deno.env.get("MAIL_FROM") || Deno.env.get("SMTP_USER")!;
  const port = Number(Deno.env.get("SMTP_PORT") || 465);
  const transporter = nodemailer.createTransport({
    host: Deno.env.get("SMTP_HOST"),
    port,
    secure: port === 465,
    auth: { user: Deno.env.get("SMTP_USER"), pass: Deno.env.get("SMTP_PASS") },
  });

  if (mode === "deleted") {
    const reason = String(body.reason ?? "").slice(0, 500);
    const who = `${snap.nachname ?? ""}, ${snap.vorname ?? ""}`;
    const text = `Die Abrechnung ${claim.nr} (${who}, ${d.fuer ?? ""}, Anlass: ${d.anlass ?? ""}, ${eur(Number(claim.total ?? 0))}) wurde von der Geschäftsstelle gelöscht.\nGrund: ${reason}\n\nFalls diese Abrechnung bereits verbucht wurde, bitte die Buchung stornieren.`;
    try {
      await transporter.sendMail({ from, to: recipient, subject: `Gelöscht: Abrechnung ${claim.nr} – ${who}`, text });
      if (snap.email) await transporter.sendMail({ from, to: snap.email, replyTo: recipient, subject: `Deine Abrechnung ${claim.nr} wurde gelöscht`,
        text: `Hallo ${snap.vorname ?? ""},\n\ndie Geschäftsstelle hat deine Abrechnung ${claim.nr} gelöscht.\nGrund: ${reason}\n\nBei Fragen antworte einfach auf diese E-Mail.\n\nViele Grüße\nHessischer Basketball Verband` });
      return json({ ok: true });
    } catch (e) { return json({ error: `E-Mail-Versand fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}` }, 502); }
  }

  const path = d.pdfPath || `${claim.user_id}/${claim.id}/abrechnung.pdf`;
  const { data: file, error: fileError } = await admin.storage.from("belege").download(path);
  if (fileError || !file) return json({ error: "Das PDF der Abrechnung fehlt." }, 409);
  const pdf = new Uint8Array(await file.arrayBuffer());

  const name = `${snap.nachname ?? ""}, ${snap.vorname ?? ""}`;
  const total = Number(claim.total ?? d.total ?? 0);
  const betrag = total < 0 ? `An den HBV zu überweisen: ${eur(-total)}` : `Auszahlungsbetrag: ${eur(total)}`;
  const filename = safe(`Abrechnung_${claim.nr}_${snap.nachname ?? ""}${mode === "correction" ? "_korrigiert" : ""}`) + ".pdf";
  const subject = `${mode === "correction" ? "Korrigierte " : ""}Abrechnung ${claim.nr} – ${name} – ${d.fuer ?? ""}`;
  const attachments = [{ filename, content: pdf, contentType: "application/pdf" }];

  try {
    // Rechnungspostfach: genau eine PDF-Datei als Anhang (für den DATEV-Upload)
    await transporter.sendMail({
      from, to: recipient, subject,
      text: `${subject}\n${betrag}\nAnlass: ${d.anlass ?? ""}\n\nDie Abrechnung mit allen Belegen ist als PDF angehängt.`,
      attachments,
    });
    if (snap.email) {
      await transporter.sendMail({
        from, to: snap.email, replyTo: recipient,
        subject: mode === "correction" ? `Deine Abrechnung ${claim.nr} wurde korrigiert` : `Deine Abrechnung ${claim.nr} ist eingegangen`,
        text: mode === "correction"
          ? `Hallo ${snap.vorname ?? ""},\n\ndie Geschäftsstelle hat deine Abrechnung ${claim.nr} geprüft und korrigiert. Die korrigierte Fassung mit allen Änderungen ist angehängt.\n\n${betrag}\n\nViele Grüße\nHessischer Basketball Verband`
          : `Hallo ${snap.vorname ?? ""},\n\ndeine Abrechnung ${claim.nr} ist bei der Geschäftsstelle eingegangen. Eine Kopie ist angehängt.\n\n${betrag}\n\nViele Grüße\nHessischer Basketball Verband`,
        attachments,
      });
    }
    await admin.from("claims").update({ mail_sent_at: new Date().toISOString(), mail_error: null }).eq("id", claim.id);
    return json({ ok: true, recipient });
  } catch (e) {
    const msg = `E-Mail-Versand fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`;
    await admin.from("claims").update({ mail_error: msg }).eq("id", claim.id);
    return json({ error: msg }, 502);
  }
});
