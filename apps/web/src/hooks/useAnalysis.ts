import { useMemo } from 'react';
import type {
  NormalizedBet, EventStats, PlayerStats, PlayerMarketStats,
  MatchMarketStats, LeagueStats, AnalysisFilters, SummaryStats,
} from '@zen365/domain';
import { calculateProfit } from '@zen365/domain';

function calcProfit(bet: NormalizedBet): number {
  return bet.profit ?? calculateProfit({
    status: bet.status,
    stake: bet.stake,
    actualReturn: bet.actualReturn,
    potentialReturn: bet.potentialReturn,
  }) ?? 0;
}

function calcSummary(bets: NormalizedBet[]): SummaryStats {
  let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0, pendingCount = 0;
  for (const b of bets) {
    const p = calcProfit(b);
    profit += p;
    totalStaked += b.stake || 0;
    if (b.status === 'won') wonCount++;
    else if (b.status === 'lost') lostCount++;
    else if (b.status === 'pending') pendingCount++;
  }
  const total = wonCount + lostCount;
  return {
    profit,
    totalBets: bets.length,
    totalStaked,
    roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
    winRate: total > 0 ? (wonCount / total) * 100 : 0,
    wonCount,
    lostCount,
    pendingCount,
  };
}

// ── Dimensão 1: Evento (confronto/match) ───────────────────────────────
function computeEvents(bets: NormalizedBet[]): EventStats[] {
  const map = new Map<string, { bets: NormalizedBet[]; league: string; sport: NormalizedBet['sport'] }>();

  for (const b of bets) {
    const key = b.normalizedEvent || 'Evento desconhecido';
    const entry = map.get(key);
    if (entry) {
      entry.bets.push(b);
    } else {
      map.set(key, { bets: [b], league: b.league, sport: b.sport });
    }
  }

  return Array.from(map.entries()).map(([event, data]) => {
    let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0, pendingCount = 0;
    let maxProfit = 0, maxLoss = 0, oddsSum = 0, oddsCount = 0;

    for (const b of data.bets) {
      const p = calcProfit(b);
      profit += p;
      totalStaked += b.stake || 0;
      if (b.status === 'won') wonCount++;
      else if (b.status === 'lost') lostCount++;
      else if (b.status === 'pending') pendingCount++;
      if (p > maxProfit) maxProfit = p;
      if (p < maxLoss) maxLoss = p;
      if (b.odds && b.odds > 0) { oddsSum += b.odds; oddsCount++; }
    }

    const total = wonCount + lostCount;
    return {
      event,
      league: data.league,
      sport: data.sport,
      totalBets: data.bets.length,
      totalStaked,
      profit,
      roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
      winRate: total > 0 ? (wonCount / total) * 100 : 0,
      wonCount,
      lostCount,
      pendingCount,
      avgOdds: oddsCount > 0 ? oddsSum / oddsCount : 0,
      maxProfit,
      maxLoss,
    };
  });
}

// ── Dimensão 2: Jogador (apenas mercados de jogador) ───────────────────
function computePlayers(bets: NormalizedBet[]): PlayerStats[] {
  const playerBets = bets.filter(b => b.marketType === 'player' && b.player);
  const map = new Map<string, { bets: NormalizedBet[] }>();

  for (const b of playerBets) {
    const key = b.player!;
    const entry = map.get(key);
    if (entry) {
      entry.bets.push(b);
    } else {
      map.set(key, { bets: [b] });
    }
  }

  return Array.from(map.entries()).map(([player, data]) => {
    let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0;
    const events = new Set<string>();

    for (const b of data.bets) {
      profit += calcProfit(b);
      totalStaked += b.stake || 0;
      if (b.status === 'won') wonCount++;
      else if (b.status === 'lost') lostCount++;
      events.add(b.normalizedEvent);
    }

    const total = wonCount + lostCount;
    return {
      player,
      totalBets: data.bets.length,
      totalStaked,
      profit,
      roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
      winRate: total > 0 ? (wonCount / total) * 100 : 0,
      wonCount,
      lostCount,
      eventCount: events.size,
    };
  });
}

// ── Dimensão 3: Jogador + Mercado ──────────────────────────────────────
function computePlayerMarkets(bets: NormalizedBet[]): PlayerMarketStats[] {
  const playerBets = bets.filter(b => b.marketType === 'player' && b.player);
  const map = new Map<string, { bets: NormalizedBet[] }>();

  for (const b of playerBets) {
    const key = `${b.player}|||${b.marketCategory}`;
    const entry = map.get(key);
    if (entry) {
      entry.bets.push(b);
    } else {
      map.set(key, { bets: [b] });
    }
  }

  return Array.from(map.entries()).map(([key, data]) => {
    const [player, market] = key.split('|||');
    let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0;
    const events = new Set<string>();

    for (const b of data.bets) {
      profit += calcProfit(b);
      totalStaked += b.stake || 0;
      if (b.status === 'won') wonCount++;
      else if (b.status === 'lost') lostCount++;
      events.add(b.normalizedEvent);
    }

    const total = wonCount + lostCount;
    return {
      player,
      market,
      totalBets: data.bets.length,
      totalStaked,
      profit,
      roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
      winRate: total > 0 ? (wonCount / total) * 100 : 0,
      wonCount,
      lostCount,
      eventCount: events.size,
    };
  });
}

