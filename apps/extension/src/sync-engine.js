import { validateMutation } from '@zen365/domain';
import { getSupabase, refreshSessionIfNeeded } from './auth.js';
import { ACCOUNT_BALANCE_OUTBOX_KEY, OUTBOX_KEY, STORAGE_KEY, getBets, getBalanceOutbox, getOutbox, getSyncState, saveBets, saveSyncState } from './bet-cache.js';

// Single-flight + debounce do sync. O MutationObserver no content.js
// dispara em cada tick de odd ao vivo (dezenas por minuto), e cada
// enqueueUpsert/enqueueUpsertAccountBalance chamava syncNow direto — o
// dashboard ficava flickando entre "Sincronizando… ↔ Sincronizado" várias
// vezes por segundo e o Supabase levava chuva de RPCs desnecessária.
// Regras:
//   • Nunca duas execuções ao mesmo tempo (syncRunning garante).
//   • Se algo enfileirar durante uma execução, marca pendingRun pra rodar
//     outra vez quando a atual terminar (sem perder o trabalho).
//   • Após terminar, espera SYNC_COALESCE_MS antes de aceitar nova execução
//     — uma salva de aposta e um UPDATE_ACCOUNT_BALANCE que cheguem com
//     50ms de diferença colapsam num único sync.
let syncRunning = false;
let pendingRun = false;
let lastFinishedAt = 0;
const SYNC_COALESCE_MS = 1500;

export async function syncNow() {
  if (syncRunning) {
    pendingRun = true;
    return { coalesced: true };
  }
  const sinceLast = Date.now() - lastFinishedAt;
  if (sinceLast < SYNC_COALESCE_MS) {
    pendingRun = true;
    setTimeout(() => { void syncNow(); }, SYNC_COALESCE_MS - sinceLast);
    return { coalesced: true };
  }
  syncRunning = true;
  try {
    return await runSync();
  } finally {
    syncRunning = false;
    lastFinishedAt = Date.now();
    if (pendingRun) {
      pendingRun = false;
      void syncNow();
    }
  }
}

