export type BetStatus = 'pending' | 'won' | 'lost' | 'void' | 'cashout';

export const BET_STATUSES: BetStatus[];
export const TERMINAL_BET_STATUSES: BetStatus[];

export interface Bet {
  id: string;
  fingerprint: string;
  sourceKey: string;
  source?: string;
  sourceInstallationId?: string | null;
  timestamp: string;
  event: string | null;
  selection: string | null;
  market: string | null;
  team1: string | null;
  team2: string | null;
  account?: string | null;
  odds: number | null;
  stake: number;
  potentialReturn: number | null;
  actualReturn: number | null;
  status: BetStatus;
  statusSource: 'scraped' | 'manual';
  profit: number | null;
  version: number;
  overUnder: 'over' | 'under' | null;
  thresholdValue: number | null;
  playerFromTeams: string | null;
  isMultiple?: boolean;
  multiSelections?: string[] | null;
  multiMarkets?: string[] | null;
}

export interface BetInput extends Partial<Omit<Bet, 'version'>> {
  id?: string;
  fingerprint?: string;
  sourceKey?: string;
  timestamp?: string;
  event?: string | null;
  selection?: string | null;
  stake?: string | number | null;
  odds?: string | number | null;
  potentialReturn?: string | number | null;
  actualReturn?: string | number | null;
  status?: BetStatus;
  statusSource?: 'scraped' | 'manual';
  version?: number;
  overUnder?: 'over' | 'under' | null;
  thresholdValue?: number | null;
  playerFromTeams?: string | null;
  isMultiple?: boolean;
  multiSelections?: string[] | null;
  multiMarkets?: string[] | null;
}

export type MutationType = 'upsert' | 'archive';

export interface Mutation {
  mutationId: string;
  type: MutationType;
  betId: string;
  expectedVersion: number;
  submittedAt: string;
  bet?: Bet;
}

export function isBetStatus(value: unknown): value is BetStatus;
export function toMoney(value: unknown): number | null;
export function calculateProfit(input: {
  status: BetStatus;
  stake: number | null;
  actualReturn: number | null;
  potentialReturn: number | null;
}): number | null;
export function normalizeBet(input: BetInput): Bet;
export function createMutation(type: MutationType, bet: Bet, extra?: Record<string, unknown>): Mutation;
export function validateMutation(mutation: Mutation): string | null;

// ── Analysis Normalization ──────────────────────────────────────────────

export type Sport = 'esoccer' | 'futebol' | 'outro';

export interface NormalizedBet extends Bet {
  sport: Sport;
  league: string;
  normalizedEvent: string;
  marketCategory: string;
  marketType: 'player' | 'match';
  player: string | null;
}

// ── Dimensão 1: Evento (confronto/match) ───────────────────────────────
// Agrupa TODAS as apostas de um mesmo confronto, independente de jogador/mercado
export interface EventStats {
  event: string;           // ex: "Aston Villa vs Newcastle"
  league: string;
  sport: Sport;
  totalBets: number;
  totalStaked: number;
  profit: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  pendingCount: number;
  avgOdds: number;
  maxProfit: number;
  maxLoss: number;
}

// ── Dimensão 2: Jogador (apenas mercados de jogador) ───────────────────
// Consolidar todas as apostas de um jogador, independente do time
export interface PlayerStats {
  player: string;          // ex: "DANTE", "Titan"
  totalBets: number;
  totalStaked: number;
  profit: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  eventCount: number;
}

// ── Dimensão 3: Jogador + Mercado ──────────────────────────────────────
// Combinacao de jogador com tipo de mercado especifico
export interface PlayerMarketStats {
  player: string;          // ex: "Titan"
  market: string;          // ex: "Over 1.5 Gols"
  totalBets: number;
  totalStaked: number;
  profit: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  eventCount: number;
}

// ── Dimensão 4: Mercado da Partida (sem jogador) ───────────────────────
// Mercados que dependem do resultado da partida inteira
export interface MatchMarketStats {
  market: string;          // ex: "Over 1.5 Gols", "Empate", "Resultado Final"
  totalBets: number;
  totalStaked: number;
  profit: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  eventCount: number;
}

