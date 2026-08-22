import { useCallback, useEffect, useState } from 'react';
import {
  calculateProfitForBets,
  calculateTotalStaked,
  calculateROI,
  calculateExposure,
  calculateExposurePercent,
  calculateDrawdown,
  calculateStakeStats,
  calculatePeriodPerformance,
  calculateRiskStatus,
  buildBankrollTimeline,
  filterBetsByPeriod,
  DEFAULT_MANAGEMENT_SETTINGS,
} from '@zen365/domain';
import type { Bet, ManagementPeriod, ManagementSettings, RiskStatusResult } from '@zen365/domain';
import { supabase } from '../supabase';
import { fetchAccountBalances, fetchBets } from '../lib/api';

export interface ManagementData {
  bets: Bet[];
  openBets: Bet[];
  currentBalance: number;
  initialBalance: number;
  period: ManagementPeriod;
  setPeriod: (p: ManagementPeriod) => void;
  profit: number;
  totalStaked: number;
  roi: number;
  bankroll: number;
  exposure: number;
  exposurePct: number;
  drawdown: ReturnType<typeof calculateDrawdown>;
  stakeStats: ReturnType<typeof calculateStakeStats>;
  periodPerformance: ReturnType<typeof calculatePeriodPerformance>;
  riskStatus: RiskStatusResult;
  bankrollTimeline: { date: string | null; value: number }[];
  settings: ManagementSettings;
  saveSettings: (s: Partial<ManagementSettings>) => Promise<void>;
  loading: boolean;
  error: string;
}

const SETTINGS_KEY = 'zen365-management-settings';

function loadLocalSettings(): ManagementSettings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_MANAGEMENT_SETTINGS, ...parsed };
  } catch { return null; }
}

