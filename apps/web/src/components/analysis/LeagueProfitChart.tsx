import { useMemo, useState } from 'react';
import type { LeagueStats } from '@zen365/domain';
import { formatMoney } from '../../lib/format';

interface LeagueProfitChartProps {
  leagues: LeagueStats[];
}

function abbrMoney(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toFixed(1).replace('.', ',')}k`;
  return formatMoney(value);
}

export default function LeagueProfitChart({ leagues }: LeagueProfitChartProps) {
  const data = useMemo(() => leagues.slice(0, 10), [leagues]);

  if (data.length === 0) return null;

  const W = 720;
  const H = 180;
  const PAD_L = 140;
  const PAD_R = 80;
  const PAD_T = 16;
  const PAD_B = 8;
  const plotW = W - PAD_L - PAD_R;
  const ROW_H = 24;
  const GAP = 8;

  const maxAbs = Math.max(...data.map(d => Math.abs(d.profit)), 1);

  const [hover, setHover] = useState<number | null>(null);

  return (
    <div className="chart-card">
      <div className="chart-title">Lucro por Liga</div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Lucro por liga"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
      >
        <line x1={PAD_L} y1={PAD_T} x2={PAD_L} y2={H - PAD_B} stroke="var(--muted)" strokeWidth={1} opacity={0.4} />

        {data.map((d, i) => {
          const y = PAD_T + i * (ROW_H + GAP) + ROW_H / 2;
          const barW = (Math.abs(d.profit) / maxAbs) * plotW;
          const isHover = hover === i;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <text x={PAD_L - 8} y={y + 4} fill="var(--muted)" fontSize={11} textAnchor="end">
                {d.league.length > 22 ? d.league.slice(0, 22) + '…' : d.league}
              </text>
              <rect x={PAD_L} y={y - ROW_H / 2 + 4} width={plotW} height={ROW_H - 8} rx={3} fill="var(--panel-2)" />
              <rect
                x={PAD_L}
                y={y - ROW_H / 2 + 4}
                width={barW}
                height={ROW_H - 8}
                rx={3}
                fill={d.profit >= 0 ? 'var(--won)' : 'var(--lost)'}
                opacity={isHover ? 1 : 0.85}
              />
              <text x={PAD_L + barW + 8} y={y + 4} fill="var(--text)" fontSize={11} fontWeight={isHover ? 600 : 500}>
                {abbrMoney(d.profit)}
              </text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tooltip chart-tooltip-bar" style={{ top: `${((PAD_T + hover * (ROW_H + GAP)) / H) * 100}%` }}>
          <div className="tt-row"><span>Liga</span><strong>{data[hover].league}</strong></div>
          <div className="tt-row"><span>Lucro</span><strong style={{ color: data[hover].profit < 0 ? 'var(--lost)' : 'var(--won)' }}>{formatMoney(data[hover].profit)}</strong></div>
          <div className="tt-row"><span>ROI</span><strong>{data[hover].roi.toFixed(1)}%</strong></div>
          <div className="tt-row"><span>Apostas</span><strong>{data[hover].totalBets}</strong></div>
        </div>
      )}
    </div>
  );
}
