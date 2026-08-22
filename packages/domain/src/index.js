export const BET_STATUSES = ['pending', 'won', 'lost', 'void', 'cashout'];
export const TERMINAL_BET_STATUSES = BET_STATUSES.filter((status) => status !== 'pending');

export function isBetStatus(value) {
  return BET_STATUSES.includes(value);
}

export function toMoney(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : null;
}

export function calculateProfit({ status, stake, actualReturn, potentialReturn }) {
  const normalizedStake = toMoney(stake);
  if (normalizedStake === null || status === 'pending') return null;

  if (status === 'lost') return -normalizedStake;
  if (status === 'void') return 0;

  const finalReturn = toMoney(actualReturn ?? potentialReturn);
  return finalReturn === null ? null : toMoney(finalReturn - normalizedStake);
}

export function normalizeBet(input) {
  const status = isBetStatus(input.status) ? input.status : 'pending';
  const stake = toMoney(input.stake);
  const potentialReturn = toMoney(input.potentialReturn);
  const actualReturn = status === 'pending' ? null : toMoney(input.actualReturn);

  if (stake === null || stake <= 0) throw new Error('O valor apostado precisa ser maior que zero.');

  return {
    id: input.id || crypto.randomUUID(),
    fingerprint: String(input.fingerprint || '').trim(),
    sourceKey: String(input.sourceKey || input.fingerprint || input.id || '').trim(),
    timestamp: input.timestamp || new Date().toISOString(),
    event: input.event || input.selection || null,
    selection: input.selection || null,
    market: input.market || null,
    team1: input.team1 || null,
    team2: input.team2 || null,
    account: input.account || null,
    odds: toMoney(input.odds),
    stake,
    potentialReturn,
    actualReturn,
    status,
    statusSource: input.statusSource || 'scraped',
    profit: calculateProfit({ status, stake, actualReturn, potentialReturn }),
    version: Number.isInteger(input.version) ? input.version : 0,
    overUnder: input.overUnder || null,
    thresholdValue: input.thresholdValue != null ? Number(input.thresholdValue) : null,
    playerFromTeams: input.playerFromTeams || null,
    isMultiple: input.isMultiple || false,
    multiSelections: Array.isArray(input.multiSelections) ? input.multiSelections : null,
    multiMarkets: Array.isArray(input.multiMarkets) ? input.multiMarkets : null,
  };
}

export function createMutation(type, bet, extra = {}) {
  return {
    mutationId: crypto.randomUUID(),
    type,
    betId: bet.id,
    expectedVersion: bet.version ?? 0,
    submittedAt: new Date().toISOString(),
    bet,
    ...extra,
  };
}

export function validateMutation(mutation) {
  if (!mutation || typeof mutation !== 'object') return 'Mutação inválida.';
  if (!['upsert', 'archive'].includes(mutation.type)) return 'Tipo de mutação inválido.';
  if (!mutation.mutationId || !mutation.betId) return 'A mutação precisa de identificadores.';
  if (!Number.isInteger(mutation.expectedVersion) || mutation.expectedVersion < 0) {
    return 'A versão esperada é inválida.';
  }
  if (mutation.type === 'upsert') {
    try {
      normalizeBet(mutation.bet);
    } catch (error) {
      return error.message;
    }
  }
  return null;
}

// ── Analysis Normalization ──────────────────────────────────────────────

const ESCOCCER_KEYWORDS = ['esoccer', 'e-soccer', 'e soccer', 'fifa', 'gt league', 'virtual', '2x2', 'h2h'];

