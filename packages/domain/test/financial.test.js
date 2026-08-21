import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateProfitForBets,
  calculateTotalStaked,
  calculateROI,
  calculateExposure,
  calculateExposurePercent,
  calculateDrawdown,
  calculateAverageStake,
  calculateStakeStats,
  buildBankrollHistory,
  buildBankrollTimeline,
  calculatePeriodPerformance,
  calculateRiskStatus,
  filterBetsByPeriod,
  DEFAULT_MANAGEMENT_SETTINGS,
} from '../src/index.js';

function makeBet(overrides = {}) {
  return {
    id: 'b1',
    fingerprint: '',
    sourceKey: 'k1',
    timestamp: '2026-08-20T12:00:00Z',
    event: null,
    selection: null,
    market: null,
    team1: null,
    team2: null,
    odds: 2.0,
    stake: 100,
    potentialReturn: 200,
    actualReturn: null,
    status: 'pending',
    statusSource: 'scraped',
    profit: null,
    version: 1,
    overUnder: null,
    thresholdValue: null,
    playerFromTeams: null,
    ...overrides,
  };
}

// ── calculateProfitForBets ────────────────────────────────────────────

describe('calculateProfitForBets', () => {
  it('returns 0 for empty array', () => {
    assert.equal(calculateProfitForBets([]), 0);
  });

  it('returns 0 for null/undefined', () => {
    assert.equal(calculateProfitForBets(null), 0);
    assert.equal(calculateProfitForBets(undefined), 0);
  });

  it('sums profit of resolved bets', () => {
    const bets = [
      makeBet({ profit: 100, status: 'won' }),
      makeBet({ profit: -50, status: 'lost' }),
      makeBet({ profit: 0, status: 'void' }),
    ];
    assert.equal(calculateProfitForBets(bets), 50);
  });

  it('ignores pending bets (profit is null)', () => {
    const bets = [
      makeBet({ profit: null, status: 'pending' }),
      makeBet({ profit: 200, status: 'won' }),
    ];
    assert.equal(calculateProfitForBets(bets), 200);
  });
});

// ── calculateTotalStaked ──────────────────────────────────────────────

describe('calculateTotalStaked', () => {
  it('returns 0 for empty array', () => {
    assert.equal(calculateTotalStaked([]), 0);
  });

  it('sums stakes', () => {
    const bets = [makeBet({ stake: 100 }), makeBet({ stake: 50 }), makeBet({ stake: 25 })];
    assert.equal(calculateTotalStaked(bets), 175);
  });
});

// ── calculateROI ──────────────────────────────────────────────────────

describe('calculateROI', () => {
  it('returns 0 when no bets', () => {
    assert.equal(calculateROI([]), 0);
  });

  it('returns 0 when totalStaked is 0', () => {
    assert.equal(calculateROI([makeBet({ stake: 0 })]), 0);
  });

  it('calculates ROI correctly', () => {
    const bets = [
      makeBet({ stake: 100, profit: 50 }),
      makeBet({ stake: 100, profit: -30 }),
    ];
    // profit = 20, staked = 200, ROI = 10%
    assert.equal(calculateROI(bets), 10);
  });

  it('handles negative ROI', () => {
    const bets = [
      makeBet({ stake: 100, profit: -50 }),
    ];
    assert.equal(calculateROI(bets), -50);
  });
});

// ── calculateExposure ─────────────────────────────────────────────────

describe('calculateExposure', () => {
  it('returns 0 for empty array', () => {
    assert.equal(calculateExposure([]), 0);
  });

  it('sums stakes of open bets', () => {
    const bets = [
      makeBet({ stake: 100, status: 'pending' }),
      makeBet({ stake: 50, status: 'pending' }),
    ];
    assert.equal(calculateExposure(bets), 150);
  });
});

// ── calculateExposurePercent ──────────────────────────────────────────

