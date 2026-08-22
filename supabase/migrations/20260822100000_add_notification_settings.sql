-- Adicionar colunas de notificações à tabela de configurações de gestão
alter table public.user_management_settings
  add column if not exists notifications_enabled boolean not null default false,
  add column if not exists notify_on_green boolean not null default true,
  add column if not exists notify_on_loss boolean not null default true,
  add column if not exists notify_on_bet_placed boolean not null default true,
  add column if not exists notify_on_daily_goal boolean not null default true,
  add column if not exists notify_on_loss_limit boolean not null default true,
  add column if not exists daily_goal numeric(12,2),
  add column if not exists per_account_limits boolean not null default true;

-- Recriar a função RPC com os novos parâmetros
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
  p_alert_threshold_100 boolean default true,
  p_notifications_enabled boolean default false,
  p_notify_on_green boolean default true,
  p_notify_on_loss boolean default true,
  p_notify_on_bet_placed boolean default true,
  p_notify_on_daily_goal boolean default true,
  p_notify_on_loss_limit boolean default true,
  p_daily_goal numeric default null,
  p_per_account_limits boolean default true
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
    alert_threshold_50, alert_threshold_80, alert_threshold_100,
    notifications_enabled, notify_on_green, notify_on_loss, notify_on_bet_placed,
    notify_on_daily_goal, notify_on_loss_limit, daily_goal, per_account_limits
  ) values (
    v_user_id, p_initial_bankroll, p_default_stake, p_stake_method, p_default_stake_percent,
    p_daily_loss_limit, p_weekly_loss_limit, p_max_stake,
    p_max_exposure_percent, p_max_drawdown_percent,
    p_alert_threshold_50, p_alert_threshold_80, p_alert_threshold_100,
    p_notifications_enabled, p_notify_on_green, p_notify_on_loss, p_notify_on_bet_placed,
    p_notify_on_daily_goal, p_notify_on_loss_limit, p_daily_goal, p_per_account_limits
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
    notifications_enabled = excluded.notifications_enabled,
    notify_on_green = excluded.notify_on_green,
    notify_on_loss = excluded.notify_on_loss,
    notify_on_bet_placed = excluded.notify_on_bet_placed,
    notify_on_daily_goal = excluded.notify_on_daily_goal,
    notify_on_loss_limit = excluded.notify_on_loss_limit,
    daily_goal = excluded.daily_goal,
    per_account_limits = excluded.per_account_limits,
    updated_at = now()
  returning to_jsonb(user_management_settings.*) into v_result;

  return jsonb_build_object('ok', true, 'settings', v_result);
end;
$$;
