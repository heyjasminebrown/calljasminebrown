-- Texts and calls from numbers that aren't in the CRM and have no known
-- name wait here instead of creating a nameless contact. Jasmine names
-- them (they become a contact, messages included) or dismisses them,
-- from Messages -> Unknown numbers.
create table if not exists public.held_quo_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  kind text not null check (kind in ('text', 'call')),
  direction text not null default 'inbound',
  body text,
  occurred_at timestamptz not null default now(),
  quo_id text not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (owner_id, kind, quo_id)
);
create index if not exists held_quo_events_owner_phone on public.held_quo_events (owner_id, phone, occurred_at);

alter table public.held_quo_events enable row level security;
grant select, insert, update, delete on public.held_quo_events to authenticated;

-- Same access rule as every other table: the CRM owner (and their team,
-- once team logins are set up).
do $$
begin
  drop policy if exists "owner full access" on public.held_quo_events;
  if exists (select 1 from pg_proc where proname = 'crm_owner_id') then
    create policy "owner full access" on public.held_quo_events
      for all using (owner_id = (select public.crm_owner_id())) with check (owner_id = (select public.crm_owner_id()));
  else
    create policy "owner full access" on public.held_quo_events
      for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
  end if;
end $$;