const LEAGUE_ALIASES = {
  'gt league fifa': 'GT League — FIFA',
  'gt league - fifa': 'GT League — FIFA',
  'fifa gt league': 'GT League — FIFA',
  'esoccer gt league': 'GT League — FIFA',
  'e-soccer gt league': 'GT League — FIFA',
  'fifa - gt league': 'GT League — FIFA',
  'fifa gt': 'GT League — FIFA',
  'gt fifa': 'GT League — FIFA',
  'gt league': 'GT League — FIFA',
  'brasileirão': 'Brasileirão',
  'brasileirao': 'Brasileirão',
  'brasileirao serie a': 'Brasileirão',
  'brasil serie a': 'Brasileirão',
  'premier league': 'Premier League',
  'epl': 'Premier League',
  'champions league': 'Champions League',
  'liga dos campeões': 'Champions League',
  'champions': 'Champions League',
  'la liga': 'La Liga',
  'liga ea sports': 'La Liga',
  'serie a': 'Serie A',
  'calcio': 'Serie A',
  'bundesliga': 'Bundesliga',
  'ligue 1': 'Ligue 1',
  'eredivisie': 'Eredivisie',
  'primeira liga': 'Primeira Liga',
  'liga portugal': 'Primeira Liga',
  'superliga': 'Superliga',
  'league one': 'League One',
  'league two': 'League Two',
  'championship': 'Championship',
  'world cup': 'World Cup',
  'copa do mundo': 'World Cup',
  'euro': 'Euro',
  'eurocopa': 'Euro',
  'libertadores': 'Libertadores',
  'copa libertadores': 'Libertadores',
  'sul-americana': 'Sul-Americana',
  'copa sul-americana': 'Sul-Americana',
  'MLS': 'MLS',
  'major league soccer': 'MLS',
  'liga mx': 'Liga MX',
  'eredivisie': 'Eredivisie',
  'a league': 'A-League',
};

const MARKET_ALIASES = {
  'vitória': 'Vitória',
  'vitoria': 'Vitória',
  'win': 'Vitória',
  'victory': 'Vitória',
  'resultado final': 'Vitória',
  '1': 'Vitória',
  '2': 'Vitória',
  'over 2.5': 'Over 2.5',
  'over 2,5': 'Over 2.5',
  'mais de 2.5': 'Over 2.5',
  'mais de 2,5': 'Over 2.5',
  'over 1.5': 'Over 1.5',
  'over 1,5': 'Over 1.5',
  'mais de 1.5': 'Over 1.5',
  'mais de 1,5': 'Over 1.5',
  'over 3.5': 'Over 3.5',
  'over 3,5': 'Over 3.5',
  'mais de 3.5': 'Over 3.5',
  'mais de 3,5': 'Over 3.5',
  'under 2.5': 'Under 2.5',
  'under 2,5': 'Under 2.5',
  'menos de 2.5': 'Under 2.5',
  'menos de 2,5': 'Under 2.5',
  'under 1.5': 'Under 1.5',
  'under 1,5': 'Under 1.5',
  'menos de 1.5': 'Under 1.5',
  'menos de 1,5': 'Under 1.5',
  'under 3.5': 'Under 3.5',
  'under 3,5': 'Under 3.5',
  'menos de 3.5': 'Under 3.5',
  'menos de 3,5': 'Under 3.5',
  'gg': 'GG',
  'btts': 'GG',
  'ambas marcam': 'GG',
  'ambas marcam sim': 'GG',
  'ngg': 'NGG',
  'não ambas marcam': 'NGG',
  'btts não': 'NGG',
  'dupla chance': 'Dupla Chance',
  'dc': 'Dupla Chance',
  'double chance': 'Dupla Chance',
  'handicap': 'Handicap',
  'handicap europeu': 'Handicap',
  'empate': 'Empate',
  'draw': 'Empate',
  'x': 'Empate',
  'total de gols': 'Total de Gols',
  'total goals': 'Total de Gols',
  'gols': 'Total de Gols',
  'goals': 'Total de Gols',
  'jogador gol': 'Jogador Gol',
  'player goal': 'Jogador Gol',
  'anytime scorer': 'Jogador Gol',
  'first scorer': 'Jogador Gol',
  'correct score': 'Placar Exato',
  'placar exato': 'Placar Exato',
  'intervalo/final': 'Intervalo/Final',
  'ht/ft': 'Intervalo/Final',
  'handicap asiático': 'Handicap Asiático',
  'asian handicap': 'Handicap Asiático',
  'corners': 'Escanteios',
  'escanteios': 'Escanteios',
  'cards': 'Cartões',
  'cartões': 'Cartões',
};

// ── detectMarketType ───────────────────────────────────────────────────
// Classifica se a aposta é de JOGADOR ou de PARTIDA.
// Baseado no TEXTO do mercado (bet.market), não no playerFromTeams.
//
// Taxonomia do usuário:
//   "Partida - Gols"        → PARTIDA
//   "Time da Casa - Gols"   → JOGADOR
//   "Time Visitante - Gols" → JOGADOR
//   "Vitória"               → JOGADOR (com jogador) / PARTIDA (sem)
//   "Empate"                → PARTIDA

