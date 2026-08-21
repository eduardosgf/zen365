import type { SummaryStats } from '@zen365/domain';
import { formatMoney } from '../../lib/format';

interface SummaryCardsProps {
  stats: SummaryStats;
  totalFiltered: number;
}

export default function SummaryCards({ stats, totalFiltered }: SummaryCardsProps) {
  return (
    <section className="analysis-summary">
      <div className="card">
        <div className="label">Apostas</div>
        <div className="value">{stats.totalBets} / {totalFiltered}</div>
      </div>
      <div className="card">
        <div className="label">Total apostado</div>
        <div className="value">{formatMoney(stats.totalStaked)}</div>
      </div>
      <div className="card">
        <div className="label">Lucro</div>
        <div className="value" style={{ color: stats.profit < 0 ? 'var(--lost)' : stats.profit > 0 ? 'var(--won)' : 'inherit' }}>
          {formatMoney(stats.profit)}
        </div>
      </div>
      <div className="card">
        <div className="label">ROI</div>
        <div className="value" style={{ color: stats.roi < 0 ? 'var(--lost)' : stats.roi > 0 ? 'var(--won)' : 'inherit' }}>
          {stats.totalBets > 0 ? `${stats.roi.toFixed(1)}%` : '—'}
        </div>
      </div>
      <div className="card">
        <div className="label">Win rate</div>
        <div className="value">{stats.totalBets > 0 ? `${stats.winRate.toFixed(1)}%` : '—'}</div>
      </div>
      <div className="card">
        <div className="label">G / P</div>
        <div className="value">
          <span style={{ color: 'var(--won)' }}>{stats.wonCount}</span>
          {' / '}
          <span style={{ color: 'var(--lost)' }}>{stats.lostCount}</span>
          {stats.pendingCount > 0 && <span style={{ color: 'var(--muted)' }}> / {stats.pendingCount}</span>}
        </div>
      </div>
    </section>
  );
}
