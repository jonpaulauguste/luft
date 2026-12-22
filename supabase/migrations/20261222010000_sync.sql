-- One table holds everything Luft syncs. Each device keeps its own copy and
-- exchanges the records that changed.

create schema private;
revoke all on schema private from public, anon, authenticated;

create sequence private.record_seq;

create table public.records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('username', 'game', 'analysis', 'card')),
  id text not null check (length(id) between 1 and 60),
  -- The higher revision wins. For a card it's when you last practised.
  revision bigint not null check (revision >= 0),
  data jsonb not null check (octet_length(data::text) < 400000),
  -- Set by the server on every write, so a device can ask for what's new.
  seq bigint not null,
  primary key (user_id, kind, id)
);
create index records_by_seq on public.records (user_id, seq);

create function private.stamp_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Skipping the row keeps what's already there.
  if tg_op = 'UPDATE' and new.revision <= old.revision then
    return null;
  end if;
  -- One writer at a time, so a device never sees a later number before an earlier one.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  new.seq := pg_catalog.nextval('private.record_seq');
  return new;
end $$;
revoke all on function private.stamp_record() from public, anon, authenticated;

create trigger stamp before insert or update on public.records
for each row execute function private.stamp_record();

alter table public.records enable row level security;
revoke all on public.records from anon, authenticated;
grant select, insert, update, delete on public.records to authenticated;

create policy "Owners read their records" on public.records
for select to authenticated using ((select auth.uid()) = user_id);
create policy "Owners add their records" on public.records
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Owners change their records" on public.records
for update to authenticated
using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Owners delete their records" on public.records
for delete to authenticated using ((select auth.uid()) = user_id);

-- Luft is for one person. Once an account is confirmed, no other can be created
-- or confirmed. An unconfirmed one doesn't count, so a mistyped address can't lock
-- the owner out.
create function private.only_one_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(1);
  if exists (
    select from auth.users where id <> new.id and email_confirmed_at is not null
  ) then
    raise exception 'Luft already has an owner';
  end if;
  return new;
end $$;
revoke all on function private.only_one_account() from public, anon, authenticated;

create trigger only_one_account before insert or update of email_confirmed_at on auth.users
for each row execute function private.only_one_account();
