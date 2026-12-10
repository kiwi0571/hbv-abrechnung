-- Protokoll gelöschter Abrechnungen (nur die Geschäftsstelle kann lesen und schreiben).
-- Im Projekt „HBV Abrechnung“ (qnuqtvbztdkhjxqonhcn) bereits eingespielt.
create table if not exists public.claim_deletions (
  id              uuid primary key default gen_random_uuid(),
  claim_id        uuid not null,
  nr              text,
  user_id         uuid,
  total           numeric(12, 2),
  reason          text not null,
  deleted_by      uuid not null default auth.uid(),
  deleted_by_name text,
  snapshot        jsonb,
  deleted_at      timestamptz not null default now()
);
alter table public.claim_deletions enable row level security;
drop policy if exists "deletions_admin_select" on public.claim_deletions;
create policy "deletions_admin_select" on public.claim_deletions for select to authenticated using (private.is_admin());
drop policy if exists "deletions_admin_insert" on public.claim_deletions;
create policy "deletions_admin_insert" on public.claim_deletions for insert to authenticated with check (private.is_admin() and deleted_by = auth.uid());