export function detectMarketType(bet) {
  const marketText = normalizeText(bet.market || '');
  const selectionText = normalizeText(bet.selection || '');

  // ── 0. MÚLTIPLA — aposta combinada é sempre match ──────────────────
  if (marketText.includes('multipla') || marketText.includes('múltipla')) return 'match';

  // ── 1. JOGADOR — textos específicos de jogador ──────────────────────
  if (/time da casa|time visitante/i.test(marketText)) return 'player';

  if (/vitoria|vitória|win|victory|resultado final/i.test(marketText)) {
    if (/empate|draw/i.test(marketText) || /empate|draw/i.test(selectionText)) return 'match';
    const hasPlayerInParens = (text) => /\([^)]+\)/.test(text || '');
    if (bet.playerFromTeams || hasPlayerInParens(bet.team1) || hasPlayerInParens(bet.team2)) return 'player';
    return 'match';
  }

  // ── 2. PARTIDA — mercado que depende do resultado do confronto ─────
  if (marketText.includes('partida')) return 'match';

  if (/over|under|mais de|menos de/i.test(marketText)) return 'match';

  const ALWAYS_MATCH = [
    'empate', 'draw', 'dupla chance', 'double chance',
    'intervalo/final', 'ht/ft', 'placar exato', 'correct score',
    'handicap', 'handicap asiático', 'asian handicap',
    'corners', 'escanteios', 'cards', 'cartões',
  ];
  for (const m of ALWAYS_MATCH) {
    if (marketText.includes(m)) return 'match';
  }

  // ── 3. Outros — usar contexto de jogador como tiebreaker ───────────
  const hasPlayerInParens = (text) => /\([^)]+\)/.test(text || '');
  if (bet.playerFromTeams || hasPlayerInParens(bet.team1) || hasPlayerInParens(bet.team2)) return 'player';

  if (bet.overUnder) return 'player';

  return 'match';
}

