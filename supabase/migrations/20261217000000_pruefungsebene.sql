-- Prüfungsebene: Die Geschäftsstelle leitet einzelne Abrechnungen an eine Prüfperson weiter.
-- Die Prüfperson sieht nur diese Abrechnungen mit ihren Belegen und gibt sie frei oder beanstandet sie.
-- Ergänzt die bestehenden Tabellen; vorhandene Abrechnungen bleiben unverändert.
-- Prüfpersonen werden über ihre E-Mail-Adresse erkannt (Anmeldung mit genau dieser Adresse).

create table if not exists public.claim_reviews (
  id                 uuid primary key default gen_random_uuid(),
  claim_id           uuid not null references public.claims (id) on delete cascade,
  reviewer_email     text not null check (reviewer_email <> ''),
  reviewer_name      text not null default '',
  reviewer_funktion  text not null default '',
  hint               text not null default '',            -- Hinweis der Geschäftsstelle an die Prüfperson
  status             text not null default 'offen' check (status in ('offen', 'freigegeben', 'beanstandet', 'zurueckgezogen')),
  note               text not null default '',            -- Bemerkung bzw. Begründung der Prüfperson
  requested_by       uuid,
  requested_by_name  text not null default '',
  requested_at       timestamptz not null default now(),
  decided_at         timestamptz,
  decided_by         uuid,
  notified_at        timestamptz,                          -- Mail an die Prüfperson verschickt
  notify_error       text,
  done_mail_at       timestamptz,                          -- Mail „Prüfung erledigt“ an das Rechnungspostfach
  done_mail_error    text
);
create index if not exists claim_reviews_claim_idx on public.claim_reviews (claim_id);
create index if not exists claim_reviews_email_idx on public.claim_reviews (reviewer_email);
-- Je Abrechnung höchstens eine offene Prüfung
create unique index if not exists claim_reviews_one_open on public.claim_reviews (claim_id) where status = 'offen';

