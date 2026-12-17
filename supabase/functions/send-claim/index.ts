// Supabase Edge Function „send-claim“
// Verschickt die eingereichte Abrechnung als eine einzige PDF-Datei (Abrechnung + alle Belege)
// an das Rechnungspostfach und eine Kopie an die einreichende Person.
// Modus "deleted": Hinweis-Mail ohne Anhang, wenn die Geschäftsstelle eine Abrechnung löscht.
// Modus "review_request": Bitte um Prüfung an die Prüfperson (ohne Anhang, mit Link zum Portal).
// Modus "review_done": Ergebnis der Prüfung an das Rechnungspostfach, bei Freigabe mit der PDF samt Prüfvermerk.
//
// Benötigte Secrets (Supabase-Dashboard → Edge Functions → Secrets):
//   SMTP_HOST  z. B. hbv-basketball.de
//   SMTP_PORT  465 (SSL)
//   SMTP_USER  rechnungen@hbv-basketball.de
//   SMTP_PASS  Passwort des Postfachs (nur hier eintragen, nie im Code oder auf GitHub)
//   MAIL_FROM  z. B. "HBV Abrechnung <rechnungen@hbv-basketball.de>"
//   SITE_URL   optional, Adresse des Portals für den Link in der Prüfungsmail
//              (Standard: https://abrechnung.hbv-basketball.de/)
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
const fmtDate = (s: string) => { const [y, m, d] = String(s).slice(0, 10).split("-"); return `${d}.${m}.${y}`; };
const fmtDateTime = (s: string) =>
  new Date(s).toLocaleString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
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

  let body: { claimId?: string; reviewId?: string; mode?: string; reason?: string };
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage." }, 400); }
  const MODES = ["correction", "deleted", "review_request", "review_done"];
  const mode = MODES.includes(String(body.mode)) ? String(body.mode) : "submit";
  const isReviewMode = mode === "review_request" || mode === "review_done";

  const { data: caller } = await admin.from("profiles").select("role, blocked").eq("id", user.id).single();
  const isAdmin = caller?.role === "admin" && !caller?.blocked;

  // Bei den Prüfungsmails wird die Abrechnung über die Prüfung gefunden
  let review: Record<string, any> | null = null;
  if (isReviewMode) {
    const { data: rv } = await admin.from("claim_reviews").select("*").eq("id", String(body.reviewId ?? "")).single();
    if (!rv) return json({ error: "Prüfung nicht gefunden." }, 404);
    review = rv;
    const isReviewer = !caller?.blocked && (user.email ?? "").toLowerCase() === String(rv.reviewer_email).toLowerCase();
    if (mode === "review_request" && !isAdmin) return json({ error: "Nur die Geschäftsstelle darf das." }, 403);
    if (mode === "review_request" && rv.status !== "offen") return json({ error: "Diese Prüfung ist nicht mehr offen." }, 409);
    if (mode === "review_done" && !(isAdmin || isReviewer)) return json({ error: "Keine Berechtigung." }, 403);
    if (mode === "review_done" && !["freigegeben", "beanstandet"].includes(rv.status)) return json({ error: "Die Prüfung ist noch nicht abgeschlossen." }, 409);
  }

  const claimId = review ? review.claim_id : String(body.claimId ?? "");
  const { data: claim, error: claimError } = await admin.from("claims").select("*").eq("id", claimId).single();
  if (claimError || !claim) return json({ error: "Abrechnung nicht gefunden." }, 404);
  if (!isReviewMode) {
    if (!isAdmin && (claim.user_id !== user.id || caller?.blocked)) return json({ error: "Keine Berechtigung." }, 403);
    if (mode !== "submit" && !isAdmin) return json({ error: "Nur die Geschäftsstelle darf das." }, 403);
  }
  if (claim.status === "entwurf") return json({ error: "Die Abrechnung ist noch nicht eingereicht." }, 400);

  const d = claim.data ?? {};
  const snap = d.snapshot ?? {};
  const { data: cfg } = await admin.from("app_config").select("value").eq("key", "settings").maybeSingle();
  const recipient = cfg?.value?.recipient || Deno.env.get("MAIL_TO") || "rechnungen@hbv-basketball.de";
  if (!Deno.env.get("SMTP_HOST") || !Deno.env.get("SMTP_USER") || !Deno.env.get("SMTP_PASS")) {
    const msg = "Der Mailversand ist noch nicht eingerichtet (SMTP-Zugang fehlt in den Supabase-Secrets).";
    if (mode === "review_request") await admin.from("claim_reviews").update({ notify_error: msg }).eq("id", review!.id);
    else if (mode === "review_done") await admin.from("claim_reviews").update({ done_mail_error: msg }).eq("id", review!.id);
    else if (mode !== "deleted") await admin.from("claims").update({ mail_error: msg }).eq("id", claim.id);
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

  if (mode === "review_request" || mode === "review_done") {
    const rv = review!;
    const who = `${snap.nachname ?? ""}, ${snap.vorname ?? ""}`;
    const total = Number(claim.total ?? d.total ?? 0);
    const zeitraum = d.von ? fmtDate(d.von) + (d.bis && d.bis !== d.von ? ` bis ${fmtDate(d.bis)}` : "") : "";
    const facts = [
      `Abrechnung: ${claim.nr}`,
      `Von: ${who}`,
      `Abrechnung für: ${d.fuer ?? ""}`,
      `Anlass: ${d.anlass ?? ""}`,
      zeitraum ? `Zeitraum: ${zeitraum}` : "",
      `Betrag: ${eur(total)}`,
    ].filter(Boolean).join("\n");
    try {
      if (mode === "review_request") {
        const site = Deno.env.get("SITE_URL") || "https://abrechnung.hbv-basketball.de/";
        const text = `Hallo ${rv.reviewer_name || ""},\n\n` +
          `die Geschäftsstelle bittet dich, die folgende Abrechnung sachlich zu prüfen:\n\n${facts}\n` +
          (rv.hint ? `\nHinweis der Geschäftsstelle: ${rv.hint}\n` : "") +
          `\nSo geht es:\n` +
          `1. Melde dich im Abrechnungsportal an: ${site}\n` +
          `2. Öffne „Zu prüfen“. Dort findest du die Abrechnung mit allen Belegen.\n` +
          `3. Setze den Haken „Sachlich richtig“ und gib die Abrechnung frei, oder beanstande sie mit einer kurzen Begründung.\n\n` +
          `Bitte melde dich mit dieser E-Mail-Adresse an (${rv.reviewer_email}). ` +
          `Falls du noch kein Konto hast, registriere dich zuerst mit genau dieser Adresse.\n\n` +
          `Viele Grüße\nHessischer Basketball Verband · Geschäftsstelle`;
        await transporter.sendMail({ from, to: rv.reviewer_email, replyTo: recipient, subject: `Bitte prüfen: Abrechnung ${claim.nr} – ${who}`, text });
        await admin.from("claim_reviews").update({ notified_at: new Date().toISOString(), notify_error: null }).eq("id", rv.id);
        return json({ ok: true });
      }
      const ok = rv.status === "freigegeben";
      const decided = rv.decided_at ? fmtDateTime(rv.decided_at) : "";
      const text = `${ok ? "Die Abrechnung wurde sachlich geprüft und freigegeben." : "Die Abrechnung wurde bei der Prüfung beanstandet."}\n\n${facts}\n\n` +
        `Prüfperson: ${rv.reviewer_name}${rv.reviewer_funktion ? ` (${rv.reviewer_funktion})` : ""}, ${rv.reviewer_email}\n` +
        `${ok ? "Freigegeben" : "Beanstandet"} am: ${decided}\n` +
        (rv.note ? `${ok ? "Bemerkung" : "Begründung"}: ${rv.note}\n` : "");
      const attachments: { filename: string; content: Uint8Array; contentType: string }[] = [];
      let hinweis = "";
      if (ok) {
        const { data: file } = await admin.storage.from("belege").download(`${claim.user_id}/${claim.id}/abrechnung_geprueft.pdf`);
        if (file) attachments.push({ filename: safe(`Abrechnung_${claim.nr}_${snap.nachname ?? ""}_geprueft`) + ".pdf", content: new Uint8Array(await file.arrayBuffer()), contentType: "application/pdf" });
        hinweis = file ? "\nDie Abrechnung mit Prüfvermerk und allen Belegen ist als PDF angehängt." : "\nDie PDF mit Prüfvermerk konnte nicht erstellt werden. Sie lässt sich im Portal unter „PDF“ ansehen.";
      }
      await transporter.sendMail({
        from, to: recipient, replyTo: rv.reviewer_email,
        subject: `${ok ? "Geprüft" : "Beanstandet"}: Abrechnung ${claim.nr} – ${who}`,
        text: text + hinweis, attachments,
      });
      await admin.from("claim_reviews").update({ done_mail_at: new Date().toISOString(), done_mail_error: null }).eq("id", rv.id);
      return json({ ok: true, recipient });
    } catch (e) {
      const msg = `E-Mail-Versand fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`;
      await admin.from("claim_reviews").update(mode === "review_request" ? { notify_error: msg } : { done_mail_error: msg }).eq("id", rv.id);
      return json({ error: msg }, 502);
    }
  }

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