function stripAccents(str) {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeText(str) {
  if (!str) return '';
  return stripAccents(str.toLowerCase())
    .replace(/[—–−]/g, '-')
    .replace(/[^a-z0-9\s\-.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectSport(bet) {
  const fields = [bet.event, bet.selection, bet.market, bet.market].filter(Boolean).map(normalizeText).join(' ');
  for (const kw of ESCOCCER_KEYWORDS) {
    if (fields.includes(kw)) return 'esoccer';
  }

  // e-Soccer: nomes de jogadores entre parênteses (ex: "Aston Villa (DANTE)")
  const hasPlayerInParens = (text) => /\([^)]+\)/.test(text || '');
  if (hasPlayerInParens(bet.team1) || hasPlayerInParens(bet.team2) || hasPlayerInParens(bet.event) || hasPlayerInParens(bet.selection)) {
    return 'esoccer';
  }

  const footballKw = ['futebol', 'football', 'soccer', 'serie a', 'brasileir', 'premier', 'la liga', 'bundesliga', 'ligue 1', 'eredivisie', 'champions', 'libertadores', 'copa'];
  for (const kw of footballKw) {
    if (fields.includes(kw)) return 'futebol';
  }
  if (bet.team1 || bet.team2) return 'futebol';
  return 'outro';
}

export function detectLeague(bet) {
  const fields = [bet.event, bet.selection, bet.market].filter(Boolean).map(normalizeText);
  const joined = fields.join(' ');

  for (const [alias, canonical] of Object.entries(LEAGUE_ALIASES)) {
    if (joined.includes(alias)) return canonical;
  }

  const eventText = normalizeText(bet.event || '');
  for (const [alias, canonical] of Object.entries(LEAGUE_ALIASES)) {
    if (eventText.startsWith(alias)) return canonical;
  }

  // e-Soccer sem liga explícita: se tem jogador entre parênteses, assume e-Soccer
  const hasPlayerInParens = (text) => /\([^)]+\)/.test(text || '');
  if (hasPlayerInParens(bet.team1) || hasPlayerInParens(bet.team2) || hasPlayerInParens(bet.event)) {
    return 'e-Soccer';
  }

  return 'Liga não identificada';
}

export function detectMarketCategory(bet) {
  // Fonte primária: dados estruturados do React fiber do bet365
  if (bet.overUnder && bet.thresholdValue != null) {
    const label = bet.overUnder === 'over' ? 'Over' : 'Under';
    return `${label} ${bet.thresholdValue}`;
  }

  const marketText = normalizeText(bet.market || '');
  const selectionText = normalizeText(bet.selection || '');

  // selection tem prioridade — é mais específica (ex: "Empate" vs "Resultado Final")
  if (MARKET_ALIASES[selectionText]) return MARKET_ALIASES[selectionText];
  if (MARKET_ALIASES[marketText]) return MARKET_ALIASES[marketText];

  const overMatch = marketText.match(/over\s+([\d,]+)/);
  if (overMatch) return `Over ${overMatch[1].replace(',', '.')}`;
  const underMatch = marketText.match(/under\s+([\d,]+)/);
  if (underMatch) return `Under ${underMatch[1].replace(',', '.')}`;
  const maisMatch = marketText.match(/mais de\s+([\d,]+)/);
  if (maisMatch) return `Over ${maisMatch[1].replace(',', '.')}`;
  const menosMatch = marketText.match(/menos de\s+([\d,]+)/);
  if (menosMatch) return `Under ${menosMatch[1].replace(',', '.')}`;

  return bet.market || marketText || selectionText || 'Não identificado';
}

export function detectPlayer(bet) {
  // Fonte primária: playerFromTeams extraído do React fiber do bet365
  if (bet.playerFromTeams) return bet.playerFromTeams;

  const sport = detectSport(bet);
  if (sport !== 'esoccer') return null;

  const marketText = normalizeText(bet.market || '');

  // Se o mercado é "Time Visitante", extrair jogador do team2
  if (/time visitante/i.test(marketText) && bet.team2) {
    const match = bet.team2.match(/\(([^)]+)\)/);
    if (match) return match[1].trim();
  }

  // Se o mercado é "Time da Casa", extrair jogador do team1
  if (/time da casa/i.test(marketText) && bet.team1) {
    const match = bet.team1.match(/\(([^)]+)\)/);
    if (match) return match[1].trim();
  }

  // Fallback: extrair jogador do nome entre parênteses em team1
  if (bet.team1) {
    const match = bet.team1.match(/\(([^)]+)\)/);
    if (match) return match[1].trim();
  }

  const selection = String(bet.selection || '');
  if (selection) {
    const parts = selection.split(/\s+(?:v[s\.]|x)\s+/i);
    if (parts.length >= 2) return parts[0].trim();
    if (selection.length < 40 && !selection.match(/over|under|gg|ngg|empate|vitoria|handicap|dupla/i)) {
      return selection.trim();
    }
  }

  let eventText = String(bet.event || '');
  if (eventText) {
    const eventNorm = normalizeText(eventText);
    let prefixLen = 0;
    for (const alias of Object.keys(LEAGUE_ALIASES)) {
      if (eventNorm.startsWith(alias) && alias.length > prefixLen) {
        prefixLen = alias.length;
      }
    }
    if (prefixLen > 0) {
      eventText = eventText.slice(prefixLen).trim().replace(/^[-—–\s]+/, '');
    }
    const parts = eventText.split(/\s+(?:v[s\.]|x)\s+/i);
    if (parts.length >= 2) return parts[0].trim();
  }

  return null;
}

export function detectEvent(bet) {
  if (bet.team1 && bet.team2) {
    return `${bet.team1} x ${bet.team2}`;
  }

  const league = detectLeague(bet);
  let eventText = bet.event || bet.selection || 'Evento não identificado';

  if (league !== 'Liga não identificada') {
    const leagueNorm = normalizeText(league);
    const eventNorm = normalizeText(eventText);
    if (eventNorm.startsWith(leagueNorm)) {
      eventText = eventText.slice(league.length).trim().replace(/^[-—–\s]+/, '');
    }
  }

  return eventText || 'Evento não identificado';
}

export function normalizeBetForAnalysis(bet) {
  const sport = detectSport(bet);
  const league = detectLeague(bet);
  const normalizedEvent = detectEvent(bet);
  const marketCategory = detectMarketCategory(bet);
  const player = detectPlayer(bet);
  const marketType = detectMarketType(bet);

  return {
    ...bet,
    sport,
    league,
    normalizedEvent,
    marketCategory,
    marketType,
    player,
  };
}

// ── Financial Management Functions ─────────────────────────────────────

