create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bets (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('extension', 'web_manual', 'legacy_import')),
  source_installation_id uuid,
  source_key text not null,
  captured_at timestamptz not null,
  event text,
  selection text,
  market text,
  team1 text,
  team2 text,
  odds numeric(12, 4) check (odds is null or odds > 0),
  stake numeric(12, 2) not null check (stake > 0),
  potential_return numeric(12, 2),
  actual_return numeric(12, 2),
  status text not null check (status in ('pending', 'won', 'lost', 'void', 'cashout')),
  status_source text not null default 'scraped' check (status_source in ('scraped', 'manual')),
  profit numeric(12, 2),
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint bets_amounts_match_status check (
    (status = 'pending' and actual_return is null and profit is null)
    or (status = 'lost' and actual_return = 0 and profit = -stake)
    or (status = 'void' and actual_return = stake and profit = 0)
    or (status in ('won', 'cashout') and actual_return >= 0 and profit = actual_return - stake)
  )
);

-- source_key is a best-effort identifier from the bet365 DOM. It must not be
-- globally unique per user because a page may not expose a ticket and two
-- wagers with the same displayed details are both valid.
create index bets_user_source_key_idx on public.bets (user_id, source_key) where deleted_at is null;
create index bets_user_captured_at_idx on public.bets (user_id, captured_at desc) where deleted_at is null;
create index bets_user_updated_at_idx on public.bets (user_id, updated_at desc);

create table public.bet_mutations (
  mutation_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  bet_id uuid not null,
  operation text not null check (operation in ('upsert', 'archive')),
  result jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger bets_updated_at before update on public.bets
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger auth_user_profile
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.bets enable row level security;
alter table public.bet_mutations enable row level security;

create policy "profiles are private" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());
create policy "users read own active bets" on public.bets
  for select using (user_id = auth.uid() and deleted_at is null);

create or replace function public.apply_bet_mutations(operations jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  operation jsonb;
  payload jsonb;
  mutation uuid;
  target_id uuid;
  expected bigint;
  existing public.bets;
  canonical public.bets;
  results jsonb := '[]'::jsonb;
  mutation_result jsonb;
  operation_type text;
  final_status text;
  final_stake numeric(12,2);
  final_return numeric(12,2);
  final_profit numeric(12,2);
begin
  if caller is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if jsonb_typeof(operations) <> 'array' or jsonb_array_length(operations) > 100 then
    raise exception 'operations must be an array of at most 100 items';
  end if;

  for operation in select value from jsonb_array_elements(operations)
  loop
    mutation := (operation->>'mutationId')::uuid;
    target_id := (operation->>'betId')::uuid;
    expected := coalesce((operation->>'expectedVersion')::bigint, 0);
    operation_type := operation->>'type';

    if mutation is null or target_id is null or operation_type not in ('upsert', 'archive') then
      raise exception 'invalid mutation';
    end if;

    select bet_mutations.result into mutation_result from public.bet_mutations where mutation_id = mutation and user_id = caller;
    if found then
      results := results || jsonb_build_array(mutation_result);
      continue;
    end if;

    select * into existing from public.bets where id = target_id and user_id = caller for update;

    if operation_type = 'archive' then
      if not found then
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'not_found', 'betId', target_id);
      elsif existing.version <> expected then
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'conflict', 'bet', to_jsonb(existing));
      else
        update public.bets set deleted_at = now(), version = version + 1 where id = target_id returning * into canonical;
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'applied', 'bet', to_jsonb(canonical));
      end if;
    else
      payload := operation->'bet';
      if payload is null then raise exception 'upsert mutation requires bet'; end if;
      final_status := coalesce(payload->>'status', 'pending');
      final_stake := (payload->>'stake')::numeric(12,2);
      if final_stake is null or final_stake <= 0 or final_status not in ('pending', 'won', 'lost', 'void', 'cashout') then
        raise exception 'invalid bet payload';
      end if;
      final_return := case final_status
        when 'pending' then null
        when 'lost' then 0
        when 'void' then final_stake
        else coalesce((payload->>'actualReturn')::numeric(12,2), (payload->>'potentialReturn')::numeric(12,2))
      end;
      if final_status in ('won', 'cashout') and final_return is null then raise exception 'terminal return required'; end if;
      final_profit := case final_status
        when 'pending' then null
        when 'lost' then -final_stake
        when 'void' then 0
        else final_return - final_stake
      end;

      if found and existing.version <> expected then
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'conflict', 'bet', to_jsonb(existing));
      elsif found then
        update public.bets set
          event = payload->>'event', selection = payload->>'selection', market = payload->>'market',
          team1 = payload->>'team1', team2 = payload->>'team2', odds = (payload->>'odds')::numeric,
          stake = final_stake, potential_return = (payload->>'potentialReturn')::numeric,
          actual_return = final_return, status = final_status,
          status_source = coalesce(payload->>'statusSource', 'scraped'), profit = final_profit,
          deleted_at = null, version = version + 1
        where id = target_id returning * into canonical;
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'applied', 'bet', to_jsonb(canonical));
      else
        insert into public.bets (
          id, user_id, source, source_installation_id, source_key, captured_at, event, selection, market,
          team1, team2, odds, stake, potential_return, actual_return, status, status_source, profit
        ) values (
          target_id, caller, coalesce(payload->>'source', 'extension'), nullif(payload->>'sourceInstallationId', '')::uuid,
          coalesce(nullif(payload->>'sourceKey', ''), target_id::text), coalesce((payload->>'timestamp')::timestamptz, now()),
          payload->>'event', payload->>'selection', payload->>'market', payload->>'team1', payload->>'team2',
          (payload->>'odds')::numeric, final_stake, (payload->>'potentialReturn')::numeric, final_return,
          final_status, coalesce(payload->>'statusSource', 'scraped'), final_profit
        ) returning * into canonical;
        mutation_result := jsonb_build_object('mutationId', mutation, 'status', 'applied', 'bet', to_jsonb(canonical));
      end if;
    end if;

    insert into public.bet_mutations (mutation_id, user_id, bet_id, operation, result)
    values (mutation, caller, target_id, operation_type, mutation_result);
    results := results || jsonb_build_array(mutation_result);
  end loop;
  return results;
end;
$$;

revoke all on public.bet_mutations from anon, authenticated;
grant select on public.profiles, public.bets to authenticated;
grant execute on function public.apply_bet_mutations(jsonb) to authenticated;