// ── Dimensão 4: Mercado da Partida (sem jogador) ───────────────────────
function computeMatchMarkets(bets: NormalizedBet[]): MatchMarketStats[] {
  const matchBets = bets.filter(b => b.marketType === 'match');
  const map = new Map<string, { bets: NormalizedBet[] }>();

  for (const b of matchBets) {
    const key = b.marketCategory || 'Mercado desconhecido';
    const entry = map.get(key);
    if (entry) {
      entry.bets.push(b);
    } else {
      map.set(key, { bets: [b] });
    }
  }

  return Array.from(map.entries()).map(([market, data]) => {
    let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0;
    const events = new Set<string>();

    for (const b of data.bets) {
      profit += calcProfit(b);
      totalStaked += b.stake || 0;
      if (b.status === 'won') wonCount++;
      else if (b.status === 'lost') lostCount++;
      events.add(b.normalizedEvent);
    }

    const total = wonCount + lostCount;
    return {
      market,
      totalBets: data.bets.length,
      totalStaked,
      profit,
      roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
      winRate: total > 0 ? (wonCount / total) * 100 : 0,
      wonCount,
      lostCount,
      eventCount: events.size,
    };
  });
}

// ── Dimensão 5: Liga ───────────────────────────────────────────────────
function computeLeagues(bets: NormalizedBet[]): LeagueStats[] {
  const map = new Map<string, { bets: NormalizedBet[]; sport: NormalizedBet['sport'] }>();

  for (const b of bets) {
    const key = b.league || 'Liga desconhecida';
    const entry = map.get(key);
    if (entry) {
      entry.bets.push(b);
    } else {
      map.set(key, { bets: [b], sport: b.sport });
    }
  }

  return Array.from(map.entries()).map(([league, data]) => {
    let profit = 0, totalStaked = 0, wonCount = 0, lostCount = 0;
    const events = new Set<string>();

    for (const b of data.bets) {
      profit += calcProfit(b);
      totalStaked += b.stake || 0;
      if (b.status === 'won') wonCount++;
      else if (b.status === 'lost') lostCount++;
      events.add(b.normalizedEvent);
    }

    const total = wonCount + lostCount;
    return {
      league,
      sport: data.sport,
      totalBets: data.bets.length,
      totalStaked,
      profit,
      roi: totalStaked > 0 ? (profit / totalStaked) * 100 : 0,
      winRate: total > 0 ? (wonCount / total) * 100 : 0,
      wonCount,
      lostCount,
      eventCount: events.size,
    };
  });
}

function filterBetsByPeriod(bets: NormalizedBet[], filters: AnalysisFilters): NormalizedBet[] {
  if (filters.period === 'all') return bets;

  const now = Date.now();
  let from = 0;

  if (filters.period === 'today') {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    from = d.getTime();
  } else if (filters.period === '7days') from = now - 7 * 86400000;
  else if (filters.period === 'month') from = now - 30 * 86400000;
  else if (filters.period === 'year') from = now - 365 * 86400000;
  else if (filters.period === 'custom') {
    if (filters.dateFrom) from = new Date(filters.dateFrom).getTime();
  }

  let to = now;
  if (filters.period === 'custom' && filters.dateTo) {
    to = new Date(filters.dateTo).getTime() + 86400000;
  }

  return bets.filter(b => {
    const t = new Date(b.timestamp).getTime();
    return t >= from && t < to;
  });
}

export interface AnalysisResult {
  summary: SummaryStats;
  events: EventStats[];
  players: PlayerStats[];
  playerMarkets: PlayerMarketStats[];
  matchMarkets: MatchMarketStats[];
  leagues: LeagueStats[];
  leagueOptions: string[];
  marketOptions: string[];
}

export function useAnalysis(bets: NormalizedBet[], filters: AnalysisFilters): AnalysisResult {
  return useMemo(() => {
    let filtered = filterBetsByPeriod(bets, filters);

    if (filters.sport !== 'all') {
      filtered = filtered.filter(b => b.sport === filters.sport);
    }

    if (filters.league) {
      filtered = filtered.filter(b => b.league === filters.league);
    }

    if (filters.market) {
      filtered = filtered.filter(b => b.marketCategory === filters.market);
    }

    const events = computeEvents(filtered);
    const players = computePlayers(filtered);
    const playerMarkets = computePlayerMarkets(filtered);
    const matchMarkets = computeMatchMarkets(filtered);
    const leagues = computeLeagues(filtered);

    const leagueOptions = [...new Set(bets.map(b => b.league).filter(Boolean))].sort();
    const marketOptions = [...new Set(bets.map(b => b.marketCategory).filter(Boolean))].sort();

    return {
      summary: calcSummary(filtered),
      events,
      players,
      playerMarkets,
      matchMarkets,
      leagues,
      leagueOptions,
      marketOptions,
    };
  }, [bets, filters]);
}
