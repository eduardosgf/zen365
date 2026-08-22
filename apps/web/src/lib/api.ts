import { createMutation, normalizeBet, type Bet, type Mutation } from '@zen365/domain';
import { supabase } from '../supabase';

interface RemoteBetRow {
  id: string;
  source?: string;
  source_installation_id?: string | null;
  source_key: string;
  captured_at: string;
  event: string | null;
  selection: string | null;
  market: string | null;
  team1: string | null;
  team2: string | null;
  account?: string | null;
  odds: number | null;
  stake: number;
  potential_return: number | null;
  actual_return: number | null;
  status: Bet['status'];
  status_source: 'scraped' | 'manual';
  profit: number | null;
  version: number;
  over_under: 'over' | 'under' | null;
  threshold_value: number | null;
  player_from_teams: string | null;
  is_multiple: boolean | null;
  multi_selections: string[] | null;
  multi_markets: string[] | null;
}

function fromRemote(row: RemoteBetRow): Bet {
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
    fingerprint: row.source_key,
    overUnder: row.over_under ?? null,
    thresholdValue: row.threshold_value === null ? null : Number(row.threshold_value),
    playerFromTeams: row.player_from_teams ?? null,
    isMultiple: Boolean(row.is_multiple),
    multiSelections: Array.isArray(row.multi_selections) ? row.multi_selections : null,
    multiMarkets: Array.isArray(row.multi_markets) ? row.multi_markets : null,
  };
}

export async function fetchBets(): Promise<Bet[]> {
  const { data, error } = await supabase.from('bets').select('*').order('captured_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data as RemoteBetRow[]).map(fromRemote);
}

export type MutationResult =
  | { mutationId: string; status: 'applied' | 'not_found'; bet?: Bet }
  | { mutationId: string; status: 'conflict'; bet?: Bet };

// Mirrors the wire shape sent to apply_bet_mutations.
function toWire(mutation: Mutation): Record<string, unknown> {
  const bet = mutation.bet;
  return {
    mutationId: mutation.mutationId,
    type: mutation.type,
    betId: mutation.betId,
    expectedVersion: mutation.expectedVersion,
    bet: bet && {
      ...bet,
      statusSource: bet.statusSource,
      sourceInstallationId: bet.sourceInstallationId ?? null,
    },
  };
}

export async function applyMutations(mutations: Mutation[]): Promise<MutationResult[]> {
  const { data, error } = await supabase.rpc('apply_bet_mutations', {
    operations: mutations.map(toWire),
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as MutationResult[];
}

// Build an upsert mutation for a manual status edit (singular bet).
export function buildStatusMutation(bet: Bet, status: Bet['status'], actualReturn: number | null): Mutation {
  const next = normalizeBet({
    ...bet,
    status,
    statusSource: 'manual',
    actualReturn: actualReturn === null ? (status === 'won' || status === 'cashout' ? bet.potentialReturn : status === 'lost' ? 0 : status === 'void' ? bet.stake : null) : actualReturn,
  });
  return createMutation('upsert', { ...next, version: bet.version });
}

export function buildDeleteMutation(bet: Bet): Mutation {
  return createMutation('archive', bet);
}

export async function applyThenRefresh(work: (bets: Bet[]) => Mutation[], bets: Bet[]): Promise<{ bets: Bet[]; applied: number; conflicts: number }> {
  const mutations = work(bets);
  if (!mutations.length) return { bets, applied: 0, conflicts: 0 };
  const results = await applyMutations(mutations);
  const okCount = results.filter((r) => r.status === 'applied').length;
  const conflictCount = results.filter((r) => r.status === 'conflict').length;
  return { bets: await fetchBets(), applied: okCount, conflicts: conflictCount };
}

export interface AccountBalance {
  account: string;
  balance: number;
  captured_at: string;
}

export async function fetchAccountBalances(): Promise<AccountBalance[]> {
  try {
    const { data, error } = await supabase.from('accounts').select('account, balance, captured_at').order('balance', { ascending: false });
    if (error) {
      // accounts table may not exist yet — swallow cleanly
      if (error.message?.includes('relation "accounts" does not exist') || error.code === '42P01') return [];
      throw error;
    }
    return (data ?? []) as AccountBalance[];
  } catch {
    return [];
  }
}