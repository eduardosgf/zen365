begin;

select plan(11);

-- Auth context used by auth.uid()/RLS inside the tests.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_config('request.jwt.claim.role', 'authenticated', false);

-- Wire helpers mirroring the extension/web clients.
create or replace function t_mutation(mid uuid, kind text, bid uuid, expected bigint, payload jsonb default 'null'::jsonb)
returns jsonb language sql as $$
  select jsonb_build_object(
    'mutationId', mid, 'type', kind, 'betId', bid,
    'expectedVersion', expected, 'bet', payload
  );
$$;

create or replace function t_upsert(mid uuid, bid uuid, stake numeric, status text default 'pending', source_key text default 'k', expected bigint default 0)
returns jsonb language sql as $$
  select t_mutation(mid, 'upsert', bid, expected,
    jsonb_build_object(
      'id', bid, 'stake', stake, 'status', status,
      'statusSource', 'scraped', 'source', 'extension', 'sourceKey', source_key
    )
  );
$$;

create or replace function t_apply(ops jsonb)
returns jsonb language sql as $$
  select public.apply_bet_mutations(ops);
$$;

create or replace function t_status_of(results jsonb, mid uuid)
returns text language sql as $$
  select result->>'status'
  from jsonb_array_elements(results) as result
  where result->>'mutationId' = mid::text;
$$;

-- A brand new authenticated user must not see bets before any exist.
select is(count(*), 0::bigint, 'authed user starts empty') from public.bets;

-- 1) First-time upsert applies and increments version to 1.
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_upsert('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 50)));
  if t_status_of(results, '11111111-1111-1111-1111-111111111111') <> 'applied' then
    raise exception 'expected applied';
  end if;
end;
$$;
select is(version, 1::bigint, 'insert sets version 1')
  from public.bets where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- 2) Replay of the exact same mutation id is idempotent (already recorded).
select is(t_status_of(t_apply(jsonb_build_array(t_upsert('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 50))), '11111111-1111-1111-1111-111111111111'),
  'applied', 'replay returns the original result (idempotent)');

-- 3) A stale upsert (wrong expectedVersion) conflicts instead of clobbering.
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_upsert('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 999, 'won', 'k', 45)));
  if t_status_of(results, '22222222-2222-2222-2222-222222222222') <> 'conflict' then
    raise exception 'expected conflict';
  end if;
end;
$$;
select is(status, 'pending', 'stale upsert must not overwrite the current row')
  from public.bets where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- 4) Successful settle requires the current version and is recorded.
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_upsert('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 999, 'won', 'k', 1)));
  if t_status_of(results, '33333333-3333-3333-3333-333333333333') <> 'applied' then
    raise exception 'expected applied';
  end if;
end;
$$;
select is(status, 'won', 'settlement applied with correct version') from public.bets where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

-- 5) Archive soft-deletes and brings it out of the active SELECT set.
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_mutation('44444444-4444-4444-4444-444444444444', 'archive', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2)));
  if t_status_of(results, '44444444-4444-4444-4444-444444444444') <> 'applied' then
    raise exception 'expected applied';
  end if;
end;
$$;
select is(count(*), 0::bigint, 'archived bet hidden from active reads')
  from public.bets where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and deleted_at is null;

-- 6) An old upsert cannot silently restore an archived bet (version guard).
-- The archived row has version 3 now; an old expectedVersion must conflict.
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_upsert('55555555-5555-5555-5555-555555555555', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 50, 'pending', 'k', 1)));
  if t_status_of(results, '55555555-5555-5555-5555-555555555555') <> 'conflict' then
    raise exception 'expected conflict';
  end if;
end;
$$;
select is(count(*), 0::bigint, 'archived row is not restored by a stale upsert')
  from public.bets where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and deleted_at is null;

-- 7) Invalid payload types are rejected outright.
select throws_ok(
  $$ select t_apply(jsonb_build_array(t_upsert('66666666-6666-6666-6666-666666666666', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 0))) $$,
  null, null, 'zero stake rejected');

select throws_ok(
  $$ select t_apply(jsonb_build_array(jsonb_build_object('type', 'delete', 'mutationId', '77777777-7777-7777-7777-777777777777', 'betId', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'expectedVersion', 0))) $$,
  null, null, 'unknown mutation type rejected');

-- 8) Anonymous callers are rejected by the RPC.
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$ select public.apply_bet_mutations('[]'::jsonb) $$,
  '42501', null, 'anonymous caller rejected');

-- 9) RLS: a second user cannot read the first user s stored row.
-- Re-seed a row as user 1, then switch to user 2 and assert invisibility.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
do $$
declare results jsonb;
begin
  results := t_apply(jsonb_build_array(t_upsert('88888888-8888-8888-8888-888888888888', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 25)));
end;
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select is(count(*), 0::bigint, 'user 2 cannot see user 1 s bet (RLS)')
  from public.bets where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

rollback;