-- ---------------------------------------------------------------
-- Hilfsfunktionen (nicht öffentliches Schema)
-- ---------------------------------------------------------------
create or replace function private.my_email() returns text
language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- Ist die angemeldete Person Prüfperson dieser Abrechnung (offen oder schon entschieden, nicht zurückgeholt)?
create or replace function private.is_reviewer_of(p_claim uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select private.is_active() and exists (
    select 1 from public.claim_reviews r
    where r.claim_id = p_claim and r.reviewer_email = private.my_email() and r.status <> 'zurueckgezogen')
$$;

-- Dasselbe für eine Datei im Belegspeicher: Pfad „Konto-ID/Abrechnungs-ID/Datei“
create or replace function private.is_reviewer_path(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select private.is_active() and exists (
    select 1 from public.claim_reviews r join public.claims c on c.id = r.claim_id
    where r.claim_id::text = (storage.foldername(p_name))[2]
      and c.user_id::text = (storage.foldername(p_name))[1]
      and r.reviewer_email = private.my_email() and r.status <> 'zurueckgezogen')
$$;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------
-- Schutz der Prüfdaten
-- Geschäftsstelle: weiterleiten und offene Prüfung zurückholen.
-- Prüfperson: nur die eigene offene Prüfung entscheiden (freigegeben / beanstandet) mit Bemerkung.
-- ---------------------------------------------------------------
create or replace function public.reviews_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_email text; snap_email text; claim_status text;
begin
  if tg_op = 'INSERT' then
    new.reviewer_email := lower(trim(new.reviewer_email));
    select lower(coalesce(p.email, '')), lower(coalesce(c.data -> 'snapshot' ->> 'email', '')), c.status
      into owner_email, snap_email, claim_status
      from public.claims c left join public.profiles p on p.id = c.user_id where c.id = new.claim_id;
    if claim_status is null or claim_status = 'entwurf' then
      raise exception 'Nur eingereichte Abrechnungen können zur Prüfung weitergeleitet werden.';
    end if;
    if new.reviewer_email in (owner_email, snap_email) then
      raise exception 'Eine Prüfperson kann ihre eigene Abrechnung nicht prüfen.';
    end if;
    new.status := 'offen'; new.note := ''; new.requested_at := now();
    new.decided_at := null; new.decided_by := null;
    new.notified_at := null; new.notify_error := null; new.done_mail_at := null; new.done_mail_error := null;
    if private.is_api_user() then new.requested_by := auth.uid(); end if;
    return new;
  end if;

  if private.is_api_user() and not private.is_admin() then
    -- Prüfperson
    if old.status <> 'offen' then raise exception 'Diese Prüfung ist bereits abgeschlossen.'; end if;
    if new.status not in ('freigegeben', 'beanstandet') then raise exception 'Ungültige Entscheidung.'; end if;
    new.note := left(trim(coalesce(new.note, '')), 1000);
    if new.status = 'beanstandet' and new.note = '' then raise exception 'Bitte eine Begründung angeben.'; end if;
    new.id := old.id; new.claim_id := old.claim_id; new.reviewer_email := old.reviewer_email;
    new.reviewer_name := old.reviewer_name; new.reviewer_funktion := old.reviewer_funktion; new.hint := old.hint;
    new.requested_by := old.requested_by; new.requested_by_name := old.requested_by_name; new.requested_at := old.requested_at;
    new.notified_at := old.notified_at; new.notify_error := old.notify_error;
    new.done_mail_at := old.done_mail_at; new.done_mail_error := old.done_mail_error;
    new.decided_at := now(); new.decided_by := auth.uid();
  elsif private.is_api_user() then
    -- Geschäftsstelle: Status nur von „offen“ auf „zurückgezogen“
    new.id := old.id; new.claim_id := old.claim_id; new.reviewer_email := old.reviewer_email;
    new.requested_at := old.requested_at; new.requested_by := old.requested_by;
    if new.status <> old.status then
      if not (old.status = 'offen' and new.status = 'zurueckgezogen') then
        raise exception 'Die Geschäftsstelle kann nur eine offene Prüfung zurückholen.';
      end if;
      new.decided_at := now(); new.decided_by := auth.uid();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists reviews_guard on public.claim_reviews;
create trigger reviews_guard before insert or update on public.claim_reviews
  for each row execute function public.reviews_guard();
revoke execute on function public.reviews_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------
-- Zugriffsregeln
-- ---------------------------------------------------------------
alter table public.claim_reviews enable row level security;

drop policy if exists "reviews_select" on public.claim_reviews;
create policy "reviews_select" on public.claim_reviews for select to authenticated
  using (private.is_admin() or (reviewer_email = private.my_email() and status <> 'zurueckgezogen' and private.is_active()));
drop policy if exists "reviews_insert" on public.claim_reviews;
create policy "reviews_insert" on public.claim_reviews for insert to authenticated
  with check (private.is_admin());
drop policy if exists "reviews_update" on public.claim_reviews;
create policy "reviews_update" on public.claim_reviews for update to authenticated
  using (private.is_admin() or (reviewer_email = private.my_email() and status = 'offen' and private.is_active()))
  with check (private.is_admin() or reviewer_email = private.my_email());
drop policy if exists "reviews_delete" on public.claim_reviews;
create policy "reviews_delete" on public.claim_reviews for delete to authenticated
  using (private.is_admin());

-- Prüfpersonen lesen die weitergeleiteten Abrechnungen (ändern können sie sie nicht)
drop policy if exists "claims_select" on public.claims;
create policy "claims_select" on public.claims for select to authenticated
  using (user_id = auth.uid() or private.is_admin() or private.is_reviewer_of(id));

-- ... und deren Belege
drop policy if exists "belege_select" on storage.objects;
create policy "belege_select" on storage.objects for select to authenticated
  using (bucket_id = 'belege' and ((storage.foldername(name))[1] = auth.uid()::text or private.is_admin() or private.is_reviewer_path(name)));

-- Prüfpersonen legen nach der Freigabe die PDF mit Prüfvermerk ab (nur diese eine Datei)
drop policy if exists "belege_pruef_insert" on storage.objects;
create policy "belege_pruef_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and storage.filename(name) = 'abrechnung_geprueft.pdf' and private.is_reviewer_path(name));
drop policy if exists "belege_pruef_update" on storage.objects;
create policy "belege_pruef_update" on storage.objects for update to authenticated
  using (bucket_id = 'belege' and storage.filename(name) = 'abrechnung_geprueft.pdf' and private.is_reviewer_path(name))
  with check (bucket_id = 'belege' and storage.filename(name) = 'abrechnung_geprueft.pdf' and private.is_reviewer_path(name));

-- Die Liste der Prüfpersonen (app_config, Schlüssel „pruefer“) enthält private E-Mail-Adressen:
-- nur die Geschäftsstelle darf sie lesen. Alle übrigen Einstellungen bleiben für alle Angemeldeten lesbar.
drop policy if exists "config_select" on public.app_config;
create policy "config_select" on public.app_config for select to authenticated
  using (key <> 'pruefer' or private.is_admin());
