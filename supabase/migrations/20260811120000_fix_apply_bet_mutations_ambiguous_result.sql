-- Corrige "column reference "result" is ambiguous" em apply_bet_mutations.
-- A variável local `result` tinha o mesmo nome da coluna `bet_mutations.result`,
-- o que deixava o Postgres sem saber qual dos dois `SELECT result INTO result`
-- se referia à coluna e qual à variável. Renomeada para `mutation_result`.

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