describe('calculateExposurePercent', () => {
  it('returns 0 when bankroll is 0', () => {
    assert.equal(calculateExposurePercent(100, 0), 0);
  });

  it('calculates percentage correctly', () => {
    assert.equal(calculateExposurePercent(50, 1000), 5);
  });
});

// ── calculateDrawdown ─────────────────────────────────────────────────

describe('calculateDrawdown', () => {
  it('returns 0s for empty array', () => {
    const dd = calculateDrawdown([]);
    assert.equal(dd.current, 0);
    assert.equal(dd.max, 0);
  });

  it('calculates drawdown from bankroll history', () => {
    // 1000 → 900 → 950 → 800 → 850
    const history = [1000, 900, 950, 800, 850];
    const dd = calculateDrawdown(history);
    assert.equal(dd.peak, 1000);
    assert.equal(dd.trough, 800);
    // Current: (850 - 800) / 800 * 100 but peak was 1000 at that point
    // Actually the peak at the last point is still 1000
    assert.equal(dd.current, -15); // (850-1000)/1000*100
    assert.equal(dd.max, -20); // (800-1000)/1000*100
  });

  it('handles monotonically increasing', () => {
    const history = [100, 200, 300, 400];
    const dd = calculateDrawdown(history);
    assert.equal(dd.current, 0);
    assert.equal(dd.max, 0);
  });

  it('handles single value', () => {
    const dd = calculateDrawdown([1000]);
    assert.equal(dd.peak, 1000);
    assert.equal(dd.current, 0);
  });
});

// ── calculateAverageStake ─────────────────────────────────────────────

describe('calculateAverageStake', () => {
  it('returns 0 for empty', () => {
    assert.equal(calculateAverageStake([]), 0);
  });

  it('calculates average', () => {
    const bets = [makeBet({ stake: 100 }), makeBet({ stake: 200 })];
    assert.equal(calculateAverageStake(bets), 150);
  });
});

// ── calculateStakeStats ───────────────────────────────────────────────

describe('calculateStakeStats', () => {
  it('returns zeros for empty', () => {
    const s = calculateStakeStats([]);
    assert.equal(s.average, 0);
    assert.equal(s.max, 0);
    assert.equal(s.min, 0);
  });

  it('calculates stats correctly', () => {
    const bets = [
      makeBet({ stake: 50 }),
      makeBet({ stake: 100 }),
      makeBet({ stake: 200 }),
    ];
    const s = calculateStakeStats(bets);
    assert.equal(s.average, (50 + 100 + 200) / 3);
    assert.equal(s.max, 200);
    assert.equal(s.min, 50);
  });
});

// ── buildBankrollHistory ──────────────────────────────────────────────

describe('buildBankrollHistory', () => {
  it('returns empty for no bets', () => {
    assert.deepEqual(buildBankrollHistory([], 0), []);
  });

  it('returns initial balance only when no bets', () => {
    assert.deepEqual(buildBankrollHistory([], 1000), [1000]);
  });

  it('builds running balance', () => {
    const bets = [
      makeBet({ profit: 100, timestamp: '2026-08-01T10:00:00Z' }),
      makeBet({ profit: -50, timestamp: '2026-08-02T10:00:00Z' }),
      makeBet({ profit: 200, timestamp: '2026-08-03T10:00:00Z' }),
    ];
    const h = buildBankrollHistory(bets, 500);
    assert.deepEqual(h, [500, 600, 550, 750]);
  });
});

// ── buildBankrollTimeline ─────────────────────────────────────────────

describe('buildBankrollTimeline', () => {
  it('returns empty for no bets', () => {
    assert.deepEqual(buildBankrollTimeline([], 0), []);
  });

  it('builds timeline with dates', () => {
    const bets = [
      makeBet({ profit: 50, timestamp: '2026-08-01T10:00:00Z' }),
      makeBet({ profit: -20, timestamp: '2026-08-02T10:00:00Z' }),
    ];
    const t = buildBankrollTimeline(bets, 1000);
    assert.equal(t.length, 3);
    assert.equal(t[0].value, 1000);
    assert.equal(t[0].date, null);
    assert.equal(t[1].value, 1050);
    assert.equal(t[2].value, 1030);
  });
});

