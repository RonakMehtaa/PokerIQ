create table public.poker_data_generations (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  generation uuid not null
);
alter table public.poker_data_generations enable row level security;
revoke all on public.poker_data_generations from public,anon,authenticated;
grant select on public.poker_data_generations to authenticated;
create policy owner_scope on public.poker_data_generations for select to authenticated using(owner_id=(select auth.uid()));

create function poker_private.rotate_poker_data_generation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.scope='reset' and new.phase='database' and (tg_op='INSERT' or old.id is distinct from new.id) then
    insert into public.poker_data_generations(owner_id,generation) values(new.owner_id,new.id)
      on conflict(owner_id) do update set generation=excluded.generation;
  end if;
  return null;
end;
$$;
create trigger rotate_poker_data_generation after insert or update on public.poker_data_operations
  for each row execute function poker_private.rotate_poker_data_generation();
