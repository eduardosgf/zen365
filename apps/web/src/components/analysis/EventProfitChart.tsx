import { useMemo, useState } from 'react';
import type { EventStats } from '@zen365/domain';
import { formatMoney } from '../../lib/format';

interface EventProfitChartProps {
  events: EventStats[];
}

export default function EventProfitChart({ events }: EventProfitChartProps) {
  const data = useMemo(() => events.slice(0, 12), [events]);

  if (data.length === 0) return null;

  const W = 720;
  const H = 200;
  const PAD_L = 56;
  const PAD_R = 16;
  const PAD_T = 16;
  const PAD_B = 48;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const profits = data.map(e => e.profit);
  const minP = Math.min(0, ...profits);
  const maxP = Math.max(0, ...profits);
  const range = (maxP - minP) || 1;
  const yMin = minP - range * 0.1;
  const yMax = maxP + range * 0.1;

  const barW = (plotW / data.length) * 0.7;
  const gap = (plotW / data.length) * 0.3;

  const yAt = (v: number) => PAD_T + (1 - (v - yMin) / (yMax - yMin)) * plotH;
  const zeroY = yAt(0);

  const [hover, setHover] = useState<number | null>(null);

  const xLabelIdx = data.length <= 6
    ? data.map((_, i) => i)
    : [0, Math.floor(data.length / 3), Math.floor((2 * data.length) / 3), data.length - 1];

  return (
    <div className="chart-card">
      <div className="chart-title">Lucro por Evento</div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Lucro por evento"
        style={{ width: '100%', height: 'auto', display: 'block' }}
        onMouseLeave={() => setHover(null)}
      >
        <line x1={PAD_L} y1={zeroY} x2={W - PAD_R} y2={zeroY} stroke="var(--muted)" strokeWidth={1} opacity={0.4} />

        {data.map((d, i) => {
          const x = PAD_L + i * (barW + gap) + gap / 2;
          const barH = Math.abs(yAt(0) - yAt(d.profit));
          const y = d.profit >= 0 ? yAt(d.profit) : zeroY;
          const isHover = hover === i;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={2}
                fill={d.profit >= 0 ? 'var(--won)' : 'var(--lost)'}
                opacity={isHover ? 1 : 0.8}
              />
              {xLabelIdx.includes(i) && (
                <text
                  x={x + barW / 2}
                  y={H - 8}
                  fill="var(--muted)"
                  fontSize={10}
                  textAnchor="middle"
                  transform={`rotate(-30 ${x + barW / 2} ${H - 8})`}
                >
                  {d.event.length > 14 ? d.event.slice(0, 14) + '…' : d.event}
                </text>
              )}
            </g>
          );
        })}

        {hover !== null && (
          <g>
            <rect x={PAD_L} y={PAD_T - 4} width={plotW} height={plotH + 8} fill="transparent" />
            <line
              x1={PAD_L + hover * (barW + gap) + barW / 2 + gap / 2}
              y1={PAD_T}
              x2={PAD_L + hover * (barW + gap) + barW / 2 + gap / 2}
              y2={H - PAD_B}
              stroke="var(--accent)"
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.6}
            />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tooltip">
          <div className="tt-row"><span>Evento</span><strong>{data[hover].event}</strong></div>
          <div className="tt-row"><span>Lucro</span><strong style={{ color: data[hover].profit < 0 ? 'var(--lost)' : 'var(--won)' }}>{formatMoney(data[hover].profit)}</strong></div>
          <div className="tt-row"><span>ROI</span><strong>{data[hover].roi.toFixed(1)}%</strong></div>
          <div className="tt-row"><span>Apostas</span><strong>{data[hover].totalBets}</strong></div>
        </div>
      )}
    </div>
  );
}
