import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TERMINAL_BET_STATUSES,
  calculateProfit,
  isBetStatus,
  normalizeBet,
  createMutation,
  validateMutation,
  toMoney,
  normalizeText,
  detectSport,
  detectLeague,
  detectMarketCategory,
  detectPlayer,
  detectMarketType,
  detectEvent,
  normalizeBetForAnalysis,
} from '../src/index.js';

describe('toMoney', () => {
  it('normalizes and rounds to cents', () => {
    assert.equal(toMoney('12.345'), 12.35);
    assert.equal(toMoney(7), 7);
    assert.equal(toMoney(null), null);
    assert.equal(toMoney(''), null);
    assert.equal(toMoney('abc'), null);
  });
});

describe('isBetStatus', () => {
  it('accepts the five known statuses and rejects others', () => {
    for (const s of ['pending', 'won', 'lost', 'void', 'cashout']) assert.equal(isBetStatus(s), true);
    assert.equal(isBetStatus('refund'), false);
    assert.equal(isBetStatus(undefined), false);
  });
  test('terminal statuses exclude pending', () => {
    assert.equal(TERMINAL_BET_STATUSES.includes('pending'), false);
    assert.equal(TERMINAL_BET_STATUSES.length, 4);
  });
});

describe('calculateProfit', () => {
  it('returns null while pending', () => {
    assert.equal(calculateProfit({ status: 'pending', stake: 100, actualReturn: null, potentialReturn: 180 }), null);
  });
  it('loses the stake on a lost bet', () => {
    assert.equal(calculateProfit({ status: 'lost', stake: 50, actualReturn: 0, potentialReturn: null }), -50);
  });
  it('returns zero on a void', () => {
    assert.equal(calculateProfit({ status: 'void', stake: 50, actualReturn: 50, potentialReturn: null }), 0);
  });
  it('uses actualReturn when present, else potentialReturn', () => {
    assert.equal(calculateProfit({ status: 'won', stake: 100, actualReturn: 230, potentialReturn: 180 }), 130);
    assert.equal(calculateProfit({ status: 'won', stake: 100, actualReturn: null, potentialReturn: 180 }), 80);
  });
});

describe('normalizeBet', () => {
  it('rejects non-positive stakes', () => {
    assert.throws(() => normalizeBet({ stake: 0 }), /maior que zero/);
    assert.throws(() => normalizeBet({ stake: -5 }), /maior que zero/);
  });
  it('defaults status to pending and nulls actual/profit', () => {
    const bet = normalizeBet({ stake: 10 });
    assert.equal(bet.status, 'pending');
    assert.equal(bet.actualReturn, null);
    assert.equal(bet.profit, null);
    assert.ok(bet.id);
    assert.ok(bet.timestamp);
  });
  it('copies identity fields for pending and mismatched statuses defaults to pending', () => {
    const bet = normalizeBet({ stake: 25, selection: 'Flamengo', odds: '2.5' });
    assert.equal(bet.selection, 'Flamengo');
    assert.equal(bet.odds, 2.5);
  });
});

describe('createMutation / validateMutation', () => {
  it('builds an idempotent upsert mutation with version', () => {
    const bet = normalizeBet({ stake: 10, version: 3 });
    const mutation = createMutation('upsert', bet);
    assert.ok(mutation.mutationId);
    assert.equal(mutation.betId, bet.id);
    assert.equal(mutation.expectedVersion, 3);
    assert.equal(validateMutation(mutation), null);
  });
  it('rejects unsupported types and bad versions', () => {
    const bet = normalizeBet({ stake: 10 });
    assert.match(validateMutation(createMutation('delete', bet)).toString(), /invalido|inválido/);
    const bad = createMutation('upsert', bet);
    bad.expectedVersion = -1;
    assert.match(validateMutation(bad).toString(), /inválida/);
  });
});

describe('normalizeText', () => {
  it('lowercases and strips accents', () => {
    assert.equal(normalizeText('Brasileirão'), 'brasileirao');
    assert.equal(normalizeText('  GT  League  FIFA  '), 'gt league fifa');
    assert.equal(normalizeText(''), '');
    assert.equal(normalizeText(null), '');
  });
});

