-- Konten löschen: Die Geschäftsstelle kann Konten von Personen löschen, die nicht mehr für den HBV tätig sind
-- oder die unvollständig angelegt wurden. Gelöscht werden Anmeldung, Profil, Entwürfe und deren Belege.
-- Eingereichte Abrechnungen bleiben wegen der Aufbewahrungspflicht erhalten. Sie behalten ihre user_id,
-- damit die Ablage der Belege ({user_id}/{claim_id}/…) und die PDFs weiter gefunden werden. Name, Anschrift
-- und Bankverbindung stehen ohnehin in der Abrechnung selbst (snapshot). Deshalb entfällt der Fremdschlüssel
-- auf profiles; neue Abrechnungen erhalten user_id weiterhin über claims_guard (auth.uid()).
-- Das Löschen übernimmt die Edge Function „delete-user“ (nur für die Geschäftsstelle).

alter table public.claims drop constraint if exists claims_user_id_fkey;

-- Protokoll gelöschter Konten (lesen nur die Geschäftsstelle, schreiben nur die Edge Function)
create table if not exists public.user_deletions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,
  name            text not null default '',
  email           text not null default '',
  reason          text not null check (reason <> ''),
  kept_claims     int not null default 0,      -- eingereichte Abrechnungen, die erhalten bleiben
  deleted_drafts  int not null default 0,      -- gelöschte Entwürfe
  deleted_by      uuid not null,
  deleted_by_name text not null default '',
  deleted_at      timestamptz not null default now()
);
alter table public.user_deletions enable row level security;
drop policy if exists "user_deletions_admin_select" on public.user_deletions;
create policy "user_deletions_admin_select" on public.user_deletions for select to authenticated
  using (private.is_admin());
