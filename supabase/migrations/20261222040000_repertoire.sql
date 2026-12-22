-- Luft 0.4 also syncs the openings you've chosen to play.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check
  check (kind in ('username', 'game', 'analysis', 'card', 'repertoire'));