describe('detectSport', () => {
  it('detects e-Soccer by event keywords', () => {
    assert.equal(detectSport({ event: 'GT League — FIFA', selection: 'Fernando', market: 'Vitória' }), 'esoccer');
    assert.equal(detectSport({ event: 'e-Soccer GT League', selection: 'João', market: 'Over 2.5' }), 'esoccer');
    assert.equal(detectSport({ event: 'FIFA H2H', selection: 'Carlos', market: 'GG' }), 'esoccer');
  });
  it('detects futebol by team names', () => {
    assert.equal(detectSport({ event: null, selection: 'Flamengo', market: 'Vitória', team1: 'Flamengo', team2: 'Palmeiras' }), 'futebol');
  });
  it('returns outro for unknown', () => {
    assert.equal(detectSport({ event: 'Something random', selection: 'X', market: 'Y' }), 'outro');
  });
});

describe('detectLeague', () => {
  it('detects GT League — FIFA from various aliases', () => {
    assert.equal(detectLeague({ event: 'GT League — FIFA' }), 'GT League — FIFA');
    assert.equal(detectLeague({ event: 'FIFA GT League' }), 'GT League — FIFA');
    assert.equal(detectLeague({ event: 'e-Soccer GT League' }), 'GT League — FIFA');
  });
  it('detects Brasileirão', () => {
    assert.equal(detectLeague({ event: 'Brasileirão Série A' }), 'Brasileirão');
  });
  it('detects Premier League', () => {
    assert.equal(detectLeague({ event: 'Premier League - Rodada 5' }), 'Premier League');
  });
  it('returns fallback for unknown', () => {
    assert.equal(detectLeague({ event: 'Random Event XYZ' }), 'Liga não identificada');
  });
});

describe('detectMarketCategory', () => {
  it('normalizes common markets', () => {
    assert.equal(detectMarketCategory({ market: 'Vitória', selection: null }), 'Vitória');
    assert.equal(detectMarketCategory({ market: 'Over 2.5', selection: null }), 'Over 2.5');
    assert.equal(detectMarketCategory({ market: 'GG', selection: null }), 'GG');
    assert.equal(detectMarketCategory({ market: 'Dupla Chance', selection: null }), 'Dupla Chance');
  });
  it('handles over/under variations', () => {
    assert.equal(detectMarketCategory({ market: 'Mais de 2,5 Gols', selection: null }), 'Over 2.5');
    assert.equal(detectMarketCategory({ market: 'Menos de 1,5', selection: null }), 'Under 1.5');
  });
  it('falls back to selection text', () => {
    assert.equal(detectMarketCategory({ market: null, selection: 'Over 3.5' }), 'Over 3.5');
  });
  it('selection "Empate" takes priority over market "Resultado Final"', () => {
    assert.equal(detectMarketCategory({ market: 'Resultado Final', selection: 'Empate' }), 'Empate');
  });
  it('selection "Crystal Palace" falls back to market → Vitória', () => {
    assert.equal(detectMarketCategory({ market: 'Resultado Final', selection: 'Crystal Palace' }), 'Vitória');
  });
});

