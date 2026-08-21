-- Tabela de configurações de gestão por usuário
create table if not exists public.user_management_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  initial_bankroll numeric(12,2) not null default 0,
  default_stake numeric(12,2) not null default 50,
  stake_method text not null default 'fixed' check (stake_method in ('fixed', 'percent')),
  default_stake_percent numeric(5,2) not null default 1,
  daily_loss_limit numeric(12,2),
  weekly_loss_limit numeric(12,2),
  max_stake numeric(12,2),
  max_exposure_percent numeric(5,2),
  max_drawdown_percent numeric(5,2),
  alert_threshold_50 boolean not null default true,
  alert_threshold_80 boolean not null default true,
  alert_threshold_100 boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_management_settings_user_id_key unique (user_id)
);

alter table public.user_management_settings enable row level security;

create policy "users manage own settings"
  on public.user_management_settings
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create trigger user_management_settings_updated_at
  before update on public.user_management_settings
  for each row execute function public.set_updated_at();

-- Função RPC para upsert de configurações de gestão
create or replace function public.upsert_management_settings(
  p_initial_bankroll numeric default 0,
  p_default_stake numeric default 50,
  p_stake_method text default 'fixed',
  p_default_stake_percent numeric default 1,
  p_daily_loss_limit numeric default null,
  p_weekly_loss_limit numeric default null,
  p_max_stake numeric default null,
  p_max_exposure_percent numeric default null,
  p_max_drawdown_percent numeric default null,
  p_alert_threshold_50 boolean default true,
  p_alert_threshold_80 boolean default true,
  p_alert_threshold_100 boolean default true
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  insert into public.user_management_settings (
    user_id, initial_bankroll, default_stake, stake_method, default_stake_percent,
    daily_loss_limit, weekly_loss_limit, max_stake,
    max_exposure_percent, max_drawdown_percent,
    alert_threshold_50, alert_threshold_80, alert_threshold_100
  ) values (
    v_user_id, p_initial_bankroll, p_default_stake, p_stake_method, p_default_stake_percent,
    p_daily_loss_limit, p_weekly_loss_limit, p_max_stake,
    p_max_exposure_percent, p_max_drawdown_percent,
    p_alert_threshold_50, p_alert_threshold_80, p_alert_threshold_100
  )
  on conflict (user_id) do update set
    initial_bankroll = excluded.initial_bankroll,
    default_stake = excluded.default_stake,
    stake_method = excluded.stake_method,
    default_stake_percent = excluded.default_stake_percent,
    daily_loss_limit = excluded.daily_loss_limit,
    weekly_loss_limit = excluded.weekly_loss_limit,
    max_stake = excluded.max_stake,
    max_exposure_percent = excluded.max_exposure_percent,
    max_drawdown_percent = excluded.max_drawdown_percent,
    alert_threshold_50 = excluded.alert_threshold_50,
    alert_threshold_80 = excluded.alert_threshold_80,
    alert_threshold_100 = excluded.alert_threshold_100,
    updated_at = now()
  returning to_jsonb(user_management_settings.*) into v_result;

  return jsonb_build_object('ok', true, 'settings', v_result);
end;
$$;