export const RISK_HEALTH = ['normal', 'attention', 'critical'];

export function filterBetsByPeriod(bets, period) {
  if (!bets || !bets.length) return [];
  if (period === 'all' || !period) return bets;
  const now = new Date();
  let from;
  if (period === 'today') {
    from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (period === '7days') {
    from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (period === '30days') {
    from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (period === 'month') {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  if (!from) return bets;
  return bets.filter(b => new Date(b.timestamp) >= from);
}

export function calculateProfitForBets(bets) {
  if (!bets || !bets.length) return 0;
  return bets.reduce((sum, b) => sum + (b.profit ?? 0), 0);
}

export function calculateTotalStaked(bets) {
  if (!bets || !bets.length) return 0;
  return bets.reduce((sum, b) => sum + (b.stake || 0), 0);
}

export function calculateROI(bets) {
  const totalStaked = calculateTotalStaked(bets);
  if (totalStaked <= 0) return 0;
  const profit = calculateProfitForBets(bets);
  return (profit / totalStaked) * 100;
}

export function calculateExposure(openBets) {
  if (!openBets || !openBets.length) return 0;
  return openBets.reduce((sum, b) => sum + (b.stake || 0), 0);
}

export function calculateExposurePercent(exposure, bankroll) {
  if (!bankroll || bankroll <= 0) return 0;
  return (exposure / bankroll) * 100;
}

export function calculateDrawdown(bankrollHistory) {
  if (!bankrollHistory || bankrollHistory.length === 0) {
    return { current: 0, max: 0, peak: 0, trough: 0, daysInDrawdown: 0 };
  }
  let peak = bankrollHistory[0];
  let maxDd = 0;
  let currentDd = 0;
  let trough = bankrollHistory[0];
  let peakIdx = 0;
  let daysInDrawdown = 0;
  let maxDays = 0;

  for (let i = 0; i < bankrollHistory.length; i++) {
    const val = bankrollHistory[i];
    if (val > peak) {
      peak = val;
      peakIdx = i;
      if (daysInDrawdown > maxDays) maxDays = daysInDrawdown;
      daysInDrawdown = 0;
    }
    const dd = peak > 0 ? ((val - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
    if (val < trough) trough = val;
    currentDd = dd;
    if (dd < 0) daysInDrawdown++;
  }
  if (daysInDrawdown > maxDays) maxDays = daysInDrawdown;

  return {
    current: currentDd,
    max: maxDd,
    peak,
    trough,
    daysInDrawdown: maxDays,
  };
}

export function calculateAverageStake(bets) {
  if (!bets || !bets.length) return 0;
  const total = calculateTotalStaked(bets);
  return total / bets.length;
}

export function calculateStakeStats(bets) {
  if (!bets || !bets.length) {
    return { average: 0, max: 0, min: 0, avgPercent: 0 };
  }
  const stakes = bets.map(b => b.stake || 0).filter(s => s > 0);
  if (!stakes.length) return { average: 0, max: 0, min: 0, avgPercent: 0 };
  const total = stakes.reduce((a, b) => a + b, 0);
  return {
    average: total / stakes.length,
    max: Math.max(...stakes),
    min: Math.min(...stakes),
    avgPercent: 0,
  };
}

export function buildBankrollHistory(bets, initialBalance) {
  if (!bets || !bets.length) return initialBalance ? [initialBalance] : [];
  const sorted = [...bets].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  let running = initialBalance || 0;
  const history = initialBalance ? [running] : [];
  for (const bet of sorted) {
    if (bet.profit != null) {
      running += bet.profit;
      history.push(running);
    }
  }
  return history;
}

export function buildBankrollTimeline(bets, initialBalance) {
  if (!bets || !bets.length) return initialBalance ? [{ date: null, value: initialBalance }] : [];
  const sorted = [...bets].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  let running = initialBalance || 0;
  const timeline = initialBalance ? [{ date: null, value: running }] : [];
  for (const bet of sorted) {
    if (bet.profit != null) {
      running += bet.profit;
      timeline.push({ date: bet.timestamp, value: running });
    }
  }
  return timeline;
}

export function calculatePeriodPerformance(bets, period) {
  const filtered = filterBetsByPeriod(bets, period);
  const resolved = filtered.filter(b => b.status !== 'pending');
  return {
    profit: calculateProfitForBets(resolved),
    totalStaked: calculateTotalStaked(resolved),
    roi: calculateROI(resolved),
    totalBets: resolved.length,
  };
}

export function calculateRiskStatus(bets, openBets, bankroll, limits) {
  const exposure = calculateExposure(openBets);
  const exposurePct = calculateExposurePercent(exposure, bankroll);
  const avgStake = calculateAverageStake(bets);
  const avgStakePct = bankroll > 0 ? (avgStake / bankroll) * 100 : 0;
  const dd = calculateDrawdown(buildBankrollHistory(bets, bankroll));
  const ddPct = Math.abs(dd.current);

  let status = 'normal';
  const alerts = [];

  if (limits) {
    if (limits.maxExposurePercent && exposurePct >= limits.maxExposurePercent) {
      status = 'critical';
      alerts.push(`Exposição em ${exposurePct.toFixed(1)}% da banca. Limite: ${limits.maxExposurePercent}%.`);
    } else if (limits.maxExposurePercent && exposurePct >= limits.maxExposurePercent * 0.8) {
      if (status !== 'critical') status = 'attention';
      alerts.push(`Exposição em ${exposurePct.toFixed(1)}% da banca. Próximo do limite (${limits.maxExposurePercent}%).`);
    }

    if (limits.maxStake && bets.some(b => b.stake > limits.maxStake)) {
      status = 'critical';
      alerts.push('Uma aposta ultrapassou sua stake máxima configurada.');
    }

    if (limits.maxDrawdownPercent && ddPct >= limits.maxDrawdownPercent) {
      status = 'critical';
      alerts.push(`Drawdown atual (${ddPct.toFixed(1)}%) ultrapassou o limite (${limits.maxDrawdownPercent}%).`);
    } else if (limits.maxDrawdownPercent && ddPct >= limits.maxDrawdownPercent * 0.8) {
      if (status !== 'critical') status = 'attention';
      alerts.push(`Drawdown atual (${ddPct.toFixed(1)}%) próximo do limite (${limits.maxDrawdownPercent}%).`);
    }

    const dayProfit = calculatePeriodPerformance(bets, 'today').profit;
    if (limits.dailyLossLimit && dayProfit < 0 && Math.abs(dayProfit) >= limits.dailyLossLimit) {
      status = 'critical';
      alerts.push(`Limite de perda diária atingido: ${Math.abs(dayProfit).toFixed(2)}.`);
    } else if (limits.dailyLossLimit && dayProfit < 0 && Math.abs(dayProfit) >= limits.dailyLossLimit * 0.8) {
      if (status !== 'critical') status = 'attention';
      alerts.push(`Perda diária (${Math.abs(dayProfit).toFixed(2)}) próxima do limite (${limits.dailyLossLimit}).`);
    }

    const weekProfit = calculatePeriodPerformance(bets, '7days').profit;
    if (limits.weeklyLossLimit && weekProfit < 0 && Math.abs(weekProfit) >= limits.weeklyLossLimit) {
      status = 'critical';
      alerts.push(`Limite de perda semanal atingido: ${Math.abs(weekProfit).toFixed(2)}.`);
    } else if (limits.weeklyLossLimit && weekProfit < 0 && Math.abs(weekProfit) >= limits.weeklyLossLimit * 0.8) {
      if (status !== 'critical') status = 'attention';
      alerts.push(`Perda semanal (${Math.abs(weekProfit).toFixed(2)}) próxima do limite (${limits.weeklyLossLimit}).`);
    }
  }

  return { status, alerts, exposurePct, avgStakePct, ddPct };
}

export const DEFAULT_MANAGEMENT_SETTINGS = {
  initialBankroll: 0,
  defaultStake: 50,
  stakeMethod: 'fixed',
  defaultStakePercent: 1,
  dailyLossLimit: 200,
  weeklyLossLimit: 500,
  maxStake: 200,
  maxExposurePercent: 10,
  maxDrawdownPercent: 15,
  alertThreshold50: true,
  alertThreshold80: true,
  alertThreshold100: true,
  notificationsEnabled: false,
  notifyOnGreen: true,
  notifyOnLoss: true,
  notifyOnBetPlaced: true,
  notifyOnDailyGoal: true,
  notifyOnLossLimit: true,
  dailyGoal: null,
  perAccountLimits: true,
};