describe('detectMarketType', () => {
  it('"Partida - Gols" is match', () => {
    assert.equal(detectMarketType({ market: 'Partida - Gols', team1: 'Aston Villa (DANTE)', team2: 'Newcastle (EDEN)' }), 'match');
  });
  it('"Time da Casa - Gols" is player', () => {
    assert.equal(detectMarketType({ market: 'Time da Casa - Gols', team1: 'Aston Villa (DANTE)' }), 'player');
  });
  it('"Time Visitante - Gols" is player', () => {
    assert.equal(detectMarketType({ market: 'Time Visitante - Gols', team2: 'Newcastle (EDEN)' }), 'player');
  });
  it('"Vitória" with player context is player', () => {
    assert.equal(detectMarketType({ market: 'Vitória', team1: 'Aston Villa (DANTE)' }), 'player');
  });
  it('"Vitória" without player context is match', () => {
    assert.equal(detectMarketType({ market: 'Vitória' }), 'match');
  });
  it('"Resultado Final (Empate)" is match', () => {
    assert.equal(detectMarketType({ market: 'Resultado Final (Empate)', team1: 'Crystal Palace (Vito)' }), 'match');
  });
  it('"Resultado Final (Player)" is player', () => {
    assert.equal(detectMarketType({ market: 'Resultado Final (Crystal Palace (Vito))', team1: 'Crystal Palace (Vito)' }), 'player');
  });
  it('market="Resultado Final" + selection="Empate" is match (real bet365)', () => {
    assert.equal(detectMarketType({ market: 'Resultado Final', selection: 'Empate', team1: 'Crystal Palace (Vito)' }), 'match');
  });
  it('market="Resultado Final" + selection="Crystal Palace" with player is player', () => {
    assert.equal(detectMarketType({ market: 'Resultado Final', selection: 'Crystal Palace', team1: 'Crystal Palace (Vito)' }), 'player');
  });
  it('"Empate" is always match', () => {
    assert.equal(detectMarketType({ market: 'Empate', team1: 'Aston Villa (DANTE)' }), 'match');
  });
  it('generic Over 2.5 is match', () => {
    assert.equal(detectMarketType({ market: 'Over 2.5' }), 'match');
  });
  it('fiber overUnder with player is player (fallback)', () => {
    assert.equal(detectMarketType({ market: 'Jogador Gol', overUnder: 'over', playerFromTeams: 'DANTE' }), 'player');
  });
});

describe('detectPlayer', () => {
  it('returns null for non-e-Soccer', () => {
    assert.equal(detectPlayer({ event: 'Flamengo x Palmeiras', selection: 'Flamengo', market: 'Vitória' }), null);
  });
  it('detects player from e-Soccer Resultado Final (player market)', () => {
    assert.equal(detectPlayer({ event: 'GT League — Fernando x João', selection: 'Fernando', market: 'Resultado Final' }), 'Fernando');
  });
  it('extracts player from selection in e-Soccer with player market', () => {
    assert.equal(detectPlayer({ event: 'GT League — Fernando x João', selection: 'Fernando', market: 'Time da Casa - Gols' }), 'Fernando');
  });
  it('extracts player from team1 parentheses', () => {
    assert.equal(detectPlayer({ event: null, selection: null, market: 'Time da Casa - Gols', team1: 'GT League (Carlos)' }), 'Carlos');
  });
  it('extracts player from team2 when market is Time Visitante', () => {
    assert.equal(detectPlayer({ market: 'Time Visitante - Gols', team1: 'Napoli (Voodoo)', team2: 'AC Milan (Shelby)' }), 'Shelby');
  });
  it('extracts player from team1 when market is Time da Casa', () => {
    assert.equal(detectPlayer({ market: 'Time da Casa - Gols', team1: 'Napoli (Voodoo)', team2: 'AC Milan (Shelby)' }), 'Voodoo');
  });
});

describe('detectEvent', () => {
  it('uses team1 + team2 when available', () => {
    assert.equal(detectEvent({ event: null, team1: 'Flamengo', team2: 'Palmeiras' }), 'Flamengo x Palmeiras');
  });
  it('falls back to event text', () => {
    assert.equal(detectEvent({ event: 'Fernando x João', team1: null, team2: null }), 'Fernando x João');
  });
});

describe('normalizeBetForAnalysis', () => {
  it('returns a NormalizedBet with all fields', () => {
    const bet = {
      id: '1', stake: 100, status: 'won', odds: 2.0, profit: 100,
      event: 'GT League — Fernando x João', selection: 'Fernando', market: 'Time da Casa - Gols',
      team1: null, team2: null, timestamp: '2026-01-01T00:00:00Z',
    };
    const result = normalizeBetForAnalysis(bet);
    assert.equal(result.sport, 'esoccer');
    assert.equal(result.league, 'GT League — FIFA');
    assert.equal(result.marketCategory, 'Time da Casa - Gols');
    assert.equal(result.player, 'Fernando');
    assert.equal(result.id, '1');
  });
});