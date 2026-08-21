-- Cria tabela de saldos por conta bet365 + RPC para upsert.
-- Cada usuário tem N contas bet365 (account = nome da conta), cada uma com
-- um saldo (balance) e timestamp de quando foi capturado.

create table if not exists public.accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  account text not null,
  balance numeric(12,2) not null,
  captured_at timestamptz not null default now(),
  primary key (user_id, account)
);

alter table public.accounts enable row level security;

create policy "users read own accounts"
  on public.accounts for select
  using (user_id = auth.uid());

create policy "users insert own accounts"
  on public.accounts for insert
  with check (user_id = auth.uid());

create policy "users update own accounts"
  on public.accounts for update
  using (user_id = auth.uid());

-- RPC chamada pela extensão para upsertar o saldo de uma conta bet365.
-- Recebe o nome da conta e o saldo; o user_id é extraído de auth.uid().
create or replace function public.upsert_account_balance(
  p_account text,
  p_balance numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  result public.accounts;
begin
  if caller is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_account is null or p_account = '' then raise exception 'account name is required'; end if;
  if p_balance is null then raise exception 'balance is required'; end if;

  insert into public.accounts (user_id, account, balance, captured_at)
  values (caller, p_account, p_balance, now())
  on conflict (user_id, account)
  do update set balance = excluded.balance, captured_at = excluded.captured_at
  returning * into result;

  return jsonb_build_object('ok', true, 'account', result.account, 'balance', result.balance);
end;
$$;