// ── Dimensão 5: Liga ───────────────────────────────────────────────────
// Consolidar por competicao/liga
export interface LeagueStats {
  league: string;          // ex: "Brasileirão", "Premier League"
  sport: Sport;
  totalBets: number;
  totalStaked: number;
  profit: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  eventCount: number;
}

export interface SummaryStats {
  profit: number;
  totalBets: number;
  totalStaked: number;
  roi: number;
  winRate: number;
  wonCount: number;
  lostCount: number;
  pendingCount: number;
}

export interface AnalysisFilters {
  period: 'all' | 'today' | '7days' | 'month' | 'year' | 'custom';
  dateFrom?: string;
  dateTo?: string;
  sport: Sport | 'all';
  league: string;
  market: string;
  minBets: number;
}

export function normalizeText(str: string): string;
export function detectSport(bet: Bet): Sport;
export function detectLeague(bet: Bet): string;
export function detectMarketCategory(bet: Bet): string;
export function detectPlayer(bet: Bet): string | null;
export function detectMarketType(bet: Bet): 'player' | 'match';
export function detectEvent(bet: Bet): string;
export function normalizeBetForAnalysis(bet: Bet): NormalizedBet;

// ── Financial Management ───────────────────────────────────────────────

export type RiskHealth = 'normal' | 'attention' | 'critical';
export type ManagementPeriod = 'all' | 'today' | '7days' | '30days' | 'month';
export type StakeMethod = 'fixed' | 'percent';

export interface ManagementSettings {
  initialBankroll: number;
  defaultStake: number;
  stakeMethod: StakeMethod;
  defaultStakePercent: number;
  dailyLossLimit: number | null;
  weeklyLossLimit: number | null;
  maxStake: number | null;
  maxExposurePercent: number | null;
  maxDrawdownPercent: number | null;
  alertThreshold50: boolean;
  alertThreshold80: boolean;
  alertThreshold100: boolean;
  notificationsEnabled: boolean;
  notifyOnGreen: boolean;
  notifyOnLoss: boolean;
  notifyOnBetPlaced: boolean;
  notifyOnDailyGoal: boolean;
  notifyOnLossLimit: boolean;
  dailyGoal: number | null;
  perAccountLimits: boolean;
}

export interface DrawdownResult {
  current: number;
  max: number;
  peak: number;
  trough: number;
  daysInDrawdown: number;
}

export interface StakeStats {
  average: number;
  max: number;
  min: number;
  avgPercent: number;
}

export interface PeriodPerformance {
  profit: number;
  totalStaked: number;
  roi: number;
  totalBets: number;
}

export interface RiskStatusResult {
  status: RiskHealth;
  alerts: string[];
  exposurePct: number;
  avgStakePct: number;
  ddPct: number;
}

export interface BankrollPoint {
  date: string | null;
  value: number;
}

export const DEFAULT_MANAGEMENT_SETTINGS: ManagementSettings;

export function filterBetsByPeriod(bets: Bet[], period: ManagementPeriod): Bet[];
export function calculateProfitForBets(bets: Bet[]): number;
export function calculateTotalStaked(bets: Bet[]): number;
export function calculateROI(bets: Bet[]): number;
export function calculateExposure(openBets: Bet[]): number;
export function calculateExposurePercent(exposure: number, bankroll: number): number;
export function calculateDrawdown(bankrollHistory: number[]): DrawdownResult;
export function calculateAverageStake(bets: Bet[]): number;
export function calculateStakeStats(bets: Bet[]): StakeStats;
export function buildBankrollHistory(bets: Bet[], initialBalance?: number): number[];
export function buildBankrollTimeline(bets: Bet[], initialBalance?: number): BankrollPoint[];
export function calculatePeriodPerformance(bets: Bet[], period: ManagementPeriod): PeriodPerformance;
export function calculateRiskStatus(bets: Bet[], openBets: Bet[], bankroll: number, limits: Partial<ManagementSettings> | null): RiskStatusResult;