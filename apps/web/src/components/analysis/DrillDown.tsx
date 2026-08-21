import { useMemo } from 'react';
import type { Bet } from '@zen365/domain';
import { normalizeBetForAnalysis } from '@zen365/domain';
import { formatMoney, statusLabel, formatDate } from '../../lib/format';

interface DrillDownProps {
  title: string;
  bets: Bet[];
  onClose: () => void;
}

export default function DrillDown({ title, bets, onClose }: DrillDownProps) {
  const sorted = useMemo(() => {
    const normalized = bets.map(normalizeBetForAnalysis);
    return normalized.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [bets]);

  const totalProfit = sorted.reduce((a, b) => a + (b.profit ?? 0), 0);
  const won = sorted.filter(b => b.status === 'won').length;
  const lost = sorted.filter(b => b.status === 'lost').length;

  return (
    <div className="drilldown-overlay" onClick={onClose}>
      <div className="drilldown-panel" onClick={e => e.stopPropagation()}>
        <div className="drilldown-header">
          <h3>{title}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>
        <div className="drilldown-stats">
          <span>{sorted.length} apostas</span>
          <span style={{ color: totalProfit < 0 ? 'var(--lost)' : totalProfit > 0 ? 'var(--won)' : 'inherit' }}>
            Lucro: {formatMoney(totalProfit)}
          </span>
          <span>G:{won} P:{lost}</span>
        </div>
        <div className="drilldown-table-wrap">
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>Data</th>
                <th>Seleção</th>
                <th>Mercado</th>
                <th>Odd</th>
                <th>Aposta</th>
                <th>Status</th>
                <th>Lucro</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(b => (
                <tr key={b.id}>
                  <td className="muted">{formatDate(b.timestamp)}</td>
                  <td className="text-cell">{b.selection ?? '—'}</td>
                  <td>{b.marketCategory}</td>
                  <td>{b.odds?.toFixed(2) ?? '—'}</td>
                  <td>{formatMoney(b.stake)}</td>
                  <td>{statusLabel(b.status)}</td>
                  <td className={b.profit != null && b.profit < 0 ? 'negative' : b.profit != null && b.profit > 0 ? 'positive' : ''}>
                    {b.profit != null ? formatMoney(b.profit) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