function saveLocalSettings(s: ManagementSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

export function useManagement(): ManagementData {
  const [bets, setBets] = useState<Bet[]>([]);
  const [currentBalance, setCurrentBalance] = useState(0);
  const [period, setPeriod] = useState<ManagementPeriod>('all');
  const [settings, setSettings] = useState<ManagementSettings>(() => loadLocalSettings() || DEFAULT_MANAGEMENT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allBets, accounts] = await Promise.all([fetchBets(), fetchAccountBalances()]);
      setBets(allBets);

      const totalBalance = accounts.reduce((sum, a) => sum + (a.balance || 0), 0);
      setCurrentBalance(totalBalance);

      const { data: settingsData } = await supabase
        .from('user_management_settings')
        .select('*')
        .single();
      if (settingsData) {
        const loaded = {
          initialBankroll: settingsData.initial_bankroll ?? DEFAULT_MANAGEMENT_SETTINGS.initialBankroll,
          defaultStake: settingsData.default_stake ?? DEFAULT_MANAGEMENT_SETTINGS.defaultStake,
          stakeMethod: settingsData.stake_method ?? DEFAULT_MANAGEMENT_SETTINGS.stakeMethod,
          defaultStakePercent: settingsData.default_stake_percent ?? DEFAULT_MANAGEMENT_SETTINGS.defaultStakePercent,
          dailyLossLimit: settingsData.daily_loss_limit ?? DEFAULT_MANAGEMENT_SETTINGS.dailyLossLimit,
          weeklyLossLimit: settingsData.weekly_loss_limit ?? DEFAULT_MANAGEMENT_SETTINGS.weeklyLossLimit,
          maxStake: settingsData.max_stake ?? DEFAULT_MANAGEMENT_SETTINGS.maxStake,
          maxExposurePercent: settingsData.max_exposure_percent ?? DEFAULT_MANAGEMENT_SETTINGS.maxExposurePercent,
          maxDrawdownPercent: settingsData.max_drawdown_percent ?? DEFAULT_MANAGEMENT_SETTINGS.maxDrawdownPercent,
          alertThreshold50: settingsData.alert_threshold_50 ?? DEFAULT_MANAGEMENT_SETTINGS.alertThreshold50,
          alertThreshold80: settingsData.alert_threshold_80 ?? DEFAULT_MANAGEMENT_SETTINGS.alertThreshold80,
          alertThreshold100: settingsData.alert_threshold_100 ?? DEFAULT_MANAGEMENT_SETTINGS.alertThreshold100,
          notificationsEnabled: settingsData.notifications_enabled ?? DEFAULT_MANAGEMENT_SETTINGS.notificationsEnabled,
          notifyOnGreen: settingsData.notify_on_green ?? DEFAULT_MANAGEMENT_SETTINGS.notifyOnGreen,
          notifyOnLoss: settingsData.notify_on_loss ?? DEFAULT_MANAGEMENT_SETTINGS.notifyOnLoss,
          notifyOnBetPlaced: settingsData.notify_on_bet_placed ?? DEFAULT_MANAGEMENT_SETTINGS.notifyOnBetPlaced,
          notifyOnDailyGoal: settingsData.notify_on_daily_goal ?? DEFAULT_MANAGEMENT_SETTINGS.notifyOnDailyGoal,
          notifyOnLossLimit: settingsData.notify_on_loss_limit ?? DEFAULT_MANAGEMENT_SETTINGS.notifyOnLossLimit,
          dailyGoal: settingsData.daily_goal ?? DEFAULT_MANAGEMENT_SETTINGS.dailyGoal,
          perAccountLimits: settingsData.per_account_limits ?? DEFAULT_MANAGEMENT_SETTINGS.perAccountLimits,
        };
        setSettings(loaded);
        saveLocalSettings(loaded);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar dados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    const onFocus = () => void loadData();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadData]);

  const openBets = bets.filter(b => b.status === 'pending');
  const resolvedBets = bets.filter(b => b.status !== 'pending');
  const profit = calculateProfitForBets(resolvedBets);
  const totalStaked = calculateTotalStaked(resolvedBets);
  const roi = calculateROI(resolvedBets);

  const exposure = calculateExposure(openBets);
  const bankrollFromBalance = currentBalance + exposure;
  const bankroll = settings.initialBankroll > 0
    ? settings.initialBankroll + profit
    : bankrollFromBalance;
  const exposurePct = calculateExposurePercent(exposure, bankroll || currentBalance);

  const initialForTimeline = settings.initialBankroll > 0 ? settings.initialBankroll : currentBalance;
  const timeline = buildBankrollTimeline(resolvedBets, initialForTimeline);
  const bankrollValues = timeline.map(t => t.value);
  const drawdown = calculateDrawdown(bankrollValues);

  const periodBets = filterBetsByPeriod(resolvedBets, period);
  const stakeStats = calculateStakeStats(periodBets);
  stakeStats.avgPercent = bankroll > 0 ? (stakeStats.average / bankroll) * 100 : 0;

  const periodPerformance = calculatePeriodPerformance(resolvedBets, period);

  const riskStatus = calculateRiskStatus(bets, openBets, bankroll || currentBalance, settings);

  const saveSettings = useCallback(async (patch: Partial<ManagementSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveLocalSettings(next);
    const s = next;
    await supabase.rpc('upsert_management_settings', {
      p_initial_bankroll: s.initialBankroll,
      p_default_stake: s.defaultStake,
      p_stake_method: s.stakeMethod,
      p_default_stake_percent: s.defaultStakePercent,
      p_daily_loss_limit: s.dailyLossLimit,
      p_weekly_loss_limit: s.weeklyLossLimit,
      p_max_stake: s.maxStake,
      p_max_exposure_percent: s.maxExposurePercent,
      p_max_drawdown_percent: s.maxDrawdownPercent,
      p_alert_threshold_50: s.alertThreshold50,
      p_alert_threshold_80: s.alertThreshold80,
      p_alert_threshold_100: s.alertThreshold100,
      p_notifications_enabled: s.notificationsEnabled,
      p_notify_on_green: s.notifyOnGreen,
      p_notify_on_loss: s.notifyOnLoss,
      p_notify_on_bet_placed: s.notifyOnBetPlaced,
      p_notify_on_daily_goal: s.notifyOnDailyGoal,
      p_notify_on_loss_limit: s.notifyOnLossLimit,
      p_daily_goal: s.dailyGoal,
      p_per_account_limits: s.perAccountLimits,
    });
    // RPC error is non-blocking — localStorage is the primary persistence
  }, [settings]);

  const initialBalance = currentBalance;

  return {
    bets,
    openBets,
    currentBalance,
    initialBalance,
    period,
    setPeriod,
    profit,
    totalStaked,
    roi,
    bankroll,
    exposure,
    exposurePct,
    drawdown,
    stakeStats,
    periodPerformance,
    riskStatus,
    bankrollTimeline: timeline,
    settings,
    saveSettings,
    loading,
    error,
  };
}