async function runSync() {
  const outbox = await getOutbox();
  const previousState = await getSyncState();
  await saveSyncState({ ...previousState, status: 'syncing', pendingCount: outbox.length, lastError: null });

  try {
    const session = await refreshSessionIfNeeded();
    if (!session) {
      await saveSyncState({ ...previousState, status: 'reauthentication_required', pendingCount: outbox.length, lastError: 'Entre novamente para sincronizar.' });
      return { synced: false, reason: 'not_authenticated' };
    }

    const invalid = outbox.map(validateMutation).find(Boolean);
    if (invalid) throw new Error(invalid);

    if (outbox.length) {
      const { data, error } = await getSupabase().rpc('apply_bet_mutations', { operations: outbox.slice(0, 100).map(toWireMutation) });
      if (error) throw error;
      const acknowledged = new Set(data.filter((item) => item.status === 'applied' || item.status === 'not_found').map((item) => item.mutationId));
      const conflicts = data.filter((item) => item.status === 'conflict');
      const remaining = outbox.filter((item) => !acknowledged.has(item.mutationId));
      await chrome.storage.local.set({ [OUTBOX_KEY]: remaining });
      if (conflicts.length) {
        const local = await getBets();
        const replacements = new Map(conflicts.filter((item) => item.bet).map((item) => [item.bet.id, fromRemote(item.bet)]));
        await saveBets(local.map((bet) => replacements.get(bet.id) || bet));
      }
    }

    // Saldos por conta bet365: upsert simples via RPC própria (não passa pelo
    // sistema de versionamento de apostas). Cada conta tem no máximo uma linha
    // pendente (a mais recente) — enfileirada em enqueueUpsertAccountBalance.
    const balanceOutbox = await getBalanceOutbox();
    if (balanceOutbox.length) {
      for (const item of balanceOutbox.slice(0, 100)) {
        const { error } = await getSupabase().rpc('upsert_account_balance', { p_account: item.account, p_balance: item.balance });
        if (error) throw error;
      }
      await chrome.storage.local.set({ [ACCOUNT_BALANCE_OUTBOX_KEY]: [] });
    }

    const bets = await pullRemoteBets();
    const remaining = await getOutbox();

    // Cache notification settings in chrome.storage.local
    try {
      const { data: sd } = await getSupabase()
        .from('user_management_settings')
        .select('notifications_enabled,notify_on_green,notify_on_loss,notify_on_bet_placed,notify_on_daily_goal,notify_on_loss_limit,daily_goal,per_account_limits,daily_loss_limit')
        .single();
      if (sd) {
        const notifSettings = {
          notificationsEnabled: sd.notifications_enabled ?? false,
          notifyOnGreen: sd.notify_on_green ?? true,
          notifyOnLoss: sd.notify_on_loss ?? true,
          notifyOnBetPlaced: sd.notify_on_bet_placed ?? true,
          notifyOnDailyGoal: sd.notify_on_daily_goal ?? true,
          notifyOnLossLimit: sd.notify_on_loss_limit ?? true,
          dailyGoal: sd.daily_goal ?? null,
          perAccountLimits: sd.per_account_limits ?? true,
          dailyLossLimit: sd.daily_loss_limit ?? 200,
        };
        console.log('[Zen365 Sync] caching notification settings:', JSON.stringify(notifSettings));
        await chrome.storage.local.set({ 'zen365-notification-settings': notifSettings });
      }
    } catch (_) { /* settings fetch non-blocking */ }

    await saveSyncState({ status: remaining.length ? 'pending' : 'synced', pendingCount: remaining.length, lastSyncedAt: new Date().toISOString(), lastError: null });
    return { synced: true, bets };
  } catch (error) {
    const message = error?.message || (error instanceof Error ? error.message : 'Não foi possível sincronizar agora.');
    const current = await getOutbox();
    await saveSyncState({ ...previousState, status: 'error', pendingCount: current.length, lastError: message });
    return { synced: false, reason: 'error', error: message };
  }
}

function fromRemote(row) {
  return {
    id: row.id,
    sourceKey: row.source_key,
    source: row.source,
    sourceInstallationId: row.source_installation_id,
    timestamp: row.captured_at,
    event: row.event,
    selection: row.selection,
    market: row.market,
    team1: row.team1,
    team2: row.team2,
    account: row.account,
    odds: row.odds === null ? null : Number(row.odds),
    stake: Number(row.stake),
    potentialReturn: row.potential_return === null ? null : Number(row.potential_return),
    actualReturn: row.actual_return === null ? null : Number(row.actual_return),
    status: row.status,
    statusSource: row.status_source,
    profit: row.profit === null ? null : Number(row.profit),
    version: Number(row.version),
    overUnder: row.over_under ?? null,
    thresholdValue: row.threshold_value === null ? null : Number(row.threshold_value),
    playerFromTeams: row.player_from_teams ?? null,
    isMultiple: Boolean(row.is_multiple),
    multiSelections: Array.isArray(row.multi_selections) ? row.multi_selections : null,
    multiMarkets: Array.isArray(row.multi_markets) ? row.multi_markets : null,
  };
}

function toWireMutation(mutation) {
  const bet = mutation.bet;
  return {
    mutationId: mutation.mutationId,
    type: mutation.type,
    betId: mutation.betId,
    expectedVersion: mutation.expectedVersion,
    bet: bet && {
      ...bet,
      actualReturn: bet.actualReturn,
      potentialReturn: bet.potentialReturn,
      statusSource: bet.statusSource,
      sourceInstallationId: bet.sourceInstallationId,
    },
  };
}

export async function pullRemoteBets() {
  const session = await refreshSessionIfNeeded();
  if (!session) return [];
  const { data, error } = await getSupabase().from('bets').select('*').order('captured_at', { ascending: false });
  if (error) throw error;
  const rows = data.map(fromRemote);
  await saveBets(rows);
  return rows;
}