// ── filterBetsByPeriod ────────────────────────────────────────────────

describe('filterBetsByPeriod', () => {
  it('returns all for "all"', () => {
    const bets = [makeBet(), makeBet()];
    assert.equal(filterBetsByPeriod(bets, 'all').length, 2);
  });

  it('returns all for null period', () => {
    const bets = [makeBet()];
    assert.equal(filterBetsByPeriod(bets, null).length, 1);
  });

  it('filters today bets', () => {
    const now = new Date();
    const todayBet = makeBet({ timestamp: now.toISOString() });
    const oldBet = makeBet({ timestamp: '2020-01-01T00:00:00Z' });
    const result = filterBetsByPeriod([todayBet, oldBet], 'today');
    assert.equal(result.length, 1);
    assert.equal(result[0].id, todayBet.id);
  });
});

// ── calculatePeriodPerformance ────────────────────────────────────────

describe('calculatePeriodPerformance', () => {
  it('returns zeros for no bets', () => {
    const p = calculatePeriodPerformance([], 'all');
    assert.equal(p.profit, 0);
    assert.equal(p.totalStaked, 0);
    assert.equal(p.roi, 0);
  });

  it('calculates performance for period', () => {
    const bets = [
      makeBet({ profit: 100, stake: 50, status: 'won', timestamp: '2026-08-20T10:00:00Z' }),
      makeBet({ profit: -50, stake: 50, status: 'lost', timestamp: '2026-08-20T12:00:00Z' }),
    ];
    const p = calculatePeriodPerformance(bets, 'all');
    assert.equal(p.profit, 50);
    assert.equal(p.totalStaked, 100);
    assert.equal(p.roi, 50);
  });
});

// ── calculateRiskStatus ───────────────────────────────────────────────

describe('calculateRiskStatus', () => {
  it('returns normal when no limits', () => {
    const r = calculateRiskStatus([], [], 1000, null);
    assert.equal(r.status, 'normal');
    assert.equal(r.alerts.length, 0);
  });

  it('detects critical exposure', () => {
    const openBets = [makeBet({ stake: 150, status: 'pending' })];
    const limits = { maxExposurePercent: 10 };
    const r = calculateRiskStatus([], openBets, 1000, limits);
    assert.equal(r.status, 'critical');
    assert.ok(r.alerts.length > 0);
  });

  it('detects attention level exposure', () => {
    const openBets = [makeBet({ stake: 90, status: 'pending' })];
    const limits = { maxExposurePercent: 10 };
    const r = calculateRiskStatus([], openBets, 1000, limits);
    assert.equal(r.status, 'attention');
  });

  it('detects max stake exceeded', () => {
    const bets = [makeBet({ stake: 300, status: 'won', profit: 100 })];
    const limits = { maxStake: 200 };
    const r = calculateRiskStatus(bets, [], 1000, limits);
    assert.equal(r.status, 'critical');
    assert.ok(r.alerts.some(a => a.includes('stake máxima')));
  });
});

// ── DEFAULT_MANAGEMENT_SETTINGS ───────────────────────────────────────

describe('DEFAULT_MANAGEMENT_SETTINGS', () => {
  it('has expected shape', () => {
    assert.equal(typeof DEFAULT_MANAGEMENT_SETTINGS.defaultStake, 'number');
    assert.equal(DEFAULT_MANAGEMENT_SETTINGS.stakeMethod, 'fixed');
    assert.equal(typeof DEFAULT_MANAGEMENT_SETTINGS.dailyLossLimit, 'number');
    assert.equal(typeof DEFAULT_MANAGEMENT_SETTINGS.alertThreshold50, 'boolean');
  });
});
